import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { shiftISO } from "@dashboard/shared";
import { MapLayer } from "../src/layout/MapLayer";
import { ALONG } from "../src/features/year/flight/ground";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }) }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }) }));
const motion = vi.hoisted(() => ({ safe: true }));
vi.mock("@/lib/motion", () => ({ useMotionSafe: () => motion.safe }));

const TODAY = "2026-08-25"; // a Tuesday
const weighIns = (days: number) => Array.from({ length: days }, (_, i) => ({ id: `w${i}`, user_id: "u1", date: shiftISO(TODAY, -i), weight_kg: 80 + i * 0.02 + (i % 3) * 0.2, notes: null, created_at: "" }));
const [W, H] = [393, 600];

/** A graphics chip that draws nothing and counts how often it was asked to. */
function chip() {
  const seen = { draws: 0, lost: 0, view: [] as number[] };
  const does: Record<string, unknown> = {
    isContextLost: () => false,
    getExtension: () => ({ loseContext: () => seen.lost++ }),
    uniformMatrix4fv: (_: unknown, __: boolean, m: number[]) => (seen.view = m),
    drawElements: () => seen.draws++,
  };
  // Every constant is a number and every other call gives back something true.
  const gl = new Proxy(does, { get: (o, key: string) => o[key] ?? (/^[A-Z0-9_]+$/.test(key) ? 1 : () => ({})) });
  return { seen, gl };
}
/** How far apart two weeks are on the screen, in px, by the last view drawn. */
const rowOf = (m: number[]) => {
  const y = (week: number) => (m[9]! * -week * ALONG + m[13]!) / (m[11]! * -week * ALONG + m[15]!);
  return ((y(3) - y(2)) * H) / 2;
};

