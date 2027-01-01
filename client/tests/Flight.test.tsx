import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { shiftISO } from "@dashboard/shared";
import { MapLayer } from "../src/layout/MapLayer";
import { landAt, project, xOf, zOf, type View } from "../src/features/year/flight/camera";
import { ACROSS, ALONG, groundFrom } from "../src/features/year/flight/ground";
import { stackOf } from "../src/features/year/flight/stack";
import { yearMap } from "../src/features/year/yearMap";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }) }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@b.com" }, loading: false }) }));
const motion = vi.hoisted(() => ({ safe: true }));
vi.mock("@/lib/motion", () => ({ useMotionSafe: () => motion.safe }));

const TODAY = "2026-08-25"; // a Tuesday
const steady = (ago: number) => 80 + ago * 0.02 + (ago % 3) * 0.2;
/** One that makes hills. */
const wandering = (ago: number) => 84 + 2 * Math.sin(ago / 9) + 0.5 * Math.sin(ago * 1.7) + 0.4 * Math.sin(ago * 0.61);
const weighIns = (days: number, kilos = steady) => Array.from({ length: days }, (_, i) => ({ id: `w${i}`, user_id: "u1", date: shiftISO(TODAY, -i), weight_kg: kilos(i), notes: null, created_at: "" }));
const [W, H] = [393, 600];

/** A graphics chip that draws nothing and keeps what it was told. */
function chip() {
  const seen = {
    ...{ draws: 0, dots: 0, programs: 0, lost: 0, gone: false },
    ...{ points: [] as ArrayLike<number>, poles: [] as ArrayLike<number> },
    /** What the shaders were told last, by name, and how many weeks along the land was drawn, each time in one view. */
    told: {} as Record<string, number[]>,
    sides: [] as number[],
  };
  const tell = (name: string, ...what: (number | number[])[]) => (seen.told[name] = what.flat());
  const does: Record<string, unknown> = {
    isContextLost: () => seen.gone,
    getExtension: () => ({ loseContext: () => seen.lost++ }),
    createProgram: () => ++seen.programs,
    getUniformLocation: (_: unknown, name: string) => name,
    ...{ uniform1f: tell, uniform2f: tell, uniform2fv: tell, uniform3fv: tell },
    uniformMatrix4fv: (name: string, _: boolean, m: number[]) => tell(name, m),
    viewport: (...box: number[]) => {
      tell("viewport", box);
      seen.sides = [];
    },
    drawElements: () => {
      seen.draws++;
      seen.sides.push(seen.told.uSide![0]!);
    },
    drawArrays: (what: string, _: unknown, many: number) => what === "POINTS" && (seen.dots = many),
    // The dots are the last it is handed to keep: a weekday, a week and a height for each. The poles come anew with every view.
    bufferData: (_: unknown, points: ArrayLike<number>, how: string) => points.length && (seen[how === "DYNAMIC_DRAW" ? "poles" : "points"] = points),
  };
  // Every constant is its own name and every other call gives back something true.
  const gl = new Proxy(does, { get: (o, key: string) => o[key] ?? (/^[A-Z0-9_]+$/.test(key) ? key : () => ({})) });
  return { seen, gl };
}
/** How far apart two weeks are on the screen, in px, by the last view drawn. */
const rowOf = (m: number[]) => {
  const y = (week: number) => (m[9]! * -week * ALONG + m[13]!) / (m[11]! * -week * ALONG + m[15]!);
  return ((y(3) - y(2)) * H) / 2;
};

