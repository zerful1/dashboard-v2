import { lazy, type ComponentType } from "react";
import type { RouteObject } from "react-router-dom";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { AppLayout } from "@/layout/AppLayout";
import type { NAV_ITEMS } from "@/layout/navItems";
import { TitledOutlet } from "@/layout/TitledOutlet";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { AboutPage } from "@/pages/AboutPage";
import { RouteErrorPage } from "@/pages/RouteErrorPage";

const loads = new Map<ComponentType, () => Promise<unknown>>();
/** Pages are lazy chunks under AppLayout's Suspense so the nav stays up; the auth screens stay unsplit. */
function page(load: () => Promise<{ default: ComponentType }>) {
  const Page = lazy(load);
  loads.set(Page, load);
  return Page;
}

/** Loads every page's code, one after another, so the first visit to each is as quick as the second. */
export async function loadPagesAhead(): Promise<void> {
  // A page that fails here is asked for again when it is opened.
  for (const load of loads.values()) await load().catch(() => undefined);
}

/** Asks for the code of the page at this address, if it is one of the seven. */
export function loadPageAt(address: string): void {
  const Page = Object.entries(PAGES).find(([to]) => to === address)?.[1];
  // As above: a failure is met again, and shown, when the page is drawn.
  if (Page) loads.get(Page)!().catch(() => undefined);
}

const HomePage = page(() => import("@/pages/HomePage").then((m) => ({ default: m.HomePage })));
const WeightPage = page(() => import("@/features/weight/WeightPage").then((m) => ({ default: m.WeightPage })));
const SettingsPage = page(() => import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const GymPage = page(() => import("@/features/gym/GymPage").then((m) => ({ default: m.GymPage })));
const NutritionPage = page(() => import("@/features/nutrition/NutritionPage").then((m) => ({ default: m.NutritionPage })));
const InsightsPage = page(() => import("@/features/insights/InsightsPage").then((m) => ({ default: m.InsightsPage })));
const HabitsPage = page(() => import("@/features/habits/HabitsPage").then((m) => ({ default: m.HabitsPage })));
const NotFoundPage = page(() => import("@/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })));

/** The seven pages by address, for AppLayout's strip. */
const PAGES = {
  "/": HomePage,
  "/weight": WeightPage,
  "/gym": GymPage,
  "/nutrition": NutritionPage,
  "/insights": InsightsPage,
  "/habits": HabitsPage,
  "/settings": SettingsPage,
} satisfies Record<(typeof NAV_ITEMS)[number]["to"], ComponentType>;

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
            <AppLayout pages={PAGES} />
          </ProtectedRoute>
        ),
        children: [
          // No elements: AppLayout shows these seven itself, from PAGES.
          { path: "/", element: null },
          { path: "/weight", element: null, handle: { title: "Weight" } },
          { path: "/gym", element: null, handle: { title: "Gym" } },
          { path: "/nutrition", element: null, handle: { title: "Food" } },
          { path: "/insights", element: null, handle: { title: "Insights" } },
          { path: "/habits", element: null, handle: { title: "Habits" } },
          { path: "/settings", element: null, handle: { title: "Settings" } },
          // Inside the protected children so an unmatched address keeps the nav; static paths outrank a splat.
          { path: "*", element: <NotFoundPage />, handle: { title: "Page not found" } },
        ],
      },
    ],
  },
];
