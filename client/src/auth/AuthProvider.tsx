import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { persister } from "@/lib/persister";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { dismissUndos } from "@/lib/undoToast";
import { forgetSavedUser, oweSignOut, readSavedUser, saveUser, signOutOwed } from "./savedUser";

/** The check never reached the server (no signal, or api() timed out); a 5xx is an answer, not this. */
const unreachable = (err: unknown) => !(err instanceof ApiError) || err.status === 0;

export interface AuthUser {
  id: string;
  email: string;
  /** True only in the read-only demo (server-set). */
  demo: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  /** True until the first /me resolves — distinct from "signed out". */
  loading: boolean;
  /** Set when the latest `/me` failed for a reason other than 401, so "couldn't tell" differs from signed out. */
  sessionError: Error | null;
  /** Rejects if the credentials are refused, or if no session was established. */
  login: (email: string, password: string) => Promise<void>;
  /** Rejects if the account can't be created, or if no session was established. */
  register: (email: string, password: string) => Promise<void>;
  /** Signs in to the read-only demo. Rejects like `login`. */
  enterDemo: () => Promise<void>;
  /** Never rejects: a failed sign-out still ends the session here and toasts. */
  logout: () => Promise<void>;
  /** The account is gone, and its session with it: nothing of it stays on this device. */
  accountDeleted: () => void;
  /** Re-runs `/me` and returns the resolved user (null if signed out or failed), since state lags a render. */
  refreshAuth: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Identity changes clear the whole query cache, memory and persisted, instead of scoping every key. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  // Whoever was signed in last is shown at once, from the saved cache, while /me is asked: a server that has been asleep
  // takes a second to answer. Not if they signed out here and the server still has to be told.
  const [remembered] = useState(() => (signOutOwed() ? null : readSavedUser()));
  const [user, setUser] = useState<AuthUser | null>(remembered);
  const [loading, setLoading] = useState(remembered === null);
  const [sessionError, setSessionError] = useState<Error | null>(null);
  // Readable by the cache listener without waiting a render: state still names the user one pass after a 401.
  const signedIn = useRef(remembered !== null);
  // True while the user on screen is the remembered one, not yet confirmed by the server.
  const unconfirmed = useRef(remembered !== null);
  // Whose data the cache holds, to notice another tab signing in as someone else.
  const shownId = useRef<string | null>(remembered?.id ?? null);
  // One check at a time: a page's refused requests would each ask for another.
  const checking = useRef(false);

  // Everything signing out needs, in one place so no caller does half of it.
  const endSession = useCallback(() => {
    qc.clear();
    // clear() empties memory only; the persisted copy must go too, or one user's data stays on disk.
    void persister.removeClient();
    forgetSavedUser();
    dismissUndos();
    signedIn.current = false;
    unconfirmed.current = false;
    shownId.current = null;
    setUser(null);
    setSessionError(null);
  }, [qc]);

