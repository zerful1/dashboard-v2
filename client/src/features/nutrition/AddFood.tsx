import { useContext, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { customToChoice, hitToChoice, recentChoice, type FoodChoice } from "@dashboard/shared";
import { ApiError } from "@/lib/api";
import type { FoodHit, FoodLogUnit, RecentFood } from "@dashboard/shared";
import { cn } from "@/lib/cn";
import { Dots } from "@/components/ui/Dots";
import { buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SheetAction, SheetBar } from "@/components/ui/SheetAction";
import { Tabs } from "@/components/ui/Tabs";
import { Spinner } from "@/components/ui/Spinner";
import { useFoodSearch, useRecents } from "@/hooks/useFoods";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useOnline } from "@/hooks/useOnline";
import { useTargets } from "@/hooks/useTargets";
import { useDiary } from "@/hooks/useDiary";
import { AmountStep } from "./AmountStep";
import { brandLabel } from "./brandLabel";
import { CustomFoodForm, EMPTY_DRAFT } from "./CustomFoodForm";
import { deriveDay } from "./deriveDay";
import { amountOf } from "./DiaryList";
import { barcodeChoice, ScanTab } from "./ScanTab";
import { FoodCredits } from "./FoodCredits";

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
  initial?: { quantity: number; unit: FoodLogUnit; serving?: number };
  /** The barcode it was found by, from Scan. */
  scanned?: string;
}

