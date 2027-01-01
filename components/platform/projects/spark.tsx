/** A small line over time. It fills its width; the last point is where the eye lands, so it gets the dot. */
export function Spark({ values, tone = "var(--color-ink-1)", label }: { values: readonly number[]; tone?: string; label: string }) {
  const max = Math.max(1, ...values);
  const at = (v: number, i: number) => [(i / Math.max(1, values.length - 1)) * 100, 30 - (v / max) * 28] as const;
  const last = at(values.at(-1) ?? 0, values.length - 1);
  return (
    <span className="relative block h-8 min-w-0 flex-1" role="img" aria-label={label}>
      <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="size-full overflow-visible" aria-hidden>
        <path d={`M${values.map((v, i) => at(v, i).map((n) => n.toFixed(2)).join(" ")).join("L")}`} fill="none" stroke={tone} strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: "100%", top: `${(last[1] / 32) * 100}%`, background: tone }} />
    </span>
  );
}