let drawn = chip();
beforeEach(() => {
  motion.safe = true;
  drawn = chip();
  // The clock moves by itself too, for what waits on it; the flight is moved on by `pass`.
  vi.useFakeTimers({ toFake: ["Date", "performance", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 7, 25, 12));
  vi.stubGlobal("WebGL2RenderingContext", class {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => (kind === "webgl2" ? drawn.gl : null)) as never);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(W);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(H);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function Screen({ wide }: { wide: boolean }) {
  const [day, setDay] = useState<string | null>(null);
  return <MapLayer index={0} view={{ w: wide ? 1440 : W, h: 844 }} wide={wide} day={day} onDay={setDay} onClose={() => {}} />;
}
async function show({ days = 140, wide = false, records = ["2026-06-05"] } = {}) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    if (path.startsWith("/api/time-off")) return [{ id: "o1", user_id: "u1", start_date: "2026-07-04", end_date: "2026-07-12", reason: null, created_at: "" }] as never;
    if (path.startsWith("/api/insights/records")) return records.map((date) => ({ date, exercise_name: `Lift ${date}`, heaviest: { weightKg: 72.5, reps: 10, previousKg: 70 } })) as never;
    if (path.startsWith("/api/year")) return { sessions: [], food: [], habits: [] } as never;
    if (path.startsWith("/api/habits")) return [] as never;
    if (path.startsWith("/api/weight")) return weighIns(days) as never;
    throw new Error(`unmocked path: ${path}`);
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <Screen wide={wide} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  if (!wide) fireEvent.click(screen.getByRole("tab", { name: "Days" }));
  await screen.findByRole("application", { name: /weeks/i, hidden: true });
}
const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const flight = () => screen.findByRole("slider");
const at = () => screen.getByRole("slider").getAttribute("aria-valuetext");
/** The date under the flight, not the map's own behind it. */
const date = () => within(screen.getByRole("slider").parentElement!).getByRole("heading").textContent;
async function fly() {
  fireEvent.click(await screen.findByRole("tab", { name: "Fly" }));
  const it = await flight();
  await waitFor(() => expect(drawn.seen.draws).toBeGreaterThan(0));
  return it;
}

describe("the flight over the year", () => {
  it("goes from the first day up to today by itself, and can go again", async () => {
    await show();
    await fly();
    expect(at()).toMatch(/^8 April, 8\d\.\d kg$/);
    expect(await flight()).toHaveFocus();
    expect(screen.getByText("Lift 2026-06-05")).toHaveTextContent("72.5 kg");
    expect(screen.getAllByText("Time off")).toHaveLength(1);
    pass(40_000);
    expect(date()).toBe("Today");
    expect(at()).toBe("Today, 80.2 kg");
    fireEvent.click(screen.getByRole("button", { name: "Fly again" }));
    pass(2500);
    expect(date()).toBe("8 April");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("begins at the day the map is on, once that is a month back", async () => {
    await show();
    const map = screen.getByRole("application", { name: /whole year/i });
    for (let i = 0; i < 2; i++) fireEvent.keyDown(map, { key: "PageDown" });
    await fly();
    expect(at()).toMatch(/^29 June, /);
  });

  it("is flown by hand from the first key, wheel or touch", async () => {
    await show();
    const it = await fly();
    pass(3000);
    fireEvent.keyDown(it, { key: "PageUp" });
    expect(screen.getByRole("button", { name: "Fly on" })).toBeInTheDocument();
    const before = at();
    pass(2000);
    const there = at();
    expect(there).not.toBe(before);
    pass(3000);
    expect(at()).toBe(there);
    fireEvent.keyDown(it, { key: "End" });
    pass(3000);
    expect(at()).toBe("Today, 80.2 kg");
    fireEvent.keyDown(it, { key: "Home" });
    pass(3000);
    expect(at()).toMatch(/^8 April, /);
    for (const take of [() => fireEvent.wheel(it), () => fireEvent.pointerDown(it, { pointerId: 1 })]) {
      fireEvent.click(screen.getByRole("button", { name: "Fly on" }));
      expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
      take();
      expect(screen.getByRole("button", { name: "Fly on" })).toBeInTheDocument();
    }
  });

  it("goes where it is scrolled to", async () => {
    await show();
    const it = await fly();
    fireEvent.keyDown(it, { key: " " });
    pass(4000);
    it.scrollTop = 84 * 10;
    fireEvent.scroll(it);
    pass(2000);
    // Ten weeks on from 8 April.
    expect(at()).toMatch(/^17 June, /);
  });

  it("draws nothing once it is still", async () => {
    await show();
    const it = await fly();
    fireEvent.keyDown(it, { key: " " });
    pass(9000);
    const { draws } = drawn.seen;
    pass(5000);
    expect(drawn.seen.draws).toBe(draws);
    fireEvent.keyDown(it, { key: "ArrowUp" });
    pass(200);
    expect(drawn.seen.draws).toBeGreaterThan(draws);
  });

  it("comes back to the map on the day it was over, gives it the keys, and lets go of the graphics", async () => {
    await show();
    const it = await fly();
    fireEvent.keyDown(it, { key: "End" });
    fireEvent.keyDown(it, { key: "PageDown" });
    pass(5000);
    expect(at()).toMatch(/^28 July, /);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("tab", { name: "Year" })).toHaveAttribute("aria-selected", "true");
    const map = screen.getByRole("application", { name: /whole year/i });
    pass(1400);
    // The map stays out of reach until the land has settled on it.
    expect(map.closest("[inert]")).not.toBeNull();
    pass(200);
    pass(300);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(map.closest("[inert]")).toBeNull();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Tuesday 28 July");
    expect(map).toHaveFocus();
    expect(drawn.seen.lost).toBe(1);
  });

  it("settles on the weeks when it is the weeks that were asked for", async () => {
    await show();
    await fly();
    // 21 weeks in the height of the whole year.
    expect(rowOf(drawn.seen.view)).toBeCloseTo(H / 21, 1);
    pass(4000);
    fireEvent.click(screen.getByRole("tab", { name: "Weeks" }));
    pass(1550);
    expect(rowOf(drawn.seen.view)).toBeCloseTo(56, 1);
  });

  it("opens in the hills, still, for someone who asked for less motion", async () => {
    motion.safe = false;
    await show();
    await fly();
    expect(screen.getByRole("button", { name: "Fly on" })).toBeInTheDocument();
    pass(1000);
    const there = at();
    pass(5000);
    expect(at()).toBe(there);
    fireEvent.click(screen.getByRole("button", { name: "Fly on" }));
    pass(5000);
    expect(date()).toMatch(/May$/);
  });

  it("says so where it can't be drawn, and stays on the map", async () => {
    drawn.gl = null as never;
    await show();
    fireEvent.click(await screen.findByRole("tab", { name: "Fly" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't draw the hills"));
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByRole("tab", { name: "Year" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("application", { name: /whole year/i })).toBeInTheDocument();
  });

  it("never writes one record's name over another's", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(150);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(50);
    // Each month's biggest, a day apart.
    await show({ records: ["2026-06-30", "2026-07-01"] });
    await fly();
    const signs = ["Lift 2026-06-30", "Lift 2026-07-01"].map((name) => screen.getByText(name).closest("li")!);
    let [read, over] = [0, 0];
    for (let i = 0; i < 300; i++) {
      pass(100);
      const [a, b] = signs.map((el) => {
        const [x, y, k] = el.style.transform.match(/-?[\d.]+/g)?.map(Number) ?? [0, 0, 1];
        return { on: Number(el.style.opacity) > 0.6, mid: x! + Number.parseFloat(el.style.getPropertyValue("--aside")) * k!, y: y!, k: k! };
      });
      if (a!.on || b!.on) read++;
      if (a!.on && b!.on && Math.abs(a!.mid - b!.mid) < 75 * (a!.k + b!.k) - 1 && Math.abs(a!.y - b!.y) < 40) over++;
    }
    expect(read).toBeGreaterThan(20);
    expect(over).toBe(0);
  });

  it("isn't offered to a new account", async () => {
    await show({ days: 12 });
    expect(screen.getByRole("tab", { name: "Weeks" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Fly" })).toBeNull();
  });

  it("has its own way in and out on a desktop, which has no tabs", async () => {
    await show({ wide: true });
    expect(screen.queryByRole("tab")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fly over it" }));
    await flight();
    await waitFor(() => expect(drawn.seen.draws).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: "Back to the map" }));
    pass(1600);
    pass(300);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByRole("application", { name: /weeks/i })).toHaveFocus();
  });
});
