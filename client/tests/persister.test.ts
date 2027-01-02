import { describe, it, expect, vi, afterEach } from "vitest";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { persistQueryClientSubscribe, type PersistedClient } from "@tanstack/react-query-persist-client";
import { savesWhatIsSaved } from "../src/lib/persister";
import { showAtOnce } from "../src/lib/showAtOnce";

const saved = { timestamp: 1, buster: "", clientState: { mutations: [], queries: [] } };

/** The module reads storage as it loads, so each test loads it afresh. */
const load = async () => {
  vi.resetModules();
  return (await import("../src/lib/persister")).persister;
};

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("persister", () => {
  it("saves the query cache where storage works", async () => {
    const persister = await load();
    void persister.persistClient(saved);
    await vi.waitFor(() => expect(window.localStorage.getItem("dashboard-query-cache")).not.toBeNull(), { timeout: 3000 });
  });

  it("loads, and keeps nothing, where the browser refuses site data", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    });
    const persister = await load();
    await persister.persistClient(saved);
    expect(await persister.restoreClient()).toBeUndefined();
    await persister.removeClient();
  });

  // The app closed with a set still sending. Opened again it said the set was done, and a minute later it wasn't there.
  it.each([["saved", ["bench", "squat"]], ["refused", ["bench"]]])("keeps a write off the disk until its answer, here %s", async (answer, after) => {
    const qc = new QueryClient();
    const onDisk = vi.fn<(c: PersistedClient) => void>();
    persistQueryClientSubscribe({ queryClient: qc, persister: savesWhatIsSaved({ persistClient: onDisk, restoreClient: () => undefined, removeClient: () => {} }, qc) });
    const last = () => onDisk.mock.lastCall![0].clientState.queries[0]!.state.data;
    qc.setQueryData(["sets"], ["bench"]);
    expect(last()).toEqual(["bench"]);

    let answered!: (saved: boolean) => void;
    const write = new MutationObserver(qc, {
      mutationFn: () => new Promise<void>((yes, no) => (answered = (saved) => (saved ? yes() : no(new Error("no"))))),
      onMutate: () => showAtOnce<string[]>(qc, ["sets"], (s) => [...s, "squat"]),
      onSettled: (_d, err, _v, shown) => shown?.settled(!err),
    }).mutate();
    write.catch(() => {});
    await vi.waitFor(() => expect(answered).toBeDefined());
    expect(qc.getQueryData(["sets"])).toEqual(["bench", "squat"]);
    expect(last()).toEqual(["bench"]);
    answered(answer === "saved");
    await vi.waitFor(() => expect(qc.isMutating()).toBe(0));
    expect(last()).toEqual(after);
  });
});
