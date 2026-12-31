import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ExerciseMuscles } from "@dashboard/shared";
import { useExerciseMuscles } from "../src/hooks/useExerciseMuscles";
import { DataAhead } from "../src/layout/DataAhead";
import { createQueryClient } from "../src/lib/queryClient";
import * as apiModule from "../src/lib/api";
import { ApiError } from "../src/lib/api";

const auth = vi.hoisted(() => ({ id: "u1" }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: auth.id, email: "a@b.com" }, loading: false }) }));

const SQUAT: ExerciseMuscles = { exercise_name: "Hack Squat", main: ["quads"], also: ["glutes"] };
const CURL: ExerciseMuscles = { exercise_name: "Leg Curl", main: ["hamstrings"], also: [] };

/** By path. After a save the list never answers again, so what shows is what the save put there. */
function mockApi({ refuse = false }: { refuse?: boolean } = {}) {
  const sent: unknown[] = [];
  let reads = 0;
  vi.spyOn(apiModule, "api").mockImplementation(async (path: string, init?: RequestInit) => {
    if (path !== "/api/exercises/muscles") throw new Error(`unmocked path: ${path}`);
    if (init?.method !== "PUT") {
      reads += 1;
      if (sent.length) return new Promise<never>(() => {});
      return [SQUAT, CURL] as never;
    }
    sent.push(JSON.parse(String(init.body)));
    if (refuse) throw new ApiError(400, "No");
    return undefined as never;
  });
  return { sent, reads: () => reads };
}

function show(qc: QueryClient = createQueryClient()) {
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return renderHook(() => useExerciseMuscles(), { wrapper });
}

async function loaded() {
  const hook = show();
  await waitFor(() => expect(hook.result.current.own).toEqual([SQUAT, CURL]));
  return hook;
}

afterEach(() => {
  auth.id = "u1";
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("useExerciseMuscles", () => {
  it("puts a saved row in place of the old one, then asks again", async () => {
    const calls = mockApi();
    const { result } = await loaded();
    const works = { main: ["glutes" as const], also: [] };
    act(() => result.current.save.mutate({ exercise_name: "Hack Squat", works }));
    await waitFor(() => expect(result.current.own).toEqual([CURL, { exercise_name: "Hack Squat", ...works }]));
    expect(calls.sent).toEqual([{ exercise_name: "Hack Squat", works }]);
    await waitFor(() => expect(calls.reads()).toBe(2));
  });

  // Both empty keeps an exercise off the map, which is an answer and not the lack of one.
  it("keeps a row with no muscles", async () => {
    mockApi();
    const { result } = await loaded();
    act(() => result.current.save.mutate({ exercise_name: "Hack Squat", works: { main: [], also: [] } }));
    await waitFor(() => expect(result.current.own).toEqual([CURL, { exercise_name: "Hack Squat", main: [], also: [] }]));
  });

  it("takes the row out when the choice is removed", async () => {
    mockApi();
    const { result } = await loaded();
    act(() => result.current.save.mutate({ exercise_name: "Hack Squat", works: null }));
    await waitFor(() => expect(result.current.own).toEqual([CURL]));
  });

  it("leaves the list as it was when the save fails", async () => {
    mockApi({ refuse: true });
    const { result } = await loaded();
    act(() => result.current.save.mutate({ exercise_name: "Hack Squat", works: null }));
    await waitFor(() => expect(result.current.save.isError).toBe(true));
    expect(result.current.own).toEqual([SQUAT, CURL]);
  });

  it("is asked for ahead of the page", async () => {
    const asked: string[] = [];
    vi.spyOn(apiModule, "api").mockImplementation((path: string) => {
      asked.push(path);
      return new Promise<never>(() => {});
    });
    render(<QueryClientProvider client={createQueryClient()}><DataAhead /></QueryClientProvider>);
    await waitFor(() => expect(asked).toContain("/api/exercises/muscles"), { timeout: 4000 });
  });

  it("never shows one user's cached choices to another", async () => {
    mockApi();
    const qc = createQueryClient();
    const first = show(qc);
    await waitFor(() => expect(first.result.current.own).toBeDefined());
    first.unmount();
    vi.spyOn(apiModule, "api").mockImplementation(() => new Promise<never>(() => {}));
    auth.id = "u2";
    const { result } = show(qc);
    expect(result.current.own).toBeUndefined();
    expect(result.current.isLoading).toBe(true);
  });
});
