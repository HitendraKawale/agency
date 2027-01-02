"use client";

// My own work in the Inbox: what has started and isn't finished, on every project, so a morning starts in one place. A press
// on the mark finishes it; its name opens the project's list. The samples keep what is pressed with the project's own acts
// (lib/platform/desk-store.ts), so the project's pages agree.
import Link from "next/link";
import { useState } from "react";
import { pressAction } from "@/app/(platform)/admin/projects/[id]/press";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { daysWord } from "@/lib/platform/desk";
import { useDeeds } from "@/lib/platform/desk-store";
import { daysBetween, istDate, shortDate } from "@/lib/platform/format";
import type { MyWork } from "@/lib/platform/inbox";
import { cn } from "@/lib/utils";

/** The one sample project that has work planned. */
const SAMPLE = "lumen-clinics";

export function useMyWork(served: readonly MyWork[], live: boolean, on: boolean) {
  // finished here, and still in what was last read
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const sample = useDeeds(SAMPLE, !live);
  const isDone = (w: MyWork) => (live ? gone.has(w.id) : doneAs(sample.deeds, w.id));
  const mark = (w: MyWork, done: boolean) => setGone((g) => (done ? new Set([...g, w.id]) : new Set([...g].filter((id) => id !== w.id))));
  const save = async (w: MyWork, done: boolean) => {
    mark(w, done);
    const r = await pressAction({ projectId: w.projectId, act: { kind: "done", task: w.id, on: done }, seen: { rev: 0, lastReply: null } }).catch(() => ({ ok: false as const, message: "Didn't save. Try again." }));
    if (r.ok) return true;
    mark(w, !done);
    toast(r.message);
    return false;
  };
  const finish = async (w: MyWork) => {
    if (live) return void ((await save(w, true)) && toast(`${w.title}, done`, { undo: () => void save(w, false) }));
    const now = new Date();
    const id = crypto.randomUUID();
    sample.add({ id, by: "crew", who: "aryan", iso: istDate(now), time: "", kind: "done", task: w.id, on: true });
    toast(`${w.title}, done`, { undo: () => sample.take(id) });
  };
  return { work: on ? served.filter((w) => !isDone(w)) : [], finish: (w: MyWork) => void finish(w) };
}

const doneAs = (deeds: ReturnType<typeof useDeeds>["deeds"], task: string) => {
  const last = deeds.findLast((d) => d.kind === "done" && d.task === task);
  return last?.kind === "done" && last.on;
};

export function WorkGroup({ work, focusedId, may, todayIso, onFinish }: { work: readonly MyWork[]; focusedId: string | undefined; /** finishing it takes the ability */ may: boolean; todayIso: string; onFinish: (w: MyWork) => void }) {
  return (
    <div data-group-key="work" role="group" aria-label="Your work">
      <div className="gh" data-pf="GroupHeader">
        <span className="ghg">
          <StatusGlyph state="active" />
        </span>
        <span className="ghl">Your work</span>
        <span className="ghc">{work.length}</span>
        <span className="ghs" />
      </div>
      {work.map((w) => {
        const late = daysBetween(w.endIso, todayIso);
        const glyph = <StatusGlyph state={late > 0 ? "overdue" : "active"} />;
        return (
          <div key={w.id} className="lr" data-pf="ListRow" data-row-id={w.id} data-state="rest" data-focused={w.id === focusedId ? "true" : "false"} role="option" aria-selected={w.id === focusedId}>
            <span className="lrs" />
            <span className="lrl">
              {may ? (
                <button type="button" onClick={() => onFinish(w)} aria-label={`${w.title} is done`} title="Mark it done" className="relative grid size-7 place-items-center rounded-md transition-colors duration-150 after:absolute after:-inset-2 hover:bg-raised-hover md:after:hidden">
                  {glyph}
                </button>
              ) : (
                glyph
              )}
            </span>
            <Link href={`/admin/projects/${w.projectId}/calendar?view=list`} className="contents">
              <span className="lrt">{w.title}</span>
              <span className="lrsub">{w.project}</span>
              <span className="lrsp" />
              <span className="lrr" />
              <span className={cn("lrm", late > 0 && "text-state-attention!")}>{late > 0 ? `${daysWord(late)} late` : late === 0 ? "Today" : `Until ${shortDate(w.endIso)}`}</span>
            </Link>
          </div>
        );
      })}
    </div>
  );
}
