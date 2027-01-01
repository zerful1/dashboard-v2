import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { DEFAULT_SPLIT } from "@dashboard/shared";
import { PageFigures, usePageFigures } from "../src/layout/usePageFigures";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }),
}));

/** By path, longest prefix first; a path in `down` answers 500. */
function mockApi(down: string[], more: [string, unknown][] = []) {
  const routes: [string, unknown][] = [
    ...more,
    ["/api/split", DEFAULT_SPLIT],
    ["/api/weight", [{ id: "w", user_id: "u1", date: "2026-08-27", weight_kg: 80, notes: null, created_at: "" }]],
  ];
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    // The week in review isn't what these figures are about.
    if (["/api/insights/review", ...down].some((p) => path.startsWith(p))) throw new ApiError(500, "boom");
    return (routes.find(([p]) => path.startsWith(p))?.[1] ?? []) as never;
  });
}

function Said() {
  const figures = usePageFigures();
  return <p>{Object.entries(figures).map(([at, f]) => `${at} ${f!.value} ${f!.word};`).join(" ")}</p>;
}

async function figures(down: string[], more?: [string, unknown][]) {
  // Thursday: a rest day in the default split.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 7, 27, 12));
  mockApi(down, more);
  const qc = createQueryClient();
  qc.setDefaultOptions({ queries: { retry: false } });
  render(
    <QueryClientProvider client={qc}>
      <PageFigures wanted>
        <Said />
      </PageFigures>
    </QueryClientProvider>,
  );
  // The weight's figure is the sign that the answers are in.
  return (await screen.findByText(/\/weight 80\.0 kg/, undefined, { timeout: 4000 })).textContent;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the map's figures", () => {
  it("say the rest day and what is next once both are known", async () => {
    const said = await figures([]);
    expect(said).toContain("/ Food next;");
    expect(said).toContain("/gym Rest day;");
  });

  // The default split stands in for one that failed, and food is the top slot's last resort.
  // "Food next" stood there however far over the day already was.
  it("say how the week goes once the day's calories are eaten", async () => {
    const said = await figures([], [
      ["/api/nutrition/targets", [{ id: "t", user_id: "u1", effective_from: "2026-08-01", mode: "maintain", calories: 2000, protein_g: 150, carbs_g: 200, fat_g: 60, created_at: "" }]],
      ["/api/nutrition/diary", [{ id: "e", user_id: "u1", date: "2026-08-27", logged_at: "2026-08-27T11:00:00.000Z", food_item_id: null, name: "Feast", quantity: 1, unit: "serving", calories: 2100, protein_g: 100, carbs_g: 200, fat_g: 90, fibre_g: null, sugar_g: null, sat_fat_g: null, salt_g: null }]],
    ]);
    expect(said).toContain("/nutrition 100 kcal over;");
    expect(said).toMatch(/\/ 0 of \d this week;/);
    expect(said).not.toContain("next");
  });

  it("claim neither when the split and the food couldn't load", async () => {
    const said = await figures(["/api/split", "/api/nutrition"]);
    expect(said).not.toContain("/gym");
    expect(said).not.toContain("next");
  });
});
