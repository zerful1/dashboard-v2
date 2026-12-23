import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { customToChoice, entryToChoice, hitToChoice, itemToChoice, type FoodChoice } from "@dashboard/shared";
import { ApiError } from "@/lib/api";
import type { FoodHit, FoodLogUnit, RecentFood } from "@dashboard/shared";
import { cn } from "@/lib/cn";
import { Sheet } from "@/components/ui/Sheet";
import { buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { List } from "@/components/ui/List";
import { Tabs } from "@/components/ui/Tabs";
import { Spinner } from "@/components/ui/Spinner";
import { useFoodSearch, useRecents } from "@/hooks/useFoods";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useOnline } from "@/hooks/useOnline";
import type { useDiary } from "@/hooks/useDiary";
import { AmountStep } from "./AmountStep";
import { brandLabel } from "./brandLabel";
import { CustomFoodForm } from "./CustomFoodForm";
import { amountOf } from "./DiaryList";
import { barcodeChoice, ScanTab } from "./ScanTab";

type Tab = "search" | "recent" | "scan" | "custom";
const TABS: { id: Tab; label: string }[] = [
  { id: "search", label: "Search" },
  { id: "recent", label: "Recent" },
  { id: "scan", label: "Scan" },
  { id: "custom", label: "Custom" },
];
/** How long taps are ignored after an add: a double tap's second half. */
const DOUBLE_TAP_MS = 400;
/** Fewer recent foods than this are quicker to read than to filter. */
const FILTER_ABOVE = 6;

interface Chosen {
  choice: FoodChoice;
  initial?: { quantity: number; unit: FoodLogUnit };
  /** The barcode it was found by, from Scan. */
  scanned?: string;
}

