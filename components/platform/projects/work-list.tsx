"use client";

// The work as a list, by phase: what is done, what is late and what is left, which the days can't show. For us a press on the
// mark finishes a piece of work, and on its name changes it. The client sees the same list with what they owe us first, and
// nothing that says one of us is late: whether the launch is safe is for an update to say, in words.
import Link from "next/link";
import { useState } from "react";
import { useMay } from "@/components/platform/access";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { daysWord } from "@/lib/platform/desk";
import { firstName, shortDate } from "@/lib/platform/format";
import { daysLate, phaseAt, type Task } from "@/lib/platform/project";
import { rangeLabel } from "@/lib/proposals/content";
import { cn } from "@/lib/utils";
import { Face } from "./face";
import { None } from "./panel";
import { useProject } from "./project-provider";

/** Whether a piece of work is behind us, whoever it is for. */
export const useDone = () => {
  const { given } = useProject();
  return (t: Task) => t.doneIso !== undefined || given.has(t.id);
};

/** How much of our own work is done. What the client owes us isn't in it, so the same count is true wherever it is said. */
const countOf = (work: readonly Task[], done: (t: Task) => boolean) => {
  const ours = work.filter((t) => t.kind === "work");
  return { done: ours.filter(done).length, of: ours.length };
};

/** What is in each phase and how much of our work there is done, in the order of `overview.phases`. */
export function usePhaseWork() {
  const { overview, tasks } = useProject();
  const done = useDone();
  const all = overview.phases.map((): Task[] => []);
  for (const t of tasks) if (!t.undated) all[phaseAt(t, overview.phases)]?.push(t);
  return all.map((work) => ({ work, count: countOf(work, done) }));
}

export function WorkList({ who, onChange }: { /** only theirs, or everyone's when empty */ who: string; onChange: (t: Task) => void }) {
  const { side, overview, tasks, theirs, todayIso } = useProject();
  const isDone = useDone();
  const mine = (ts: readonly Task[]) => ts.filter((t) => !who || t.who === who);
  const byPhase = usePhaseWork();
  const client = side === "client";
  // what they still owe us comes first on their own page, and once
  const owed = client ? mine(tasks).filter((t) => theirs(t.who) && !isDone(t)).sort(byDay) : [];
  const loose = mine(tasks).filter((t) => t.undated && !owed.includes(t));
  const groups = [
    ...(owed.length ? [{ name: "From you", days: null, work: owed, now: true }] : []),
    ...(overview.phases.length
      ? overview.phases.map((p, i) => ({ name: p.name, days: p.startIso && p.endIso ? rangeLabel(p.startIso, p.endIso) : null, work: mine(byPhase[i]!.work).filter((t) => !owed.includes(t)), now: p.state !== "done" }))
      : [{ name: "Work", days: null, work: mine(tasks).filter((t) => !t.undated && !owed.includes(t)), now: true }]),
    ...(loose.length ? [{ name: "No day set", days: null, work: loose, now: true }] : []),
  ].filter((g) => g.work.length > 0);
  if (!groups.length) return <None>{client ? "Nothing planned yet." : "Nothing planned yet. Add work and it shows here."}</None>;
  return (
    <div className="grid max-w-[820px] gap-7">
      {groups.map((g) => <Group key={g.name} {...g} todayIso={todayIso} isDone={isDone} onChange={onChange} />)}
    </div>
  );
}

const byDay = (a: Task, b: Task) => a.endIso.localeCompare(b.endIso);

