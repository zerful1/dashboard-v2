import { lazy, type ComponentType } from "react";
import type { RouteObject } from "react-router-dom";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { AppLayout } from "@/layout/AppLayout";
import { TitledOutlet } from "@/layout/TitledOutlet";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { AboutPage } from "@/pages/AboutPage";
import { RouteErrorPage } from "@/pages/RouteErrorPage";

const loads: (() => Promise<unknown>)[] = [];
/** Pages are lazy chunks under AppLayout's Suspense so the nav stays up; the auth screens stay unsplit. */
function page(load: () => Promise<{ default: ComponentType }>) {
  loads.push(load);
  return lazy(load);
}

/** Loads every page's code, one after another, so the first visit to each is as quick as the second. */
export async function loadPagesAhead(): Promise<void> {
  // A page that fails here is asked for again when it is opened.
  for (const load of loads) await load().catch(() => undefined);
}

const HomePage = page(() => import("@/pages/HomePage").then((m) => ({ default: m.HomePage })));
const WeightPage = page(() => import("@/features/weight/WeightPage").then((m) => ({ default: m.WeightPage })));
const SettingsPage = page(() => import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const GymPage = page(() => import("@/features/gym/GymPage").then((m) => ({ default: m.GymPage })));
const NutritionPage = page(() => import("@/features/nutrition/NutritionPage").then((m) => ({ default: m.NutritionPage })));
const InsightsPage = page(() => import("@/features/insights/InsightsPage").then((m) => ({ default: m.InsightsPage })));
const HabitsPage = page(() => import("@/features/habits/HabitsPage").then((m) => ({ default: m.HabitsPage })));
const NotFoundPage = page(() => import("@/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })));

/** The route table (each `handle.title` names the browser tab; Home has none), apart from the router, so tests can build a memory router without the browser one. */
export const routes: RouteObject[] = [
  {
    // A pathless root that owns the one errorElement, so errors don't fall to React Router's own screen.
    element: <TitledOutlet />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: "/login", element: <LoginPage />, handle: { title: "Sign in" } },
      { path: "/register", element: <RegisterPage />, handle: { title: "Create an account" } },
      { path: "/forgot-password", element: <ForgotPasswordPage />, handle: { title: "Reset your password" } },
      { path: "/reset-password", element: <ResetPasswordPage />, handle: { title: "Choose a new password" } },
      // Public, beside /login: the 404 below is inside ProtectedRoute, so a missing public route would hit /login.
      { path: "/about", element: <AboutPage />, handle: { title: "About" } },
      {
        element: (
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        ),
        children: [
          { path: "/", element: <HomePage /> },
          { path: "/weight", element: <WeightPage />, handle: { title: "Weight" } },
          { path: "/gym", element: <GymPage />, handle: { title: "Gym" } },
          { path: "/nutrition", element: <NutritionPage />, handle: { title: "Food" } },
          { path: "/insights", element: <InsightsPage />, handle: { title: "Insights" } },
          { path: "/habits", element: <HabitsPage />, handle: { title: "Habits" } },
          { path: "/settings", element: <SettingsPage />, handle: { title: "Settings" } },
          // Inside the protected children so an unmatched address keeps the nav; static paths outrank a splat.
          { path: "*", element: <NotFoundPage />, handle: { title: "Page not found" } },
        ],
      },
    ],
  },
];
