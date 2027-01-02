import { type Urgency } from "@/lib/platform/pipeline";
import { cn } from "@/lib/utils";

/** Linear's bars: three for High, one for Low, a filled square for Urgent. Normal says nothing until its row is pointed at. */
export function Level({ of, quiet = false }: { of: Urgency; quiet?: boolean }) {
  if (of === "urgent")
    return (
      <svg viewBox="0 0 16 16" className="size-4" aria-hidden><rect x="1" y="1" width="14" height="14" rx="3.5" className="fill-state-bad" /><path d="M8 4.2v4.6M8 11.4v.2" className="stroke-white" strokeWidth="1.8" strokeLinecap="round" /></svg>
    );
  if (of === "normal")
    return (
      <svg viewBox="0 0 16 16" className={cn("size-4 stroke-ink-4 transition-opacity duration-150", quiet && "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100")} aria-hidden><path d="M2.5 8h2M7 8h2M11.5 8h2" strokeWidth="1.6" strokeLinecap="round" /></svg>
    );
  const on = of === "high" ? 3 : 1;
  return (
    <svg viewBox="0 0 16 16" className="size-4 fill-ink-2" aria-hidden>
      {[0, 1, 2].map((i) => <rect key={i} x={1.5 + i * 5} y={9 - i * 3.5} width="3" height={5.5 + i * 3.5} rx="1" opacity={i < on ? 1 : 0.35} />)}
    </svg>
  );
}
