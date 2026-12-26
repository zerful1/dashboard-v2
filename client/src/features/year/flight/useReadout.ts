import { useRef, useState } from "react";
import { shiftISO } from "@dashboard/shared";
import { dayMonthLong } from "@/lib/dates";
import { kg1 } from "@/lib/number";
import { clamp } from "./ground";
import type { Overflight } from "./overflight";
import type { Frame, Words } from "./scene";
import type { Helm } from "./useHelm";

/** The least room over the figure, in px. */
const SKY = 14;

/** The figure and the date that follow the camera, written straight to their elements with each frame. */
export function useReadout({ map, ground, kilos, hundreds }: Overflight, { at, scroller, follow }: Helm) {
  const figure = useRef<HTMLParagraphElement>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const date = useRef<HTMLHeadingElement>(null);
  const [there, setThere] = useState(false);
  /** Where the bar begins, on a screen of this size and with this date: on a narrow one a long date takes two lines. Reading it in every frame would lay the page out again. */
  const floor = useRef({ w: 0, h: 0, y: 0 });

  const onFrame = ({ week, day: over, gliding, still, above, sky, point, w, h }: Frame): Words => {
    const [p, el] = [figure.current, scroller.current];
    const number = p?.firstElementChild as HTMLElement | undefined;
    if (!p || !number || !el || !date.current || !said.current || !bar.current) return { foot: 0, point: 0, floor: 0 };
    at.current.week = week;
    if (gliding) {
      at.current.aim = week;
      follow(week);
    }
    const kg = kilos[over] ?? null;
    if (over !== at.current.day) {
      at.current.day = over;
      date.current.textContent = over === ground.last ? "Today" : dayMonthLong(shiftISO(map.start, over), map.today);
      // It fades out where nothing was weighed, so it goes on saying what it said.
      if (kg !== null) number.textContent = kg1(kg);
      setThere(over === ground.last);
      floor.current.w = 0;
    }
    if (kg !== null) at.current.weighed = week;
    // It stays while a few days without one go by, or it would flicker all year for someone who steps on the scale once a week.
    const told = kg !== null || (!still && Math.abs(week - at.current.weighed) < 0.7);
    if (told !== at.current.told) {
      at.current.told = told;
      number.style.opacity = String(Number(told));
      said.current.textContent = told ? "Weight, 7-day average" : "No weigh-in in 7 days";
    }
    if (floor.current.w !== w || floor.current.h !== h) floor.current = { w, h, y: (bar.current.offsetTop || h) - 8 };
    // Read out once it is still, not for every day it goes by.
    if (still) {
      el.setAttribute("aria-valuenow", String(over));
      el.setAttribute("aria-valuetext", `${date.current.textContent}, ${kg === null ? "no weigh-in in 7 days" : `${kg1(kg)} kg`}`);
    }
    // It stands on the skyline with its feet behind the hills, but never its decimal point: that is clear of them by a hair.
    const full = Math.min(w * (hundreds ? 0.47 : 0.62), h * 0.46);
    const size = full * clamp((point - SKY) / full / 0.77, 0.4, 1);
    const top = Math.max(SKY, Math.min(sky - size * 0.64, point - size * 0.77));
    p.style.fontSize = `${full.toFixed(1)}px`;
    p.style.transform = `translateY(${top.toFixed(1)}px) scale(${(size / full).toFixed(3)})`;
    p.style.opacity = String(clamp(1 - above * 4, 0, 1));
    // Each figure is 0.44 of its height wide, and the point comes before the last of them.
    return { foot: told && above < 0.25 ? top + size * 0.76 : 0, point: size * 0.22 * (number.textContent.length - 3), floor: floor.current.y };
  };

  return { figure, said, bar, date, there, onFrame };
}

export type Readout = ReturnType<typeof useReadout>;
