import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { latestActiveTarget } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { useSplit } from "@/hooks/useSplit";
import { useTargets } from "@/hooks/useTargets";
import { goalsQueryOptions } from "@/hooks/useGoals";
import { useHabits } from "@/hooks/useHabits";
import { Dots } from "@/components/ui/Dots";
import { goalsText, habitsText, splitText, targetText } from "./shortcutText";

/** Settings living on other pages, blank until their source answers: useSplit answers DEFAULT_SPLIT while loading. */
export function ShortcutList({ today }: { today: string }) {
  const { user } = useAuth();
  const split = useSplit();
  const targets = useTargets();
  const goals = useQuery({ ...goalsQueryOptions(user?.id) });
  const habits = useHabits();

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
            <Link to={r.to} className="group flex min-h-[54px] items-baseline py-[15px] lg:min-h-[60px] lg:py-[18px]">
              <span className="place max-w-[45%] shrink-0 text-base group-hover:underline xl:text-[1.1875rem]">{r.name}</span>{" "}
              <Dots />
              {r.value && <span className="tnum min-w-0 text-right text-[0.9375rem] font-stretch-[88%] xl:text-[1.0625rem]">{r.value}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
