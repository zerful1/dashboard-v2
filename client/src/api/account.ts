import type { Profile } from "@dashboard/shared";
import { api, json } from "@/lib/api";

export interface AuthUser {
  id: string;
  email: string;
  /** True only in the read-only demo (server-set). */
  demo: boolean;
}

// Narrower than Partial<Profile> on purpose: a call passing user_id or updated_at should fail here.
export type ProfilePatch = Partial<Pick<Profile, "timezone" | "map_body" | "height_cm" | "birth_year" | "sex" | "activity_level">>;

/** The only module that names the /api/auth and /api/profile paths. */
export const accountApi = {
  me: () => api<AuthUser>("/api/auth/me"),
  login: (email: string, password: string) => api("/api/auth/login", json("POST", { email, password })),
  register: (email: string, password: string) => api("/api/auth/register", json("POST", { email, password })),
  enterDemo: () => api("/api/auth/demo", { method: "POST" }),
  logout: () => api("/api/auth/logout", { method: "POST" }),
  forgotPassword: (email: string) => api("/api/auth/forgot-password", json("POST", { email })),
  resetPassword: (token: string, newPassword: string) => api("/api/auth/reset-password", json("POST", { token, newPassword })),
  changePassword: (currentPassword: string, newPassword: string) =>
    api("/api/auth/change-password", json("POST", { currentPassword, newPassword })),

  profile: () => api<Profile>("/api/profile"),
  /** Answers with the whole profile. */
  saveProfile: (patch: ProfilePatch) => api<Profile>("/api/profile", json("PATCH", patch)),
  deleteAccount: (password: string) => api("/api/profile", json("DELETE", { password })),
};
