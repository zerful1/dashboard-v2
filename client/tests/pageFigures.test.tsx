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
function mockApi(down: string[]) {
  const routes: [string, unknown][] = [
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

async function figures(down: string[]) {
  // Thursday: a rest day in the default split.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 7, 27, 12));
  mockApi(down);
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
  it("claim neither when the split and the food couldn't load", async () => {
    const said = await figures(["/api/split", "/api/nutrition"]);
    expect(said).not.toContain("/gym");
    expect(said).not.toContain("next");
  });
});
