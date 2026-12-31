import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { showAtOnce } from "../src/lib/showAtOnce";

const KEY = ["list"];
const add = (n: number) => (list: number[]) => [...list, n];
async function setup() {
  const qc = new QueryClient();
  qc.setQueryData(KEY, [1]);
  return { qc, shown: () => qc.getQueryData(KEY), write: (n: number) => showAtOnce<number[]>(qc, KEY, add(n)) };
}

describe("a write shown at once", () => {
  it("is there before the answer, with what was there before it", async () => {
    const { shown, write } = await setup();
    const two = await write(2);
    expect(shown()).toEqual([1, 2]);
    expect(two.before).toEqual([1]);
    two.settled(true);
    expect(shown()).toEqual([1, 2]);
  });

  // Each put back the list as it was before it, and the second one's still held the first.
  it.each([[0, 1], [1, 0]])("leaves nothing behind when two fail together, number %i first", async (first, second) => {
    const { shown, write } = await setup();
    const writes = [await write(2), await write(3)];
    writes[first]!.settled(false);
    expect(shown()).toEqual([1, first ? 2 : 3]);
    writes[second]!.settled(false);
    expect(shown()).toEqual([1]);
  });

  it("keeps the one that was saved, whichever is answered first", async () => {
    const { shown, write } = await setup();
    const [two, three] = [await write(2), await write(3)];
    three.settled(true);
    two.settled(false);
    expect(shown()).toEqual([1, 3]);
    // The next write starts from there.
    (await write(4)).settled(false);
    expect(shown()).toEqual([1, 3]);
  });

  it("leaves a newer answer from the server alone", async () => {
    const { qc, shown, write } = await setup();
    const two = await write(2);
    qc.setQueryData(KEY, [1, 9]);
    const three = await write(3);
    two.settled(false);
    expect(shown()).toEqual([1, 9, 3]);
    three.settled(false);
    expect(shown()).toEqual([1, 9]);
  });

  it("shows nothing over a list that hasn't loaded, and drops the read that may be older than the write", async () => {
    const qc = new QueryClient();
    let answer!: (list: number[]) => void;
    void qc.fetchQuery({ queryKey: KEY, queryFn: () => new Promise<number[]>((done) => (answer = done)) }).catch(() => {});
    const two = await showAtOnce<number[]>(qc, KEY, add(2));
    expect(two.before).toBeUndefined();
    expect(qc.getQueryState(KEY)?.fetchStatus).toBe("fetching");
    two.settled(true);
    answer([1]);
    await new Promise((done) => setTimeout(done));
    expect(qc.getQueryData(KEY)).toBeUndefined();
  });
});
