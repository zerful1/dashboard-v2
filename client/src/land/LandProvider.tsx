import { createContext, useContext, useState, type ReactNode } from "react";
import { useWeights } from "@/hooks/useWeights";
import { useAuth } from "@/auth/AuthProvider";
import { useToday } from "@/hooks/useToday";
import { landFrom, type Land } from "./field";

const LandContext = createContext<Land | null>(null);

/** The land, or null while the weigh-ins are still on their way. */
export const useLand = (): Land | null => useContext(LandContext);

/** The land for a page with nobody signed in: the same invented hills every time. */
const STAND_IN = landFrom([], "2026-01-05");
export const StandInLand = ({ children }: { children: ReactNode }) => <LandContext.Provider value={STAND_IN}>{children}</LandContext.Provider>;

/** Shapes the land once per visit: a new weigh-in shows in it the next time the app opens, so nothing moves while logging. */
export function LandProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { entries, isPending, isError, hasData } = useWeights();
  const today = useToday();
  const id = user?.id ?? "anon";
  const [kept, setKept] = useState<{ user: string; land: Land } | null>(null);
  // With nothing to shape it from, the invented land stands in, and is not kept.
  const failed = isError && !hasData;
  // Set while rendering, so the first paint that has the weigh-ins has the land too.
  if (!isPending && !failed && kept?.user !== id) setKept({ user: id, land: landFrom(entries, today) });
  return <LandContext.Provider value={kept?.user === id ? kept.land : failed ? STAND_IN : null}>{children}</LandContext.Provider>;
}
