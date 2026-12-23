import type { CoachingResult } from "@dashboard/shared";

// The domain returns green/amber; the palette speaks good/caution, and no advice is red.
const TONE = {
  green: "border-l-good",
  amber: "border-l-caution",
} as const;

/** The domain's tags are capitals ("ADD WEIGHT"); labels are sentence case now. */
function sentence(tag: string): string {
  return tag.charAt(0) + tag.slice(1).toLowerCase();
}

export function CoachingCard({
  data,
  isLoading,
}: {
  data: CoachingResult | null | undefined;
  isLoading: boolean;
}) {
  // Holds the line's height, so the sets below don't jump when it arrives.
  if (isLoading) return <div className="h-11" />;
  // Null for an exercise with no history: render nothing rather than invent encouragement.
  if (!data) return null;

  return (
    <div className={`border-l-2 py-px pl-3 leading-snug ${TONE[data.color]}`}>
      <p className="font-bold">{sentence(data.tag)}</p>
      {/* The advice is written with a dash; in the app's own voice that is a comma. */}
      <p>{data.headline.replaceAll(" — ", ", ")}</p>
    </div>
  );
}