let drawn = chip();
/** Where a point is on the screen in the last view drawn. */
const onScreen = (point: [number, number, number]) => project({ matrix: drawn.seen.told.uView! } as unknown as View, point, W, H);
/** The land under the flight, which this knows for itself. */
const landOf = (days: number, kilos: (ago: number) => number) => groundFrom(yearMap({ weights: weighIns(days, kilos), sessions: [], peaks: [], timeOff: [], today: TODAY })!);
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
  // Before the clock is given back, or a stubbed frame would put the fake one in its place again.
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function Screen({ wide }: { wide: boolean }) {
  const [day, setDay] = useState<string | null>(null);
  return <MapLayer index={0} view={{ w: wide ? 1440 : W, h: 844 }} wide={wide} day={day} onDay={setDay} onClose={() => {}} />;
}
/** Opens the map on the days. Gives back what makes the screen wide or narrow. */
async function show({ days = 140, kilos = steady, wide = false, records = ["2026-06-05"], unweighed = [] as string[], trained = [] as string[] } = {}) {
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
    if (path.startsWith("/api/time-off")) return [{ id: "o1", user_id: "u1", start_date: "2026-07-04", end_date: "2026-07-12", reason: null, created_at: "" }] as never;
    if (path.startsWith("/api/insights/records")) return records.map((date) => ({ date, exercise_name: `Lift ${date}`, heaviest: { weightKg: 72.5, reps: 10, previousKg: 70 } })) as never;
    if (path.startsWith("/api/year")) return { sessions: trained.map((date) => ({ id: date, date, day_name: "Legs", minutes: null, sets: 9 })), food: [], habits: [] } as never;
    if (path.startsWith("/api/habits")) return [] as never;
    if (path.startsWith("/api/weight")) return weighIns(days, kilos).filter((w) => !(w.date >= unweighed[0]! && w.date <= unweighed[1]!)) as never;
    throw new Error(`unmocked path: ${path}`);
  });
  const client = createQueryClient();
  const page = (wide: boolean) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Screen wide={wide} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const { rerender } = render(page(wide));
  if (!wide) fireEvent.click(screen.getByRole("tab", { name: "Days" }));
  await screen.findByRole("application", { name: /weeks/i, hidden: true });
  return (wide: boolean) => rerender(page(wide));
}
const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
/** A frame a tenth of a second, the longest step the scene takes: the same flight in a sixth of the frames, for a test that sits through all of it. */
const slowFrames = () => {
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 100));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
};
const flight = () => screen.findByRole("slider");
/** The flight on the screen. Asked for by what it is and not by its role, which takes a while and is done hundreds of times here. */
const sky = () => document.querySelector<HTMLElement>("[role=slider]")!.parentElement!;
const at = () => sky().querySelector("[role=slider]")!.getAttribute("aria-valuetext");
/** The date under the flight, not the map's own behind it. */
const date = () => sky().querySelector("h2")!.textContent;
async function fly() {
  fireEvent.click(await screen.findByRole("tab", { name: "Fly" }));
  const it = await flight();
  await waitFor(() => expect(drawn.seen.draws).toBeGreaterThan(0));
  return it;
}

