import { useEffect, useRef, useState, type ReactNode } from "react";
import { customToChoice, entryToChoice, hitToChoice, itemToChoice, type FoodChoice } from "@dashboard/shared";
import { nutritionApi } from "@/api/nutrition";
import { ApiError } from "@/lib/api";
import type { FoodHit, FoodLogUnit, RecentFood } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Input } from "@/components/ui/Input";
import { List } from "@/components/ui/List";
import { Tabs } from "@/components/ui/Tabs";
import { Spinner } from "@/components/ui/Spinner";
import { useFoodSearch, useRecents } from "@/hooks/useFoods";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useOnline } from "@/hooks/useOnline";
import type { useDiary } from "@/hooks/useDiary";
import { AmountStep } from "./AmountStep";
import { CustomFoodForm } from "./CustomFoodForm";
import { amountOf } from "./DiaryList";
import { ScanTab } from "./ScanTab";

type Tab = "search" | "recent" | "scan" | "custom";
const TABS: { id: Tab; label: string }[] = [
  { id: "search", label: "Search" },
  { id: "recent", label: "Recent" },
  { id: "scan", label: "Scan" },
  { id: "custom", label: "Custom" },
];
interface Chosen {
  choice: FoodChoice;
  initial?: { quantity: number; unit: FoodLogUnit };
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
  // Content outlives a close by its exit animation, so a scan's lookup can land after the reset: check this first.
  const openRef = useRef(open);
  openRef.current = open;
  const recents = useRecents(open);
  // Opens on Recent when there is anything to re-log; decided once the list is in, and a picked tab always wins.
  const shown: Tab | null =
    tab ?? (recents.isPending ? null : recents.data && recents.data.length > 0 ? "recent" : "search");

  useEffect(() => {
    if (!open) {
      setChosen(null);
      setTab(null);
      setQ("");
      setCustomBarcode(null);
    }
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title="Add food">
      <div className="max-h-[70vh] overflow-y-auto">
        {chosen ? (
          <AmountStep
            choice={chosen.choice}
            initial={chosen.initial}
            date={date}
            onBack={() => setChosen(null)}
            onAdd={(input) => {
              addEntry.mutate(input);
              onClose();
            }}
          />
        ) : (
          <>
            <Tabs tabs={TABS} value={shown} onChange={setTab} className="mb-3" />
            {shown === null && <Spinner label="Loading" />}
            {shown === "search" && (
              <SearchTab
                q={q}
                setQ={setQ}
                onPick={(choice) => {
                  if (openRef.current) setChosen({ choice });
                }}
              />
            )}
            {shown === "recent" && (
              <RecentTab
                onPick={(r) =>
                  setChosen({
                    choice: r.item ? itemToChoice(r.item) : entryToChoice(r.entry),
                    initial: { quantity: r.entry.quantity, unit: r.entry.unit },
                  })
                }
              />
            )}
            {shown === "scan" && (
              <ScanTab
                onFound={(choice) => {
                  if (openRef.current) setChosen({ choice });
                }}
                onAddYourself={(barcode) => {
                  setCustomBarcode(barcode);
                  setTab("custom");
                }}
              />
            )}
            {shown === "custom" && (
              <CustomFoodForm barcode={customBarcode} onNext={(food) => setChosen({ choice: customToChoice(food) })} />
            )}
          </>
        )}
        {/* Required by the data licences. */}
        <p className="mt-4 text-[10px] leading-snug text-muted">
          Food data: Open Food Facts (ODbL) · CoFID 2021 (Open Government Licence v3.0)
        </p>
      </div>
    </Sheet>
  );
}

function SearchTab({ q, setQ, onPick }: { q: string; setQ: (q: string) => void; onPick: (choice: FoodChoice) => void }) {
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
      const r = await nutritionApi.barcode(h.barcode ?? h.externalId);
      if (ask === latest.current) onPick(r.source === "library" ? itemToChoice(r.item) : hitToChoice(r.hit));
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
        {lookup?.failed && <p className="text-xs text-caution">{lookup.failed}</p>}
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
                      {h.brand ?? (h.source === "cofid" ? "UK food table" : "Open Food Facts")}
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
      <Input aria-label="Search foods" placeholder="Search foods" value={q} onChange={(e) => setQ(e.target.value)} />
      {body}
    </div>
  );
}

function RecentTab({ onPick }: { onPick: (r: RecentFood) => void }) {
  const recents = useRecents();
  if (recents.isPending) return <Spinner label="Loading recent foods" />;
  if (recents.isError) return <p className="text-sm text-muted">Could not load recent foods.</p>;
  if (recents.data.length === 0) return <p className="text-sm text-muted">Foods you log will appear here.</p>;
  return (
    <List>
      {recents.data.map((r) => (
        <button
          key={r.entry.id}
          onClick={() => onPick(r)}
          className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-accent/5"
        >
          <span className="min-w-0 flex-1 truncate text-sm">
            <span>{r.entry.name}</span> <span className="text-muted">· {amountOf(r.entry)}</span>
          </span>
          <span className="tnum shrink-0 text-xs text-muted">{Math.round(r.entry.calories)}</span>
        </button>
      ))}
    </List>
  );
}