export function AddFoodSheet({
  open,
  onClose,
  date,
  addEntry,
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  addEntry: ReturnType<typeof useDiary>["addEntry"];
}) {
  const [tab, setTab] = useState<Tab | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  // Lifted out of SearchTab, so stepping back from the amount step keeps it.
  const [q, setQ] = useState("");
  // A scanned code nobody has filed, carried into Custom so it is saved with the food.
  const [customBarcode, setCustomBarcode] = useState<string | null>(null);
  // The barcode just added: the camera is still pointed at it, and would offer it again as if nothing had been added.
  const [justScanned, setJustScanned] = useState<string | null>(null);
  // Recent's filter, lifted for the same reason.
  const [recentQ, setRecentQ] = useState("");
  // The food last added. Its message goes while the next is chosen, so the same food twice is announced twice.
  const [added, setAdded] = useState<string | null>(null);
  // Bumped to move focus after a tab pick or an add. Not on Back, where the keyboard would cover the results.
  const [focusTick, setFocusTick] = useState(0);
  const searchBox = useRef<HTMLInputElement>(null);
  const doneButton = useRef<HTMLButtonElement>(null);
  const ignoreTapsUntil = useRef(0);
  // Content outlives a close by its exit animation, so a scan's lookup can land after the reset: check this first.
  const openRef = useRef(open);
  openRef.current = open;
  const recents = useRecents(open);
  // Opens on Recent when there is anything to re-log; decided once the list is in, and a picked tab always wins.
  const shown: Tab | null =
    tab ?? (recents.isPending ? null : recents.data && recents.data.length > 0 ? "recent" : "search");

  // On opening as well as closing: the closing sheet can still be tapped, and an add then left its message for next time.
  useEffect(() => {
    setChosen(null);
    setTab(null);
    setQ("");
    setCustomBarcode(null);
    setJustScanned(null);
    setRecentQ("");
    setAdded(null);
    setFocusTick(0);
  }, [open]);

  useEffect(() => {
    if (focusTick === 0) return;
    // Selected, so the next search types over the last; off Search, Done stands in for the Add button that has gone.
    if (searchBox.current) {
      searchBox.current.focus();
      searchBox.current.select();
    } else doneButton.current?.focus({ preventScroll: true });
  }, [focusTick]);

  const choose = (next: Chosen) => {
    // Kept, or the first food ever logged would send a search back to Recent.
    setTab(shown);
    setChosen(next);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add food">
      <div
        // A double tap on Add would land on whatever takes its place. performance.now: a clock change can't stretch it.
        onClickCapture={(e) => {
          if (performance.now() >= ignoreTapsUntil.current) return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className={cn("flex items-center justify-between gap-3", added !== null && !chosen && "mb-3")}>
          {/* Always in the page, or a screen reader misses the first message. A failed add speaks through its toast. */}
          <p role="status" className="min-w-0 truncate text-sm text-muted">
            {added && !chosen && !addEntry.isError ? `Added ${added}` : ""}
          </p>
          {added !== null && !chosen && (
            <button ref={doneButton} type="button" onClick={onClose} className={buttonClass("ghost", "shrink-0")}>
              Done
            </button>
          )}
        </div>
        <div className="max-h-[70vh] overflow-y-auto">
          {chosen ? (
            <AmountStep
              choice={chosen.choice}
              initial={chosen.initial}
              date={date}
              onBack={() => setChosen(null)}
              onAdd={(input) => {
                addEntry.mutate(input);
                ignoreTapsUntil.current = performance.now() + DOUBLE_TAP_MS;
                setAdded(input.name);
                setChosen(null);
                // That barcode belonged to the food just added.
                setCustomBarcode(null);
                setJustScanned(chosen.scanned ?? null);
                setRecentQ("");
                setFocusTick((n) => n + 1);
              }}
            />
          ) : (
            <>
              <Tabs
                tabs={TABS}
                value={shown}
                onChange={(next) => {
                  setTab(next);
                  // Picking a tab is asking afresh, so Scan reads the same packet again.
                  setJustScanned(null);
                  if (next === "search") setFocusTick((n) => n + 1);
                }}
                className="mb-3"
              />
              {shown === null && <Spinner label="Loading" />}
              {shown === "search" && (
                <SearchTab
                  box={searchBox}
                  q={q}
                  setQ={setQ}
                  onPick={(choice) => {
                    if (openRef.current) choose({ choice });
                  }}
                />
              )}
              {shown === "recent" && (
                <RecentTab
                  q={recentQ}
                  setQ={setRecentQ}
                  onPick={(r) =>
                    choose({
                      choice: r.item ? itemToChoice(r.item) : entryToChoice(r.entry),
                      initial: { quantity: r.entry.quantity, unit: r.entry.unit },
                    })
                  }
                />
              )}
              {shown === "scan" && (
                <ScanTab
                  ignore={justScanned}
                  onFound={(choice, code) => {
                    if (openRef.current) choose({ choice, scanned: code });
                  }}
                  onAddYourself={(barcode) => {
                    setCustomBarcode(barcode);
                    setTab("custom");
                  }}
                />
              )}
              {shown === "custom" && (
                <CustomFoodForm barcode={customBarcode} onNext={(food) => choose({ choice: customToChoice(food) })} />
              )}
            </>
          )}
          {/* Required by the data licences. */}
          <p className="mt-4 text-[10px] leading-snug text-muted">
            Food data: Open Food Facts (ODbL) · CoFID 2021 (Open Government Licence v3.0)
          </p>
        </div>
      </div>
    </Sheet>
  );
}

function SearchTab({ box, q, setQ, onPick }: {
  box: Ref<HTMLInputElement>;
  q: string;
  setQ: (q: string) => void;
  onPick: (choice: FoodChoice) => void;
}) {
  const debounced = useDebouncedValue(q, 300);
  const online = useOnline();
  const search = useFoodSearch(online ? debounced : "");
  const [lookup, setLookup] = useState<{ id: string; failed?: string } | null>(null);
  // An answer belongs to the pick that asked: a newer pick, or leaving the tab, makes it stale.
  const latest = useRef(0);
  useEffect(() => () => void latest.current++, []);

  // A branded hit listed without nutrients is read by its barcode when picked, as a scan is.
  async function pick(h: FoodHit) {
    if (h.servings.length > 0) return onPick(hitToChoice(h));
    const ask = ++latest.current;
    setLookup({ id: h.externalId });
    try {
      const choice = await barcodeChoice(h.barcode ?? h.externalId);
      if (ask === latest.current) onPick(choice);
    } catch (err) {
      if (ask !== latest.current) return;
      const failed = err instanceof ApiError && err.status === 404 ? "Open Food Facts has no nutrition for that product"
        : err instanceof ApiError ? err.message : "Product lookup is unavailable right now";
      setLookup({ id: h.externalId, failed });
    }
  }

  let body: ReactNode;
  if (!online) body = <p className="text-sm text-muted">Search needs a connection.</p>;
  else if (debounced.trim().length < 2) body = <p className="text-sm text-muted">Type at least two letters.</p>;
  else if (search.isPending) body = <Spinner label="Searching" />;
  else if (search.isError) body = <p className="text-sm text-muted">Search failed. Try again.</p>;
  else {
    const { hits, warnings } = search.data;
    body = (
      <div className="space-y-2">
        {lookup?.failed && hits.some((h) => h.externalId === lookup.id) && <p className="text-xs text-caution">{lookup.failed}</p>}
        {warnings?.map((w) => (
          <p key={w} className="text-xs text-caution">
            {w}
          </p>
        ))}
        {hits.length === 0 ? (
          <p className="text-sm text-muted">No matches.</p>
        ) : (
          <List>
            {hits.map((h) => {
              const kcal = h.per100g?.kcal ?? h.servings[0]?.kcal;
              const loading = lookup?.id === h.externalId && !lookup.failed;
              return (
                <button
                  key={`${h.source}-${h.externalId}`}
                  onClick={() => void pick(h)}
                  className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-accent/5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{h.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {brandLabel(h.brand) ?? (h.source === "cofid" ? "UK food table" : "Open Food Facts")}
                    </span>
                  </span>
                  <span className="tnum shrink-0 text-xs text-muted">
                    {loading ? "Loading…" : kcal !== undefined && `${Math.round(kcal)} kcal/100 g`}
                  </span>
                </button>
              );
            })}
          </List>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Input ref={box} aria-label="Search foods" placeholder="Search foods" value={q} onChange={(e) => setQ(e.target.value)} />
      {body}
    </div>
  );
}

/** Every word typed is somewhere in the name, in any order. */
function matches(name: string, q: string): boolean {
  const lower = name.toLowerCase();
  return q.toLowerCase().split(/\s+/).every((word) => lower.includes(word));
}

function RecentTab({ q, setQ, onPick }: { q: string; setQ: (q: string) => void; onPick: (r: RecentFood) => void }) {
  const recents = useRecents();
  if (recents.isPending) return <Spinner label="Loading recent foods" />;
  if (recents.isError) return <p className="text-sm text-muted">Could not load recent foods.</p>;
  if (recents.data.length === 0) return <p className="text-sm text-muted">Foods you log will appear here.</p>;
  const filterable = recents.data.length > FILTER_ABOVE;
  const rows = filterable ? recents.data.filter((r) => matches(r.entry.name, q)) : recents.data;
  return (
    <div className="space-y-3">
      {filterable && (
        <Input aria-label="Filter recent foods" placeholder="Filter recent foods" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No recent foods match.</p>
      ) : (
        <List>
          {rows.map((r) => (
            <button
              key={r.entry.id}
              onClick={() => onPick(r)}
              className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-accent/5"
            >
              <span className="min-w-0 flex-1 truncate text-sm">
                <span>{r.entry.name}</span> <span className="text-muted">· {amountOf(r.entry)}</span>
              </span>
              <span className="tnum shrink-0 text-xs text-muted">{Math.round(r.entry.calories)} kcal</span>
            </button>
          ))}
        </List>
      )}
    </div>
  );
}
