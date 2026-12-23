/** An atlas's scale bar: lengths of `unit` by turns, white as far as `value`; past the target it turns to amber stripes. */
export function ScaleBar({ value, target, unit, label, over = value > target }: {
  value: number;
  target: number;
  unit: number;
  label: string;
  /** False where more is no warning (protein): the bar is then full at the target. */
  over?: boolean;
}) {
  const max = over ? Math.max(value, target) : target;
  const x = (v: number) => (v / max) * 1000;
  const lengths = Array.from({ length: Math.ceil(max / unit - 1e-9) }, (_, i) => [i * unit, Math.min((i + 1) * unit, max)] as const);
  return (
    <span role="img" aria-label={label} className="relative block h-[9px]">
      <svg data-road viewBox="0 0 1000 9" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible">
        {lengths.map(([a, b], i) => (
          <g key={a}>
            <rect x={x(a)} width={x(b) - x(a)} height="9" fill="none" className="stroke-dim" vectorEffect="non-scaling-stroke" />
            <rect x={x(a)} y={i % 2 ? 4.5 : 0} width={Math.max(0, x(Math.min(b, value, target)) - x(a))} height="4.5" className="fill-accent" />
          </g>
        ))}
      </svg>
      {over && (
        <>
          <span className="bar-over absolute -inset-y-[3px] right-0 bg-bg" style={{ left: `${(target / max) * 100}%` }} />
          <span className="absolute -inset-y-1.5 border-l-2 border-accent" style={{ left: `${(target / max) * 100}%` }} />
        </>
      )}
    </span>
  );
}