  const refreshAuth = useCallback(async (): Promise<AuthUser | null> => {
    try {
      if (signOutOwed()) {
        // Signed out here with no signal: finish that first, or /me would sign them straight back in.
        try {
          await api("/api/auth/logout", { method: "POST" });
          oweSignOut(false);
        } catch {
          endSession();
          return null;
        }
      }
      const me = await api<AuthUser>("/api/auth/me");
      if (shownId.current !== null && shownId.current !== me.id) {
        // Another tab signed in as someone else, and the cookie is shared.
        qc.clear();
        void persister.removeClient();
        dismissUndos();
      }
      shownId.current = me.id;
      signedIn.current = true;
      unconfirmed.current = false;
      // Remembered for a start with no signal (savedUser.ts).
      saveUser(me);
      // The same user again is no change, or the whole app would draw itself a second time.
      setUser((was) => (was?.id === me.id && was.email === me.email && was.demo === me.demo ? was : me));
      setSessionError(null);
      return me;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // 401 is the signed-out case, and how a session ended elsewhere is found out: purge both cache copies.
        endSession();
      } else if (unreachable(err) && signedIn.current) {
        // No answer from the server: stay on the saved data until a request settles it.
        setSessionError(null);
      } else {
        // A 5xx or nobody remembered: can't tell if the session is gone, so record the failure and forget nobody.
        if (unconfirmed.current) {
          signedIn.current = false;
          unconfirmed.current = false;
          shownId.current = null;
          setUser(null);
        }
        setSessionError(err instanceof Error ? err : new Error(String(err)));
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [qc, endSession]);

  useEffect(() => {
    checking.current = true;
    void refreshAuth().finally(() => {
      checking.current = false;
    });
  }, [refreshAuth]);

  // Signal is back: ask /me about a remembered user nobody has confirmed, or finish a sign-out that never arrived.
  useEffect(() => {
    const onOnline = () => {
      if (unconfirmed.current || signOutOwed()) void refreshAuth();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [refreshAuth]);

  // Another tab signed out, or in as someone else: this one would show the old person's data and write to the new account.
  useEffect(() => {
    const check = () => {
      if (signedIn.current && readSavedUser()?.id !== shownId.current) void refreshAuth();
    };
    window.addEventListener("storage", check);
    // A tab put to sleep in the background can miss that event.
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("storage", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [refreshAuth]);

  // A 401 while signed in may mean the session ended elsewhere: ask /me, one check at a time.
  useEffect(() => {
    const onError = (err: unknown) => {
      if (!(err instanceof ApiError) || err.status !== 401 || !signedIn.current || checking.current) return;
      checking.current = true;
      void refreshAuth().finally(() => {
        checking.current = false;
      });
    };
    const offQueries = qc.getQueryCache().subscribe((e) => {
      if (e.type === "updated" && e.action.type === "error") onError(e.action.error);
    });
    const offWrites = qc.getMutationCache().subscribe((e) => {
      if (e.type === "updated" && e.action.type === "error") onError(e.action.error);
    });
    return () => {
      offQueries();
      offWrites();
    };
  }, [qc, refreshAuth]);

  // Forget the remembered user on the way into a new identity, so a dropped signal can't open as them.
  const forgetIdentity = useCallback(() => {
    forgetSavedUser();
    dismissUndos();
    signedIn.current = false;
    unconfirmed.current = false;
    shownId.current = null;
    // The new session took the old one's place on the server too.
    oweSignOut(false);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      qc.clear();
      // clear() never touches the persisted copy, and signing in as someone else is an identity change.
      void persister.removeClient();
      forgetIdentity();
      // A successful POST doesn't prove the cookie stuck; without this check the form loops back to /login.
      const me = await refreshAuth();
      if (!me) throw new ApiError(0, "Signed in, but the session did not stick on this device.");
    },
    [qc, refreshAuth, forgetIdentity],
  );

  const register = useCallback(
    async (email: string, password: string) => {
      await api("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      qc.clear();
      // Same reason as endSession.
      void persister.removeClient();
      forgetIdentity();
      const me = await refreshAuth();
      if (!me) throw new ApiError(0, "Account created, but the session did not stick on this device.");
    },
    [qc, refreshAuth, forgetIdentity],
  );

  const enterDemo = useCallback(async () => {
    await api("/api/auth/demo", { method: "POST" });
    qc.clear();
    // Same reason as login: a new identity, so neither copy of the cache may survive.
    void persister.removeClient();
    forgetIdentity();
    const me = await refreshAuth();
    if (!me) throw new ApiError(0, "Opened the demo, but the session did not stick on this device.");
  }, [qc, refreshAuth, forgetIdentity]);

  const logout = useCallback(async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      // Ends the session locally even on failure, and the server is told once it can be reached.
      oweSignOut(true);
      toast.error("Signed out on this device — the server did not confirm.");
    } finally {
      endSession();
    }
  }, [endSession]);

  return (
    <AuthContext.Provider
      value={{ user, loading, sessionError, login, register, enterDemo, logout, accountDeleted: endSession, refreshAuth }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