/** Everything about adding a food: in a sheet, or straight in a page, where there is nothing to close. */
export function AddFood({
  date,
  addEntry,
  onClose,
  isOpen,
}: {
  date: string;
  addEntry: ReturnType<typeof useDiary>["addEntry"];
  onClose?: () => void;
  /** False once the sheet around this is on its way out. */
  isOpen?: () => boolean;
}) {
  const inSheet = useContext(SheetBar) !== undefined;
  const root = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  // Lifted out of SearchTab, so stepping back from the amount step keeps it.
  const [q, setQ] = useState("");
  // A scanned code nobody has filed, carried into Custom so it is saved with the food.
  const [customBarcode, setCustomBarcode] = useState<string | null>(null);
  // What is typed into Custom, lifted so it outlasts the amount step and a failed save.
  const [draft, setDraft] = useState(EMPTY_DRAFT);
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
  const recents = useRecents();
  // Opens on Recent when there is anything to re-log; decided once the list is in, and a picked tab always wins.
  const shown: Tab | null =
    tab ?? (recents.isPending ? null : recents.data && recents.data.length > 0 ? "recent" : "search");

  useEffect(() => {
    if (focusTick === 0) return;
    // Selected, so the next search types over the last; off Search, Done (or the tab) stands in for the Add button that has gone.
    if (searchBox.current) {
      searchBox.current.focus();
      searchBox.current.select();
    } else {
      const stand = doneButton.current ?? root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      stand?.focus({ preventScroll: true });
    }
  }, [focusTick]);

  const choose = (next: Chosen) => {
    // Kept, or the first food ever logged would send a search back to Recent.
    setTab(shown);
    setChosen(next);
  };

  return (
    <div
      ref={root}
      // A double tap on Add would land on whatever takes its place. performance.now: a clock change can't stretch it.
      onClickCapture={(e) => {
        if (performance.now() >= ignoreTapsUntil.current) return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {inSheet && <CaloriesLeft date={date} />}
      {/* Always in the page, or a screen reader misses the first message. A failed add speaks through its toast. */}
      <p role="status" className={cn("truncate text-muted", added !== null && !chosen && "pb-2")}>
        {added && !chosen && !addEntry.isError ? `Added ${added}` : ""}
      </p>
      {added !== null && !chosen && onClose && (
        <SheetAction>
          <button
            ref={doneButton}
            type="button"
            onClick={onClose}
            className={buttonClass("ghost", "min-h-16 flex-1 justify-center border border-edge px-5 no-underline")}
          >
            Done
          </button>
        </SheetAction>
      )}
      {chosen ? (
        <AmountStep
          choice={chosen.choice}
          initial={chosen.initial}
          date={date}
          onBack={() => setChosen(null)}
          onAdd={(input) => {
            if (input.food?.source === "manual") {
              const typed = draft;
              setDraft(EMPTY_DRAFT);
              addEntry.mutate(input, {
                // Put back, unless another food is being typed by now.
                onError: () => {
                  setDraft((now) => (now === EMPTY_DRAFT ? typed : now));
                  setCustomBarcode((now) => now ?? input.food!.barcode ?? null);
                },
              });
            } else addEntry.mutate(input);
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
            className="mb-1"
          />
          {shown === null && <Spinner label="Loading" />}
          {shown === "search" && (
            <SearchTab
              box={searchBox}
              q={q}
              setQ={setQ}
              onPick={(choice) => {
                if (isOpen?.() !== false) choose({ choice });
              }}
            />
          )}
          {shown === "recent" && (
            <RecentTab
              q={recentQ}
              setQ={setRecentQ}
              onPick={(r) => {
                const { choice, serving } = recentChoice(r.item, r.entry);
                choose({ choice, initial: { quantity: r.entry.quantity, unit: r.entry.unit, serving } });
              }}
            />
          )}
          {shown === "scan" && (
            <ScanTab
              ignore={justScanned}
              onFound={(choice, code) => {
                if (isOpen?.() !== false) choose({ choice, scanned: code });
              }}
              onAddYourself={(barcode) => {
                setCustomBarcode(barcode);
                setTab("custom");
              }}
            />
          )}
          {shown === "custom" && (
            <CustomFoodForm draft={draft} setDraft={setDraft} barcode={customBarcode} onNext={(food) => choose({ choice: customToChoice(food) })} />
          )}
        </>
      )}
      <FoodCredits />
    </div>
  );
}

/** What the open day has left, so the choosing is done against it. Nothing until both are known. */
function CaloriesLeft({ date }: { date: string }) {
  // The page behind shows either failure itself.
  const diary = useDiary(date, { errorToast: false });
  const targets = useTargets({ errorToast: false });
  if (diary.isPending || targets.isPending || !diary.hasData || !targets.hasData) return <div className="h-12" />;
  const { kcal, left } = deriveDay(diary.entries, targets.targets, date);
  const over = left !== null && left < 0;
  return (
    <p className="flex h-12 items-baseline gap-2">
      <span className={cn("figure text-[46px]", over && "text-caution")}>{Math.abs(left ?? kcal).toLocaleString("en-GB")}</span>
      <span className="text-muted">{left === null ? "kcal eaten" : over ? "kcal over" : "kcal left"}</span>
    </p>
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
  if (!online) body = <Note>Search needs a connection.</Note>;
  else if (debounced.trim().length < 2) body = <Note>Type at least two letters.</Note>;
  else if (search.isPending) body = <Spinner label="Searching" />;
  else if (search.isError) body = <Note>Search failed. Try again.</Note>;
  else {
    const { hits, warnings } = search.data;
    body = (
      <div>
        {lookup?.failed && hits.some((h) => h.externalId === lookup.id) && <p className="pt-2 text-[13px] text-caution">{lookup.failed}</p>}
        {warnings?.map((w) => (
          <p key={w} className="pt-2 text-[13px] text-caution">
            {w}
          </p>
        ))}
        {hits.length === 0 ? (
          <Note>No matches.</Note>
        ) : (
          hits.map((h) => {
            const kcal = h.per100g?.kcal ?? h.servings[0]?.kcal;
            const loading = lookup?.id === h.externalId && !lookup.failed;
            return (
              <FoodRow
                key={`${h.source}-${h.externalId}`}
                name={h.name}
                detail={brandLabel(h.brand) ?? (h.source === "cofid" ? "UK food table" : "Open Food Facts")}
                onClick={() => void pick(h)}
              >
                {loading ? (
                  <span className="text-[13px] text-muted">Loading…</span>
                ) : (
                  kcal !== undefined && (
                    <>
                      {Math.round(kcal)}
                      <span className="text-base text-muted"> kcal/100 g</span>
                    </>
                  )
                )}
              </FoodRow>
            );
          })
        )}
      </div>
    );
  }

  return (
    <div>
      <FindLine ref={box} label="Search foods" value={q} onChange={setQ} />
      {body}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="pt-[18px] pb-2.5 text-muted">{children}</p>;
}

/** A line to search on, with a drawn magnifier. */
function FindLine({ ref, label, value, onChange }: {
  ref?: Ref<HTMLInputElement>;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-dim text-muted focus-within:border-accent focus-within:text-text focus-within:shadow-[0_1px_0_var(--color-accent)]">
      <svg width="17" height="17" viewBox="0 0 17 17" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="shrink-0">
        <circle cx="7" cy="7" r="5.5" />
        <path d="M11 11l5 5" />
      </svg>
      <Input
        ref={ref}
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-[50px] min-w-0 border-b-0 text-lg placeholder:text-muted focus:shadow-none"
      />
    </div>
  );
}

/** A food as an atlas's index lists a place: name, a word about it, dots, its figure. */
function FoodRow({ name, detail, onClick, children }: { name: string; detail: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[49px] w-full items-baseline py-[13px] text-left hover:bg-accent/5">
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {/* Apart, so each is read as its own word. */}
        <span>{name}</span> <span className="text-[13px] text-muted">{detail}</span>
      </span>
      {/* On the first line's baseline, and only when there is a figure to lead to. */}
      {children !== false && children !== undefined && <Dots className="mb-0 self-baseline" />}
      <span className="figure ml-auto shrink-0 text-2xl font-normal">{children}</span>
    </button>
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
  if (recents.isError) return <Note>Could not load recent foods.</Note>;
  if (recents.data.length === 0) return <Note>Foods you log will appear here.</Note>;
  const filterable = recents.data.length > FILTER_ABOVE;
  const rows = filterable ? recents.data.filter((r) => matches(r.entry.name, q)) : recents.data;
  return (
    <div>
      {filterable && <FindLine label="Filter recent foods" value={q} onChange={setQ} />}
      {rows.length === 0 ? (
        <Note>No recent foods match.</Note>
      ) : (
        rows.map((r) => (
          <FoodRow key={r.entry.id} name={r.entry.name} detail={amountOf(r.entry)} onClick={() => onPick(r)}>
            {Math.round(r.entry.calories)}
            <span className="sr-only"> kcal</span>
          </FoodRow>
        ))
      )}
    </div>
  );
}
