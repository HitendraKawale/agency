"use client";

import { motion, useReducedMotion } from "motion/react";
import { memo, type ReactNode } from "react";
import { useMay } from "@/components/platform/access";
import { Avatar, Chip, ProjectIcon } from "@/components/platform/primitives";
import { MorphGlyph } from "@/components/platform/status-glyph";
import { agoLabel, dueLabel, formatRupees } from "@/lib/platform/format";
import { board } from "@/lib/platform/motion";
import { isDone, rowGlyph, rowLine, type Crew, type Display, type PipelineRow } from "@/lib/platform/pipeline";
import { cn } from "@/lib/utils";

type Props = {
  row: PipelineRow;
  owner: Crew | undefined;
  properties: Display["properties"];
  /** the columns aren't steps, so each card shows its own */
  showStep: boolean;
  focused?: boolean;
  selected?: boolean;
  todayIso: string;
  /** takes the date's place: where the card would go while it is held, or the tick when its work starts */
  corner?: ReactNode;
  className?: string;
};

/** One project on the board: the list's row stacked, with the same properties on or off. */
export const PipelineCard = memo(function PipelineCard({ row, owner, properties: p, showStep, focused, selected, todayIso, corner, className }: Props) {
  const priced = useMay("money");
  const sourceChip = p.source && row.step === "request";
  const referrerChip = p.referrer && row.source.referrer && !sourceChip;
  const value = p.value && priced && row.valuePaise !== null ? formatRupees(row.valuePaise) : null;
  const when = p.deadline ? dueLabel(row.dueIso, todayIso) : p.activity ? agoLabel(row.activityIso, todayIso) : null;
  const foot = sourceChip || referrerChip || row.flag || value || (p.owner && owner);
  return (
    <div
      data-card=""
      className={cn(
        "relative isolate flex flex-col rounded-[10px] bg-raised px-3.5 pt-3 pb-3.5 text-base tracking-tight text-ink-1",
        // the live pulse (use-board-motion.ts)
        "after:pointer-events-none after:absolute after:inset-0 after:-z-1 after:rounded-[10px] after:bg-raised-hover after:opacity-0",
        focused && "bg-[#252525] before:absolute before:top-[13px] before:left-0 before:h-3.5 before:w-[3px] before:rounded-r-[2px] before:bg-ink",
        selected && "bg-raised-hover",
        className,
      )}
    >
      <div className="flex h-5 min-w-0 items-center gap-2">
        {(showStep || row.health || isDone(row)) && <MorphGlyph state={rowGlyph(row)} />}
        {p.favicon && <ProjectIcon src={row.favicon} />}
        <span className="min-w-0 flex-1 truncate font-medium text-ink">{row.name}</span>
        <span className="flex h-5 flex-none items-center text-xs text-ink-3 tabular-nums">{corner ?? when}</span>
      </div>
      <p className="mt-1.5 line-clamp-2 text-sm leading-[1.45] text-ink-3">{rowLine(row)}</p>
      {foot && (
        <div className="mt-3 flex h-[22px] min-w-0 items-center gap-2 [&_.chip]:min-w-0 [&_.cl:last-child]:truncate [&_.cl:not(:last-child)]:flex-none [&_.cv]:truncate" data-foot="">
          {sourceChip && <Chip label={row.source.label} value={row.source.referrer} />}
          {referrerChip && <Chip label="Referred by" value={row.source.referrer} />}
          {row.flag && <Chip tone={row.flag.tone} label={row.flag.label} />}
          <span className="flex-1" />
          {value && <span className="flex-none font-mono text-sm text-ink-2 tabular-nums">{value}</span>}
          {p.owner && owner && <Avatar initials={owner.initials} title={owner.name} />}
        </div>
      )}
    </div>
  );
});

/** Drawn once in the date's place when the server has started the work. */
export function StartedTick() {
  const still = useReducedMotion();
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-3.5 text-state-good">
      <motion.path d="M3.6 8.4 6.5 11.3 12.4 5.1" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: still ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: board.tick / 1000, ease: board.tickEase }} />
    </svg>
  );
}