function Group({ name, days, work, now, todayIso, isDone, onChange }: { name: string; days: string | null; work: Task[]; now: boolean; todayIso: string; isDone: (t: Task) => boolean; onChange: (t: Task) => void }) {
  const done = work.filter(isDone).sort(byDay);
  const left = work.filter((t) => !isDone(t)).sort(byDay);
  const count = countOf(work, isDone);
  // a phase that is over folds away, unless something in it isn't
  const [all, setAll] = useState(false);
  return (
    <section aria-label={name}>
      <h2 className="flex min-h-9 flex-wrap items-baseline gap-x-3 px-2 text-[15px] font-semibold tracking-[-0.02em] text-ink">
        {name}
        {days && <span className="text-[13px] font-normal tracking-normal text-faint">{days}</span>}
        {count.of > 0 && <span className="ml-auto text-[13px] font-normal tabular-nums tracking-normal text-faint">{`${count.done} of ${count.of} done`}</span>}
      </h2>
      <ul>
        {left.map((t) => <Row key={t.id} task={t} done={false} todayIso={todayIso} onChange={onChange} />)}
        {all && done.map((t) => <Row key={t.id} task={t} done todayIso={todayIso} onChange={onChange} />)}
      </ul>
      {done.length > 0 && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={cn("flex min-h-9 items-center rounded-lg px-2 pl-10 text-[13px] text-faint transition-colors duration-150 hover:text-ink max-md:min-h-11", !now && !left.length && "pl-2")}>
          {all ? "Hide what is done" : "Show what is done"}
        </button>
      )}
    </section>
  );
}

function Row({ task: t, done, todayIso, onChange }: { task: Task; done: boolean; todayIso: string; onChange: (t: Task) => void }) {
  const { side, act, person, yours, href, theirs, facts } = useProject();
  const may = useMay("projects") && side === "crew" && t.kind === "work";
  const late = side === "crew" ? daysLate(t, todayIso) : 0;
  const asked = t.kind === "ask";
  const overdue = asked && !done && !t.undated && t.endIso < todayIso;
  const begun = t.startIso <= todayIso;
  const glyph = <StatusGlyph state={done ? "done" : late || overdue ? "overdue" : asked ? "waiting" : begun ? "active" : "draft"} />;
  const when = t.undated ? null : done ? (t.doneIso ? `Done ${shortDate(t.doneIso)}` : "Done") : late ? `${daysWord(late)} late` : t.endIso === todayIso ? "Today" : shortDate(t.endIso);
  const name = <span className={cn("min-w-0 flex-1 text-[13px] leading-[18px] max-md:text-[15px] max-md:leading-5", done ? "text-faint" : "font-medium text-ink-1")}>{t.title}</span>;
  return (
    <li className="flex min-h-9 items-center gap-1 rounded-lg transition-colors duration-150 hover:bg-raised hover:duration-0 max-md:min-h-[52px]">
      {may ? (
        <button type="button" aria-pressed={done} aria-label={done ? `${t.title} isn't done after all` : `${t.title} is done`} title={done ? "Not done after all" : "Mark it done"} onClick={() => void act({ kind: "done", task: t.id, on: !done }, done ? `${t.title}, not done` : `${t.title}, done`)} className="grid size-9 shrink-0 place-items-center rounded-lg transition-colors duration-150 hover:bg-raised-hover max-md:size-11">
          {glyph}
        </button>
      ) : (
        <span className="grid size-9 shrink-0 place-items-center">{glyph}</span>
      )}
      {may ? <button type="button" onClick={() => onChange(t)} className="flex min-h-9 min-w-0 flex-1 items-center text-left max-md:min-h-[52px]">{name}</button> : name}
      {side === "client" && yours(t.who) && !done && !facts.stopped ? (
        // it is answered on Home, where the rest of what needs them is
        <Link href={href("overview")} className="shrink-0 rounded-md px-2 py-1.5 text-[13px] font-medium text-ink underline decoration-ink-4 underline-offset-4 hover:decoration-ink">{t.give === "word" ? "Say yes" : "Send it"}</Link>
      ) : (
        <span className="flex shrink-0 items-center gap-2 text-[13px] text-faint max-md:hidden">
          {theirs(t.who) && !yours(t.who) && firstName(person(t.who).name)}
          <Face person={person(t.who)} title={yours(t.who) ? "You" : person(t.who).name} />
        </span>
      )}
      <span className={cn("w-24 shrink-0 pr-2 text-right text-[13px] tabular-nums", late || overdue ? "text-state-attention" : "text-faint")}>{when}</span>
    </li>
  );
}
