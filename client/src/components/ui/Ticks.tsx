/** An amount as thin lines, one for every `each`, with a tall one every `tall`; the words beside it say the figure. */
export function Ticks({ value, each, tall = 4, height = 11, max = 120 }: {
  value: number;
  each: number;
  tall?: number;
  height?: number;
  /** The most lines to draw. */
  max?: number;
}) {
  const n = Math.min(max, Math.round(value / each));
  if (n < 1) return null;
  const lines = Array.from({ length: n }, (_, i) => `M${0.5 + i * 2.7} ${i % tall ? height * 0.28 : 0}V${height}`).join("");
  return (
    <svg data-ticks={n} width={n * 2.7 + 1} height={height} viewBox={`0 0 ${n * 2.7 + 1} ${height}`} preserveAspectRatio="xMinYMid slice" aria-hidden="true" className="block max-w-full">
      <path d={lines} fill="none" stroke="currentColor" />
    </svg>
  );
}
