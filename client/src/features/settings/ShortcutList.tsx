import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { latestActiveTarget } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { useSplit } from "@/hooks/useSplit";
import { useTargets } from "@/hooks/useTargets";
import { goalsQueryOptions } from "@/hooks/useGoals";
import { useHabits } from "@/hooks/useHabits";
import { useTimeOff } from "@/hooks/useTimeOff";
import { useWide } from "@/hooks/useWide";
import { Dots } from "@/components/ui/Dots";
import { Sheet } from "@/components/ui/Sheet";
import { TimeOffForm } from "@/features/year/TimeOffForm";
import { goalsText, habitsText, splitText, targetText, timeOffText } from "./shortcutText";

const ROW = "group flex min-h-[54px] w-full items-baseline py-[15px] large-text:flex-wrap text-left lg:min-h-[60px] lg:py-[18px]";

function Words({ name, value }: { name: string; value: string }) {
  return (
    <>
      <span className="place max-w-[45%] shrink-0 large-text:max-w-full text-base group-hover:underline xl:text-[1.1875rem]">{name}</span>{" "}
      {/* On the narrowest phones a value takes two lines, and a stub of dots would hang between. */}
      <Dots className="max-[22.5rem]:hidden" />
      {value && <span className="tnum ml-auto min-w-0 text-right max-[22.5rem]:pl-3 text-[0.9375rem] font-stretch-[88%] xl:text-[1.0625rem]">{value}</span>}
    </>
  );
}

/** Settings living on other pages, blank until their source answers: useSplit answers DEFAULT_SPLIT while loading. */
export function ShortcutList({ today }: { today: string }) {
  const { user } = useAuth();
  const split = useSplit();
  const targets = useTargets();
  const goals = useQuery({ ...goalsQueryOptions(user?.id) });
  const habits = useHabits();
  const off = useTimeOff();
  const wide = useWide();
  const [booking, setBooking] = useState(false);

  const close = useCallback(() => setBooking(false), []);

  const rows = [
    { name: "Gym split", to: "/gym?open=split", value: split.isPending || split.failed ? "" : splitText(split.split) },
    {
      name: "Food targets",
      to: "/nutrition?open=targets",
      value: targets.hasData ? targetText(latestActiveTarget(targets.targets, today)) : "",
    },
    { name: "Goals", to: "/insights?open=goals", value: goals.data ? goalsText(goals.data) : "" },
    { name: "Habits", to: "/habits", value: habits.hasData ? habitsText(habits.habits.length) : "" },
  ];

  return (
    <div>
      <h2 className="sr-only">Set on other pages</h2>
      <ul>
        {rows.map((r) => (
          <li key={r.name}>
            <Link to={r.to} className={ROW}>
              <Words name={r.name} value={r.value} />
            </Link>
          </li>
        ))}
        {/* The map books it too, on the day being read. */}
        <li>
          <button type="button" onClick={() => setBooking(true)} aria-haspopup="dialog" className={ROW}>
            <Words name="Time off" value={off.hasData ? timeOffText(off.timeOff, today) : ""} />
          </button>
        </li>
      </ul>
      <Sheet open={booking} onClose={close} title="Time off">
        <TimeOffForm date={today} off={null} wide={wide} onClose={close} />
      </Sheet>
    </div>
  );
}
