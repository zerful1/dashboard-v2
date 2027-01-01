import { useRef, type CSSProperties, type KeyboardEvent, type Ref } from "react";
import { Input } from "@/components/ui/Input";
import { Refused, refusedBy } from "@/components/ui/Refused";
import { cn } from "@/lib/cn";
import { plainKey } from "@/lib/plainKey";
import type { NumberBox, useSetFields } from "./useSetFields";

/** How wide a number runs in the narrow figures, in ems. */
const ems = (s: string) => Math.max(0.5, [...s].reduce((a, c) => a + (c === "." || c === "," ? 0.235 : 0.495), 0.03));
/** What a box shows; with nothing typed and no last time, room for the figure to come. */
const shown = (b: NumberBox, room: string) => b.value || b.hint || room;

const BOTH = [{ id: "set-reps", label: "Reps", unit: "reps", room: "00" }];
const SIDES = [
  { id: "set-left", label: "Left", unit: "left", room: "0" },
  { id: "set-right", label: "Right", unit: "right", room: "0" },
];

/** One huge number to write in, its unit under it. */
function Big({ id, label, unit, box, room, inputRef, decimal = false, last = false, onEnter }: {
  id: string;
  label: string;
  unit: string;
  box: NumberBox;
  room: string;
  inputRef?: Ref<HTMLInputElement>;
  decimal?: boolean;
  /** Its Enter logs the set, instead of moving on. */
  last?: boolean;
  onEnter: () => void;
}) {
  const onKeyDown = (e: KeyboardEvent) => {
    const key = plainKey(e);
    const by = key === "ArrowUp" ? 1 : key === "ArrowDown" ? -1 : null;
    if (by === null && key !== "Enter") return;
    e.preventDefault();
    if (by !== null) box.step(by);
    // Held down, it would log set after set.
    else if (!e.repeat) onEnter();
  };
  return (
    <span className="flex min-w-0 flex-col">
      <Input
        ref={inputRef}
        id={id}
        aria-label={label}
        // Text, so a comma survives: a number field in an English locale read "22,5" as 225.
        type="text"
        inputMode={decimal ? "decimal" : "numeric"}
        autoComplete="off"
        enterKeyHint={last ? "done" : "next"}
        onKeyDown={onKeyDown}
        value={box.value}
        placeholder={box.hint}
        onChange={(e) => box.change(e.target.value)}
        {...refusedBy(`${id}-why`, box.why)}
        style={{ fontSize: "inherit", width: `calc(${ems(shown(box, room))}em + 4px)` }}
        className={cn(
          "figure h-[0.84em] min-h-0 min-w-14 border-transparent p-0 font-[250] tracking-[-0.045em] placeholder:text-muted",
          // With no hint to show, a line says where to write.
          !box.hint && !box.value && "border-dim",
        )}
      />
      <span aria-hidden="true" className="lbl mt-2">
        {unit}
      </span>
      <Refused id={`${id}-why`}>{box.why}</Refused>
    </span>
  );
}

/** The next set, written as large as the room allows. */
export function NextSet({ fields: f, most, onSubmit }: {
  fields: ReturnType<typeof useSetFields>;
  /** The largest the numbers may be, in px. */
  most: number;
  onSubmit: () => void;
}) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const parts = f.sides ? SIDES : BOTH;
  // As large as the room allows, and never larger than two figures in each box would be.
  const usual = (parts.length + 1) * ems("00");
  const total = Math.max(usual, parts.reduce((a, p, i) => a + ems(shown(f.reps[i]!, p.room)), ems(shown(f.kg, "00"))));
  const cap = Math.round(Math.min(f.sides ? 128 : 168, most));
  const blank = ![f.kg, ...f.reps].some((b) => b.value || b.hint);
  // The room the cross and the gaps take, in px.
  const gaps = f.sides ? 72 : 54;
  const size = (ems: number) => `min(${cap}px, calc((100cqw - ${gaps}px) / ${ems}))`;

  return (
    // They grow up from one line, so what is under them stays where it is while a number is typed.
    <div className="flex items-start gap-2 pt-[calc(0.84*var(--usual)-0.84em)] text-(length:--now)" style={{ "--usual": size(usual), "--now": size(total) } as CSSProperties}>
      <Big
        id="set-weight"
        label={f.isBodyweight ? "Added (kg)" : "Weight (kg)"}
        unit={f.isBodyweight ? "kg added" : "kg"}
        box={f.kg}
        room="00"
        decimal
        onEnter={() => inputs.current[0]?.focus()}
      />
      {/* Half way up the numbers. With none yet it would hang over two empty lines, so it waits for one. */}
      <span aria-hidden="true" className={cn("flex h-[0.84em] w-6 shrink-0 items-center justify-center", blank && "invisible")}>
        <span className="figure text-[min(54px,0.4em)] font-[200] text-muted">×</span>
      </span>
      {parts.map((p, i) => {
        const last = i === parts.length - 1;
        return (
          <span key={p.id} className={cn("flex min-w-0", i > 0 && "ml-2")}>
            <Big
              {...p}
              box={f.reps[i]!}
              inputRef={(el) => {
                inputs.current[i] = el;
              }}
              last={last}
              onEnter={last ? onSubmit : () => inputs.current[i + 1]?.focus()}
            />
          </span>
        );
      })}
    </div>
  );
}
