"use client";

// The road to launch, as one picture: each phase where it falls, today, and the day it goes live. While a price waits for
// the client's answer it also shows where that day would move, which no other part of the page says. Both sides have it.
import Link from "next/link";
import { useProject } from "./project-provider";
import { Words } from "./words";
import { usePhaseWork } from "./work-list";
import { daysOf, liveWith } from "@/lib/platform/desk";
import { daysBetween, firstName, shortDate } from "@/lib/platform/format";
import { rangeLabel } from "@/lib/proposals/content";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { cn } from "@/lib/utils";
import { STALE_DAYS } from "@/lib/work/plan";

export function Road({ className }: { className?: string }) {
  const { side, them, update, person, write, writes, overview, liveIso, todayIso, changes, agreed, agreedIso, tasks, href, facts } = useProject();
  const client = side === "client";
  const live = liveIso!;
  const counts = usePhaseWork();
  const phases = overview.phases.filter((p) => p.startIso && p.endIso);
  const from = phases.map((p) => p.startIso).sort()[0] ?? todayIso;
  const waits = facts.stopped ? undefined : changes.find((c) => !c.answer && daysOf(c) > 0);
  const then = waits ? liveWith({ agreed, agreedIso, tasks }, waits) : null;
  const moved = waits && then && then !== live ? { iso: then, title: waits.title } : null;
  const end = [live, moved?.iso ?? live, ...phases.map((p) => p.endIso)].sort().at(-1)!;
  const span = Math.max(1, daysBetween(from, end));
  const at = (iso: string) => `${Math.min(100, Math.max(0, (daysBetween(from, iso) / span) * 100))}%`;
  const isLive = live <= todayIso;
  return (
    <section className={cn("rounded-2xl bg-overlay p-5 text-[13px] lg:p-6", className)} aria-label="The road to launch">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-[20px] font-semibold tracking-[-0.035em] text-ink">{isLive ? `Live since ${shortDate(live)}` : `${client ? "You go" : "Goes"} live on ${shortDate(live)}`}</h2>
        {moved && (
          <p className="flex items-center gap-2 text-ink-2">
            <span aria-hidden className="h-3.5 w-0 border-l-2 border-dashed border-state-attention" />
            {`${shortDate(moved.iso)} if ${client ? "you agree" : `${firstName(them.name)} agrees`} to ${moved.title}`}
          </p>
        )}
      </div>
      {/* what we last told them about it stands with it, and can be answered there */}
      {client && update && daysBetween(update.iso, todayIso) < STALE_DAYS && (
        <div className="mt-3 flex items-start gap-3 text-[14px] leading-5">
          <span className="pt-0.5">
            <StatusGlyph state={update.health} />
          </span>
          <div className="min-w-0 max-w-[64ch] flex-1">
            <Words text={update.body} className="text-ink-1" />
            <p className="mt-1 flex items-center gap-3 text-[13px] text-faint">
              {`${person(update.who).name}, ${shortDate(update.iso)}`}
              {writes && <button type="button" onClick={() => write({ title: `Answer ${person(update.who).name}`, about: update.phase, quote: update.body, placeholder: "What do you say?" })} className="font-medium text-ink-2 underline decoration-ink-4 underline-offset-4 transition-colors duration-150 hover:text-ink max-md:min-h-11">Reply</button>}
            </p>
          </div>
        </div>
      )}
      <Link href={`${href("calendar")}?view=list`} aria-label="Open the work, phase by phase" className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 md:grid-cols-[minmax(72px,auto)_minmax(0,1fr)_minmax(64px,auto)] rounded-lg">
        {phases.map((p, i) => {
          // counted from the work itself, and only when there is some
          const count = counts[overview.phases.indexOf(p)]?.count;
          const past = p.state === "done";
          const now = p.state === "active";
          return (
            <div key={p.name} className="col-span-2 grid grid-cols-subgrid md:col-span-3 items-center">
              <span className={cn("truncate", past ? "text-faint" : now ? "font-medium text-ink" : "text-ink-2")}>{p.name}</span>
              <span className="relative block h-9">
                {/* drawn in every row, so they read as one line down the picture */}
                {!isLive && todayIso >= from && <span aria-hidden className="absolute inset-y-0 w-px bg-ink-4" style={{ left: at(todayIso) }} />}
                <span aria-hidden className={cn("heat-day absolute inset-y-0 w-[3px] -translate-x-full", i === 0 && "rounded-t-full", i === phases.length - 1 && "rounded-b-full")} style={{ left: at(live) }} />
                {moved && <span aria-hidden className="absolute inset-y-0 w-0 -translate-x-full border-l-2 border-dashed border-state-attention" style={{ left: at(moved.iso) }} />}
                <span title={`${p.name}, ${rangeLabel(p.startIso, p.endIso)}`} className={cn("absolute top-1/2 h-2 min-w-2 -translate-y-1/2 overflow-hidden rounded-full", past ? "bg-ink-3" : now ? "bg-ink" : "bg-raised-hover")} style={{ left: at(p.startIso), width: `calc(${(daysBetween(p.startIso, p.endIso) / span) * 100}% - 5px)` }}>
                </span>
              </span>
              <span className={cn("text-right tabular-nums max-md:hidden", now ? "text-ink-1" : "text-faint")}>{past ? "Done" : now ? (count?.of ? `${count.done} of ${count.of} done` : "Now") : `From ${shortDate(p.startIso)}`}</span>
            </div>
          );
        })}
        {!isLive && todayIso >= from && (
          <span aria-hidden className="relative col-start-2 h-5 text-[12px] text-faint">
            <span className="absolute top-1 -translate-x-1/2" style={{ left: at(todayIso) }}>Today</span>
          </span>
        )}
      </Link>
    </section>
  );
}
