import { daysBetweenISO, type BodyWeightEntry } from "@dashboard/shared";
import type { YearMap } from "../yearMap";
import { averages, groundFrom, weekOf } from "./ground";

/** Everything named on the land: each month's record, and what the days off were for. */
function marksOf(map: YearMap) {
  const at = (day: number) => ({ weekday: day % 7, week: Math.floor(day / 7) });
  return [
    ...map.peaks.map((p) => ({ key: `r${p.i}`, ...at(p.i), tall: 1.35, figure: `${p.weightKg} kg`, name: p.exercise_name })),
    // A long spell is named in the middle of its water, a day or two on the day itself.
    ...map.off.map((o) => ({ key: `o${o.from}`, ...(o.to - o.from < 6 ? at(Math.floor((o.from + o.to) / 2)) : { weekday: 3, week: weekOf((o.from + o.to) / 2) }), tall: 0.1, figure: null, name: o.reason ?? "Time off" })),
  ];
}

/** What one flight is flown over: the land, its kilos and names, and the week it begins at. */
export function overflight(latest: YearMap, weights: readonly BodyWeightEntry[], day: string) {
  const g = groundFrom(latest);
  const kg = averages(latest, weights);
  const [first, end, on] = [weekOf(g.first), weekOf(g.last), weekOf(daysBetweenISO(latest.start, day))];
  return {
    map: latest,
    ground: g,
    kilos: kg,
    // Three figures before the point need more room than two.
    hundreds: kg.some((v) => v !== null && v >= 99.95),
    marks: marksOf(latest),
    // From the day the map was on, unless that is so near today that there is nowhere to fly.
    start: end - on < 4 ? first : Math.max(first, on),
  };
}

export type Overflight = ReturnType<typeof overflight>;
