import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query";

interface Write {
  change: (data: unknown) => unknown;
  waiting: boolean;
}
/** A query's answer before the writes still on their way, those writes in order, and what they come to. */
interface Pile {
  base: unknown;
  writes: Write[];
  shown: unknown;
}
const piles = new WeakMap<QueryClient, Map<string, Pile>>();

export interface Shown<T> {
  /** What was there before this write; nothing if it hadn't loaded. */
  before: T | undefined;
  /** For onSettled, before anything is asked for again: a write that failed is taken back, and only that one. */
  settled: (saved: boolean) => void;
}

/**
 * Shows a write on the screen before the server has answered. The list as it was must never be put back after a failure:
 * that also undoes, or brings back, what other writes did meanwhile, and two sets failing together left one shown as saved.
 * So a failed write is left out, and the others are done again over what the server last said.
 */
export async function showAtOnce<T>(qc: QueryClient, key: QueryKey, change: (data: T) => T): Promise<Shown<T>> {
  // Nothing loaded stays so: one row alone would read as the whole list. Its first read may be older than the write.
  if (qc.getQueryData(key) === undefined) return { before: undefined, settled: () => void qc.cancelQueries({ queryKey: key }) };
  await qc.cancelQueries({ queryKey: key });
  const before = qc.getQueryData<T>(key);
  const all = piles.get(qc) ?? new Map<string, Pile>();
  piles.set(qc, all);
  const id = hashKey(key);
  const there = all.get(id);
  // Anything else than what was left there is a newer answer, and the writes before it are the server's to tell of.
  const pile = there && there.shown === before ? there : { base: before, writes: [], shown: before };
  all.set(id, pile);
  const show = () => {
    qc.setQueryData(key, pile.writes.reduce((data, w) => w.change(data), pile.base));
    pile.shown = qc.getQueryData(key);
  };
  const write: Write = { change: change as Write["change"], waiting: true };
  pile.writes.push(write);
  show();
  return {
    before,
    settled: (saved) => {
      write.waiting = false;
      if (!saved && qc.getQueryData(key) === pile.shown) {
        pile.writes = pile.writes.filter((w) => w !== write);
        show();
      }
      if (all.get(id) === pile && !pile.writes.some((w) => w.waiting)) all.delete(id);
    },
  };
}

/** For onSettled: whether no other write of this kind is on its way. A refetch before then would wipe what those show. */
export const lastToSettle = (qc: QueryClient, mutationKey: QueryKey): boolean =>
  // The one settling still counts itself.
  qc.isMutating({ mutationKey }) <= 1;
