import { useContext, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { customToChoice, FOOD_SEARCH_MAX, hitToChoice, recentChoice, type FoodChoice } from "@dashboard/shared";
import { ApiError } from "@/lib/api";
import { failureMessage } from "@/lib/queryClient";
import type { DiaryEntryInput, FoodHit, FoodLogUnit, RecentFood } from "@dashboard/shared";
import { announce } from "@/lib/announce";
import { cn } from "@/lib/cn";
import { foundOf, n0 } from "@/lib/number";
import { Dots } from "@/components/ui/Dots";
import { buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Problem } from "@/components/ui/Problem";
import { SheetAction, SheetBar } from "@/components/ui/SheetAction";
import { Tabs } from "@/components/ui/Tabs";
import { Spinner } from "@/components/ui/Spinner";
import { useFoodSearch, useLoggedFoods, useRecents } from "@/hooks/useFoods";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { DOUBLE_TAP_MS } from "@/hooks/useOneTap";
import { useOnline } from "@/hooks/useOnline";
import { useSaid } from "@/hooks/useSaid";
import { useTargets } from "@/hooks/useTargets";
import { useDiary } from "@/hooks/useDiary";
import { useWide } from "@/hooks/useWide";
import { AmountStep } from "./AmountStep";
import { brandLabel } from "./brandLabel";
import { CustomFoodForm, draftOf, EMPTY_DRAFT } from "./CustomFoodForm";
import { deriveDay } from "./deriveDay";
import { amountOf } from "./DiaryList";
import { barcodeChoice, ScanTab } from "./ScanTab";
import { FoodCredits } from "./FoodCredits";
import { clockOf } from "./meals";

type Tab = "search" | "recent" | "scan" | "custom";
const TABS: { id: Tab; label: string }[] = [
  { id: "search", label: "Search" },
  { id: "recent", label: "Recent" },
  { id: "scan", label: "Scan" },
  { id: "custom", label: "Custom" },
];
/** Fewer recent foods than this are quicker to read than to filter. */
const FILTER_ABOVE = 6;

interface Chosen {
  choice: FoodChoice;
  initial?: { quantity: number; unit: FoodLogUnit; serving?: number };
  /** From Scan: the barcode, and the food as it was found. */
  scanned?: { code: string; food: FoodChoice };
}

/** A food from the log, to be logged again at the amount it had last. */
function again({ item, entry }: RecentFood): Chosen {
  const { choice, serving } = recentChoice(item, entry);
  return { choice, initial: { quantity: entry.quantity, unit: entry.unit, serving } };
}

/** Everything about adding a food: in a sheet, or straight in a page, where there is nothing to close. */
export function AddFood({
  date,
  past = false,
  addEntry,
  onClose,
  isOpen,
}: {
  date: string;
  /** The day is over, so it asks when the food was eaten. */
  past?: boolean;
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
  // The time last given to a past day's food: a meal is rarely one thing.
  const [pastTime, setPastTime] = useState<string | null>(null);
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

  /** Opens a scanned food as if it had been typed in, under its barcode, so the next scan finds the one put right. */
  const fixLabel = ({ code, food }: { code: string; food: FoodChoice }) => {
    setDraft(draftOf(food));
    setCustomBarcode(code);
    setChosen(null);
    setTab("custom");
    setFocusTick((n) => n + 1);
  };

  const add = (input: DiaryEntryInput, from: Chosen) => {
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
    // Not today's: the next food is most likely being eaten now.
    if (past && input.logged_at) setPastTime(clockOf(input.logged_at));
    setChosen(null);
    // That barcode belonged to the food just added.
    setCustomBarcode(null);
    setJustScanned(from.scanned?.code ?? null);
    setRecentQ("");
    setFocusTick((n) => n + 1);
  };

  return (
    <div
      ref={root}
      // In a page the list scrolls under its tabs, and never past the screen's end.
      className={cn(!inSheet && "flex min-h-0 flex-col")}
      // A double tap on Add would land on whatever takes its place. performance.now: a clock change can't stretch it.
      onClickCapture={(e) => {
        if (performance.now() >= ignoreTapsUntil.current) return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {inSheet && <CaloriesLeft date={date} />}
      {/* Always in the page, or a screen reader misses the first message. A failed add speaks through its toast. On a desktop
          the new row is in sight, so there it is only said. */}
      <p role="status" className={cn(inSheet ? "truncate text-muted" : "sr-only", added !== null && !chosen && "pb-2")}>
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
      {!chosen && (
        <Tabs
          tabs={TABS}
          value={shown}
          onChange={(next) => {
            setTab(next);
            // Picking a tab is asking afresh, so Scan reads the same packet again.
            setJustScanned(null);
            if (next === "search") setFocusTick((n) => n + 1);
          }}
          className="mb-1 shrink-0"
        />
      )}
      {/* Keyed, so the amount step starts at its top, however far down the list its food was. */}
      <div
        key={chosen ? "amount" : "list"}
        {...(!chosen && shown && { role: "tabpanel", "aria-label": TABS.find((t) => t.id === shown)!.label })}
        className={cn(!inSheet && "relative -mx-2.5 min-h-0 overflow-y-auto px-2.5", chosen && "scroll-pb-20")}
      >
        {chosen && (
          <AmountStep
            choice={chosen.choice}
            initial={chosen.initial}
            date={date}
            startTime={past ? (pastTime ?? clockOf(new Date().toISOString())) : undefined}
            onBack={() => setChosen(null)}
            onFixLabel={chosen.scanned && (() => fixLabel(chosen.scanned!))}
            onAdd={(input) => add(input, chosen)}
          />
        )}
        {!chosen && shown === null && <Spinner label="Loading" />}
        {!chosen && shown === "search" && (
          <SearchTab
            box={searchBox}
            q={q}
            setQ={setQ}
            onPick={(choice) => {
              if (isOpen?.() !== false) choose({ choice });
            }}
            onPickLogged={(r) => choose(again(r))}
          />
        )}
        {!chosen && shown === "recent" && <RecentTab q={recentQ} setQ={setRecentQ} onPick={(r) => choose(again(r))} />}
        {!chosen && shown === "scan" && (
          <ScanTab
            ignore={justScanned}
            onFound={(food, code) => {
              if (isOpen?.() === false) return;
              const { link } = food;
              const last = link.kind === "item" && recents.data?.find((r) => r.item?.id === link.foodItemId);
              choose({ ...(last ? again(last) : { choice: food }), scanned: { code, food } });
            }}
            onAddYourself={(barcode) => {
              setCustomBarcode(barcode);
              setTab("custom");
            }}
          />
        )}
        {!chosen && shown === "custom" && (
          <CustomFoodForm draft={draft} setDraft={setDraft} barcode={customBarcode} onNext={(food) => choose({ choice: customToChoice(food) })} />
        )}
        <FoodCredits />
      </div>
    </div>
  );
}

/** What the open day has left, so the choosing is done against it. Nothing until both are known. */
function CaloriesLeft({ date }: { date: string }) {
  const diary = useDiary(date);
  const targets = useTargets();
  if (diary.isPending || targets.isPending || !diary.hasData || !targets.hasData) return <div className="h-12" />;
  const { kcal, left } = deriveDay(diary.entries, targets.targets, date);
  const over = left !== null && left < 0;
  return (
    <p className="flex h-12 items-baseline gap-2">
      <span className={cn("figure text-[46px]", over && "text-caution")}>{n0(Math.abs(left ?? kcal))}</span>
      <span className="text-muted">{left === null ? "kcal eaten" : over ? "kcal over" : "kcal left"}</span>
    </p>
  );
}

/** One food, whichever list it came from. */
const foodKey = (source: string, id: string | null) => `${source}-${id}`;

function SearchTab({ box, q, setQ, onPick, onPickLogged }: {
  box: Ref<HTMLInputElement>;
  q: string;
  setQ: (q: string) => void;
  onPick: (choice: FoodChoice) => void;
  onPickLogged: (food: RecentFood) => void;
}) {
  const debounced = useDebouncedValue(q, 300);
  const online = useOnline();
  const search = useFoodSearch(online ? debounced : "");
  const logged = useLoggedFoods(online ? debounced : "");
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
      const failed = err instanceof ApiError && err.status === 404 ? "Open Food Facts has no nutrition for that product" : failureMessage(err);
      setLookup({ id: h.externalId, failed });
      announce(failed);
    }
  }

  const mine = logged.data ?? [];
  const have = new Set(mine.map(({ item }) => item && foodKey(item.external_source, item.external_id)));
  const hits = (search.data?.hits ?? []).filter((h) => !have.has(foodKey(h.source, h.externalId)));
  const failed = search.isError && (search.error instanceof ApiError && search.error.status === 429 ? search.error.message : "Search failed");
  const searching = online && debounced.trim().length >= 2;
  const found = mine.length + hits.length;
  // The list fills in without a word, so its end is said.
  const outcome = !searching || logged.isPending || search.isPending ? null : failed || foundOf(found, "food");
  useEffect(() => {
    if (outcome) announce(outcome);
  }, [outcome, debounced]);

  let body: ReactNode;
  if (!online) body = <Note>Search needs a connection.</Note>;
  else if (!searching) body = <Note>Type at least two letters.</Note>;
  // Theirs come first, so nothing is shown until those are in, or they would push down what is being reached for.
  else if (logged.isPending) body = <Spinner label="Searching" />;
  else {
    body = (
      <div>
        {mine.map((r) => (
          <FoodRow key={r.entry.id} name={r.entry.name} detail={amountOf(r.entry)} onClick={() => onPickLogged(r)}>
            {n0(r.entry.calories)}
            <span className="text-base text-muted"> kcal</span>
          </FoodRow>
        ))}
        {search.isPending && <Spinner label="Searching" />}
        {failed && <Problem onRetry={() => void search.refetch()}>{failed}</Problem>}
        {search.data?.warnings?.map((w) => (
          <p key={w} className="pt-2 text-[0.8125rem] text-caution">
            {w}
          </p>
        ))}
        {hits.length === 0 ? (
          search.isSuccess && mine.length === 0 && <Note>No matches</Note>
        ) : (
          hits.map((h) => {
            const kcal = h.per100g?.kcal ?? h.servings[0]?.kcal;
            const asked = lookup?.id === h.externalId ? lookup : null;
            const loading = asked !== null && !asked.failed;
            return (
              <FoodRow
                key={foodKey(h.source, h.externalId)}
                name={h.name}
                detail={brandLabel(h.brand) ?? (h.source === "cofid" ? "UK food table" : "Open Food Facts")}
                problem={asked?.failed}
                onClick={() => void pick(h)}
              >
                {loading ? (
                  <span className="text-[0.8125rem] text-muted">Loading…</span>
                ) : (
                  kcal !== undefined && (
                    <>
                      {n0(kcal)}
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

/** A line to search on, with a drawn magnifier. It stays in sight over the list below it, a little clear of the first row's focus ring. */
function FindLine({ ref, label, value, onChange }: {
  ref?: Ref<HTMLInputElement>;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const wide = useWide();
  const inSheet = useContext(SheetBar) !== undefined;
  return (
    <div
      className={cn(
        "sticky z-10 mb-1 flex items-center gap-3 border-b border-dim bg-bg text-muted focus-within:border-accent focus-within:text-text focus-within:shadow-[0_1px_0_var(--color-accent)]",
        // Up over the room a sheet has above its title, where the list would show. A desktop has the sheet's cross there too, so
        // the line stops level with it, with black above.
        inSheet ? "-top-3.5 lg:-top-3 lg:mt-1.5 lg:pr-12 lg:before:absolute lg:before:inset-x-0 lg:before:bottom-full lg:before:h-[18px] lg:before:bg-bg" : "top-0",
      )}
    >
      <svg width="17" height="17" viewBox="0 0 17 17" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="shrink-0">
        <circle cx="7" cy="7" r="5.5" />
        <path d="M11 11l5 5" />
      </svg>
      <Input
        ref={ref}
        aria-label={label}
        placeholder={label}
        maxLength={FOOD_SEARCH_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        enterKeyHint="search"
        // The list is there as they type: the key only puts the keyboard away, to show it.
        onKeyDown={(e) => {
          if (e.key === "Enter" && !wide) e.currentTarget.blur();
        }}
        className="min-h-[50px] min-w-0 border-b-0 text-lg placeholder:text-muted focus:shadow-none"
      />
    </div>
  );
}

/** A food as an atlas's index lists a place: name, a word about it, dots, its figure. */
function FoodRow({ name, detail, problem, onClick, children }: {
  name: string;
  detail: string;
  /** Why it couldn't be picked, said where it was pressed. */
  problem?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[49px] w-full scroll-mt-14 items-baseline py-[13px] text-left hover:bg-accent/5">
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {/* Apart, so each is read as its own word. */}
        <bdi>{name}</bdi> <span className="text-[0.8125rem] text-muted">{detail}</span>
        {problem && <span className="mt-1 block text-[0.8125rem] text-caution">{problem}</span>}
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
  const all = recents.data ?? [];
  const filterable = all.length > FILTER_ABOVE;
  const rows = filterable ? all.filter((r) => matches(r.entry.name, q)) : all;
  useSaid(filterable && q.trim() ? foundOf(rows.length, "food") : "");
  if (recents.isPending) return <Spinner label="Loading recent foods" />;
  // Not on isError: a failed refresh keeps the foods it had.
  if (!recents.data) return <Problem onRetry={() => void recents.refetch()}>Couldn&apos;t load your recent foods</Problem>;
  if (all.length === 0) return <Note>Foods you log will appear here.</Note>;
  return (
    <div>
      {filterable && <FindLine label="Filter recent foods" value={q} onChange={setQ} />}
      {rows.length === 0 ? (
        <Note>No recent foods match</Note>
      ) : (
        rows.map((r) => (
          <FoodRow key={r.entry.id} name={r.entry.name} detail={amountOf(r.entry)} onClick={() => onPick(r)}>
            {n0(r.entry.calories)}
            <span className="sr-only"> kcal</span>
          </FoodRow>
        ))
      )}
    </div>
  );
}
