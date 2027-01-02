import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { shiftISO } from "@dashboard/shared";
import type { Zoom } from "@/layout/MapTabs";
import { plainKey } from "@/lib/plainKey";
import { GUTTER, type Maps } from "./useMaps";
import { dayAt, spot, within, type YearMap } from "./yearMap";

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 7, ArrowDown: -7, PageUp: 28, PageDown: -28 };

/** Picking a day off the land, with keys, a finger or a tap. */
export function useReading(map: YearMap, picked: string, { far, sheet, panel, size, followed }: Maps, { wide, onZoom, onDay, onEdit }: {
  wide: boolean;
  onZoom: (zoom: Zoom) => void;
  onDay: (day: string) => void;
  /** Opens or closes the time off form. */
  onEdit: (editing: boolean) => void;
}) {
  const pick = (date: string) => {
    const next = within(map, date);
    if (next === picked) return;
    onEdit(false);
    onDay(next);
  };
  /** What the day holds stands under the map, and with large text below the screen. Not as a finger reads: the land would move under it. */
  const show = () => panel.current?.scrollIntoView?.({ block: "nearest" });
  const onKeys = (e: KeyboardEvent) => {
    const key = plainKey(e);
    if (key in STEPS) {
      e.preventDefault();
      pick(shiftISO(picked, STEPS[key]!));
      show();
    } else if (e.key === "Enter" && e.currentTarget === far.current && !wide) onZoom("weeks");
  };
  /** The day under a finger. */
  const under = (e: { clientX: number; clientY: number }, box: RefObject<HTMLElement | null>, w: number, row: number) => {
    const r = box.current!.getBoundingClientRect();
    return dayAt(map, Math.floor((e.clientX - r.left - GUTTER) / (w / 7)), Math.floor((e.clientY - r.top) / row));
  };

  // A finger reads the year as it moves; a tap comes closer. On the click, not the lift, or the same tap also lands on the weeks.
  const finger = useRef<{ x: number; y: number; far: number } | null>(null);
  const tapped = useRef(false);
  const read = (e: PointerEvent) => pick(under(e, far, size.farW, size.farH / map.weeks));
  const drag = {
    onPointerDown: (e: PointerEvent) => {
      finger.current = { x: e.clientX, y: e.clientY, far: 0 };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      read(e);
    },
    onPointerMove: (e: PointerEvent) => {
      const f = finger.current;
      if (!f) return;
      f.far = Math.max(f.far, Math.hypot(e.clientX - f.x, e.clientY - f.y));
      read(e);
    },
    onPointerUp: () => {
      tapped.current = !!finger.current && finger.current.far < 8;
      finger.current = null;
    },
    onPointerCancel: () => {
      finger.current = null;
      tapped.current = false;
    },
    onClick: () => {
      if (tapped.current && !wide) {
        onZoom("weeks");
        show();
      }
      tapped.current = false;
    },
  };

  /** A tap on the weeks: the day under it, without scrolling to it. */
  const onSheetClick = (e: { clientX: number; clientY: number }) => {
    followed.current = false;
    pick(under(e, sheet, size.nearW, size.row));
    show();
  };

  /** The day under a mouse, marked without drawing the map again. */
  const mark = useRef<HTMLSpanElement>(null);
  const hover = {
    onPointerMove: (e: PointerEvent) => {
      if (!mark.current || e.pointerType !== "mouse") return;
      const { col, row } = spot(map, under(e, sheet, size.nearW, size.row));
      mark.current.style.transform = `translate(${GUTTER + (col * size.nearW) / 7}px,${row * size.row}px)`;
      mark.current.hidden = false;
    },
    onPointerLeave: () => {
      if (mark.current) mark.current.hidden = true;
    },
  };

  return { pick, onKeys, drag, onSheetClick, mark, hover };
}

export type Reading = ReturnType<typeof useReading>;