describe("the flight over the year", () => {
  it("goes from the first day up to today by itself, and can go again", async () => {
    slowFrames();
    await show();
    const it = await fly();
    expect(at()).toMatch(/^8 April, 8\d\.\d kg$/);
    expect(it).toHaveFocus();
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

  it("draws in the screen's own pixels, and the land a week along on both sides once it is in the air", async () => {
    vi.stubGlobal("devicePixelRatio", 2);
    await show();
    const it = await fly();
    expect(drawn.seen.sides).toEqual([0]);
    pass(4000);
    expect(drawn.seen.sides).toEqual([0, -1, 1]);
    const canvas = it.parentElement!.querySelector("canvas")!;
    expect([canvas.width, canvas.height]).toEqual([2 * W, 2 * H]);
    expect(drawn.seen.told.viewport).toEqual([0, 0, 2 * W, 2 * H]);
    expect(drawn.seen.told.uSize).toEqual([W, H]);
  });

  it("never puts a hill in front of the figure's decimal point, or 84.2 would read as 842", async () => {
    await show({ kilos: wandering });
    const p = (await fly()).parentElement!.querySelector<HTMLElement>("p.figure")!;
    const land = landOf(140, wandering);
    let [read, worst] = [0, -99];
    for (let i = 0; i < 200; i++) {
      pass(100);
      if (Number(p.style.opacity) < 1) continue;
      read++;
      const [top, k] = p.style.transform.match(/-?[\d.]+/g)!.map(Number) as [number, number];
      const size = Number.parseFloat(p.style.fontSize) * k;
      const across = W / 2 + size * 0.22;
      for (let week = 0; week < land.weeks - 0.5; week += 0.12) {
        // The place in this row that is straight under the point.
        let [left, right] = [-40, 40];
        for (let j = 0; j < 16; j++) {
          const mid = (left + right) / 2;
          if (onScreen([mid, 0, zOf(week)])[0] < across) left = mid;
          else right = mid;
        }
        const [, y, depth] = onScreen([left, landAt(land, left, zOf(week)), zOf(week)]);
        if (depth > 1) worst = Math.max(worst, top + size * 0.76 - y);
      }
    }
    expect(read).toBeGreaterThan(100);
    expect(worst).toBeLessThan(1);
  });

  it("puts one dot on the land for each day trained", async () => {
    await show({ trained: ["2026-05-01", "2026-05-03", "2026-05-03", "2026-08-25"] });
    await fly();
    expect(drawn.seen.dots).toBe(3);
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

  it("looks about with the arrows or a drag aside, and straight ahead again a few weeks on", async () => {
    await show();
    const it = await fly();
    fireEvent.keyDown(it, { key: " " });
    pass(5000);
    /** Which way it looks, to the right of straight ahead, in radians. */
    const aside = () => Math.atan2(drawn.seen.told.uView![3]!, -drawn.seen.told.uView![11]!);
    const ahead = aside();
    // Alt and Left goes back a page: the land leaves it alone.
    expect(fireEvent.keyDown(it, { key: "ArrowLeft", altKey: true })).toBe(true);
    pass(2000);
    expect(aside()).toBeCloseTo(ahead, 1);
    fireEvent.keyDown(it, { key: "ArrowLeft" });
    pass(2000);
    expect(aside() - ahead).toBeCloseTo(-0.3, 1);
    fireEvent.keyDown(it, { key: "ArrowRight" });
    pass(2000);
    expect(aside()).toBeCloseTo(ahead, 1);
    const scrolled = it.scrollTop;
    const drag = (pointerType: string) => {
      fireEvent.pointerDown(it, { pointerId: 1, pointerType, clientX: 100, clientY: 300 });
      fireEvent.pointerMove(it, { pointerId: 1, pointerType, clientX: 200, clientY: 330 });
      fireEvent.pointerUp(it, { pointerId: 1, pointerType });
    };
    drag("touch");
    pass(2000);
    expect(aside() - ahead).toBeCloseTo(0.4, 1);
    // A finger scrolls by itself. A mouse pulls the land along.
    expect(it.scrollTop).toBe(scrolled);
    drag("mouse");
    expect(it.scrollTop).toBe(scrolled - 30);
    fireEvent.keyDown(it, { key: "PageUp" });
    pass(3000);
    expect(Math.abs(aside())).toBeLessThan(0.15);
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

  it("comes back to the very day it was over, however short the way", async () => {
    await show();
    const map = screen.getByRole("application", { name: /whole year/i });
    for (let i = 0; i < 2; i++) fireEvent.keyDown(map, { key: "PageDown" });
    const it = await fly();
    fireEvent.wheel(it);
    // Two days on from Monday 29 June.
    it.scrollTop += 24;
    fireEvent.scroll(it);
    pass(4000);
    fireEvent.keyDown(document, { key: "Escape" });
    pass(1600);
    pass(300);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Wednesday 1 July");
  });

  it("takes no keys on its way back, so Space can't send it round again", async () => {
    await show();
    const it = await fly();
    fireEvent.keyDown(it, { key: "End" });
    pass(4000);
    expect(screen.getByRole("button", { name: "Fly again" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    pass(500);
    expect(it.closest("[inert]")).not.toBeNull();
    fireEvent.keyDown(it, { key: " " });
    pass(1100);
    pass(300);
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("flies on, with the keys, when it is called back on its way up", async () => {
    await show();
    await fly();
    pass(6000);
    fireEvent.click(screen.getByRole("tab", { name: "Weeks" }));
    pass(500);
    fireEvent.click(screen.getByRole("tab", { name: "Fly" }));
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(screen.getByRole("slider")).toHaveFocus();
    const before = date();
    pass(5000);
    expect(date()).not.toBe(before);
  });

  it.each(["before", "on"])("gets back to the map though the graphics were taken away %s the way", async (when) => {
    await show();
    const it = await fly();
    pass(4000);
    const lose = () => {
      drawn.seen.gone = true;
      fireEvent(it.parentElement!.querySelector("canvas")!, new Event("webglcontextlost", { cancelable: true }));
    };
    if (when === "before") lose();
    fireEvent.keyDown(document, { key: "Escape" });
    if (when === "on") {
      pass(300);
      act(lose);
    }
    pass(300);
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("draws again once it gets the graphics back, as after a while behind other apps", async () => {
    await show();
    const canvas = (await fly()).parentElement!.querySelector("canvas")!;
    pass(4000);
    const { programs } = drawn.seen;
    const lost = new Event("webglcontextlost", { cancelable: true });
    drawn.seen.gone = true;
    fireEvent(canvas, lost);
    // Only one who asks gets them back.
    expect(lost.defaultPrevented).toBe(true);
    const { draws } = drawn.seen;
    pass(1000);
    expect(drawn.seen.draws).toBe(draws);
    drawn.seen.gone = false;
    fireEvent(canvas, new Event("webglcontextrestored"));
    pass(200);
    // Everything it had made is gone with them.
    expect(drawn.seen.programs).toBe(2 * programs);
    expect(drawn.seen.draws).toBeGreaterThan(draws);
  });

  it("settles on the weeks when it is the weeks that were asked for", async () => {
    await show();
    await fly();
    // 21 weeks in the height of the whole year.
    expect(rowOf(drawn.seen.told.uView!)).toBeCloseTo(H / 21, 1);
    pass(4000);
    fireEvent.click(screen.getByRole("tab", { name: "Weeks" }));
    pass(1550);
    expect(rowOf(drawn.seen.told.uView!)).toBeCloseTo(56, 1);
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

  describe("the names", () => {
    /** Where the date and the buttons begin, down the screen: on a narrow one, some dates take two lines. */
    const words = () => (date().includes("June") ? 500 : 540);
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(150);
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(50);
      vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(words);
    });
    /** Each name's place on the screen, and how plainly it can be read. */
    const names = () =>
      [...sky().querySelectorAll<HTMLElement>("ul > li")].map((el) => {
        const [x = 0, y = 0, k = 1] = el.style.transform.match(/-?[\d.]+/g)?.map(Number) ?? [];
        const mid = x + Number.parseFloat(el.style.getPropertyValue("--aside") || "0") * k;
        // Over its day, or hung under it.
        const top = el.hasAttribute("data-under") ? y + Number.parseFloat(el.style.getPropertyValue("--drop")) * k : y - 56 * k;
        return { name: el.textContent, x, y, plain: el.style.visibility === "visible" ? Number(el.style.opacity) : 0, left: mid - 75 * k, right: mid + 75 * k, top, foot: top + 56 * k };
      });
    /** How far down the screen the figure stands. */
    const figure = () => {
      const p = sky().querySelector<HTMLElement>("p.figure")!;
      const [top, k] = p.style.transform.match(/-?[\d.]+/g)!.map(Number);
      return Number(p.style.opacity) > 0.5 ? top! + 0.75 * Number.parseFloat(p.style.fontSize) * k! : 0;
    };

    // The flight ends before it comes near the last one, which has the figure right over it.
    it.each([
      ["Thursday", ["2026-05-21", "2026-06-11", "2026-07-23", "2026-08-13"]],
      // At the side of the land, which a phone sees little of.
      ["Monday", ["2026-05-18", "2026-06-15", "2026-07-20", "2026-08-10"]],
      ["Sunday", ["2026-05-17", "2026-06-14", "2026-07-19", "2026-08-09"]],
    ])("tell every record for a while, under the figure and over the date: each on a %s", async (_, records) => {
      await show({ records });
      await fly();
      const read = new Map<string, number>();
      for (let i = 0; i < 300; i++) {
        pass(100);
        for (const n of names().filter((n) => n.plain > 0.9)) {
          read.set(n.name!, (read.get(n.name!) ?? 0) + 1);
          expect(n.top).toBeGreaterThan(figure());
          expect(n.foot).toBeLessThan(words());
        }
      }
      expect(records.filter((date) => (read.get(`72.5 kgLift ${date}`) ?? 0) < 10)).toEqual([]);
    });

    it("stand on a pole straight over their day's dot, at the side of the screen too", async () => {
      const monday = "2026-07-20";
      await show({ records: [monday], trained: [monday] });
      await fly();
      const dot = Array.from(drawn.seen.points);
      const [weekday, week, up] = dot as [number, number, number];
      let [read, off] = [0, 0];
      for (let i = 0; i < 300; i++) {
        pass(100);
        const { plain, x, y } = names().find((n) => n.name!.includes(monday))!;
        if (plain < 0.5) continue;
        read++;
        const [dotX, dotY] = onScreen([xOf(weekday), up, zOf(week)]);
        // Its six corners are at the dot or so far up from there as the name is.
        const pole = Array.from(drawn.seen.poles);
        expect(pole).toHaveLength(36);
        expect(pole.slice(0, 3)).toEqual(dot);
        off = Math.max(off, Math.abs(x - dotX), Math.abs(dotY - pole.at(-2)! - y));
      }
      expect(read).toBeGreaterThan(10);
      expect(off).toBeLessThan(0.1);
    });

    it("wait while a hill hides them down to their foot, or they would seem to stand on that hill", async () => {
      await show({ kilos: wandering, records: ["2026-05-16", "2026-06-20", "2026-07-15", "2026-08-05"] });
      await fly();
      const { top } = stackOf(landOf(140, wandering));
      /** The top of the card: on either side stands the same land, a week along. */
      const card = (x: number, z: number) => {
        const day = x / ACROSS + 3;
        const aside = Math.floor((day + 0.5) / 7);
        return top(day - aside * 7, aside - z / ALONG);
      };
      let [read, alone] = [0, 0];
      for (let i = 0; i < 300; i++) {
        pass(100);
        // Once the hills are all the way up.
        if (drawn.seen.told.uTall![0]! < 1) continue;
        const [ex, ey, ez] = drawn.seen.told.uEye as [number, number, number];
        const all = Array.from(drawn.seen.poles);
        const poles = Array.from({ length: all.length / 36 }, (_, i) => all.slice(i * 36, i * 36 + 36)).map(([weekday, week, base, ...rest]) => {
          const [x, z] = [xOf(weekday!), zOf(week!)];
          const [footX, footY] = onScreen([x, base!, z]);
          return { x, z, base: base!, footX, headY: footY - rest[13]! };
        });
        for (const n of names().filter((n) => n.plain > 0.9 && n.top < n.y && n.name !== "Time off")) {
          const { x, z, base } = poles.find((p) => Math.abs(p.footX - n.x) < 0.1 && Math.abs(p.headY - n.y) < 0.1)!;
          // The place on its pole just under the name.
          let up = base;
          while (onScreen([x, up, z])[1] > n.y + 3) up += 0.01;
          read++;
          const far = Math.hypot(ex - x, ez - z);
          if (Array.from({ length: 200 }, (_, d) => 0.1 * d + 0.05 * far + 0.6).some((d) => d < far - 1 && card(x + ((ex - x) * d) / far, z + ((ez - z) * d) / far) > up + ((ey - up) * d) / far)) alone++;
        }
      }
      expect(read).toBeGreaterThan(50);
      expect(alone).toBe(0);
    });

    it("are never written over each other", async () => {
      // Each month's biggest, a day apart.
      await show({ records: ["2026-06-30", "2026-07-01"] });
      await fly();
      let [read, over] = [0, 0];
      for (let i = 0; i < 300; i++) {
        pass(100);
        const [a, b] = names().filter((n) => n.plain > 0.6 && n.name !== "Time off");
        if (a) read++;
        if (a && b && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.foot, b.foot) - Math.max(a.top, b.top) > 1) over++;
      }
      expect(read).toBeGreaterThan(20);
      expect(over).toBe(0);
    });

    it("are there or not there once it is still, never a smudge far off", async () => {
      await show({ records: ["2026-05-21", "2026-06-11", "2026-07-23", "2026-08-13"] });
      const it = await fly();
      fireEvent.wheel(it);
      pass(3000);
      const seen = new Set<number>();
      for (let week = 0; week < 19; week++) {
        it.scrollTop = 84 * week;
        fireEvent.scroll(it);
        pass(3000);
        for (const n of names()) seen.add(n.plain);
      }
      expect([...seen].sort()).toEqual([0, 1]);
    });
  });

  it("has no figure where nothing was weighed for a week, and says why", async () => {
    await show({ unweighed: ["2026-06-20", "2026-07-20"] });
    const it = await fly();
    // Eleven weeks on from 8 April.
    fireEvent.wheel(it);
    it.scrollTop = 84 * 11;
    fireEvent.scroll(it);
    pass(4000);
    expect(at()).toMatch(/^24 June, 8\d\.\d kg$/);
    // White like the date: grey is lost on the black and white of the hills.
    expect(screen.getByText("Weight, 7-day average")).not.toHaveClass("text-muted");
    fireEvent.keyDown(it, { key: "ArrowUp" });
    pass(2000);
    expect(at()).toBe("1 July, no weigh-in in 7 days");
    expect(screen.getByText("No weigh-in in 7 days")).toBeInTheDocument();
    expect(it.parentElement!.querySelector("p span")).toHaveStyle({ opacity: "0" });
  });

  it("keeps its figure while a few days without one go by, but not where it stops on them", async () => {
    // No average from 26 to 29 June.
    await show({ unweighed: ["2026-06-20", "2026-06-29"] });
    const it = await fly();
    const figure = it.parentElement!.querySelector<HTMLElement>("p span")!;
    pass(9000);
    const seen = new Set<string>();
    for (let i = 0; i < 400 && date() !== "28 June"; i++) {
      pass(20);
      seen.add(figure.style.opacity);
    }
    expect([...seen]).toEqual(["1"]);
    fireEvent.keyDown(it, { key: " " });
    pass(3000);
    expect(at()).toBe("29 June, no weigh-in in 7 days");
    expect(figure.style.opacity).toBe("0");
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

  it("ends when a tablet is turned, which keeps the days and doesn't set off by itself when turned back", async () => {
    const turn = await show({ wide: true });
    fireEvent.click(screen.getByRole("button", { name: "Fly over it" }));
    await flight();
    turn(false);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByRole("tab", { name: "Days" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Year" })).toHaveAttribute("aria-selected", "true");
    turn(true);
    pass(1000);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByRole("button", { name: "Fly over it" })).toBeInTheDocument();
  });
});
