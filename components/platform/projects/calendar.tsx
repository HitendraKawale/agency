"use client";

import { LayoutGroup, MotionConfig, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useRef, useState, type PointerEvent } from "react";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { useIsPhone, useKey } from "@/components/platform/use-key";
import { SwitchTabs } from "@/components/platform/view-tabs";
import { daysWord } from "@/lib/platform/desk";
import { addDays, daysBetween, shortDate } from "@/lib/platform/format";
import { barsOf, daysLate, goLive, moveTask, weeksBetween, type Bar, type Task } from "@/lib/platform/project";
import { cn } from "@/lib/utils";
import { Face } from "./face";
import { Body, None } from "./panel";
import { TaskForm } from "./task-form";
import { useDone, WorkList } from "./work-list";
import { useProject } from "./project-provider";
import "./projects.css";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HEAD = 34;
const ROW = 28;
const range = (t: Task) => (t.startIso === t.endIso ? shortDate(t.startIso) : `${shortDate(t.startIso)} to ${shortDate(t.endIso)}`);

type Held = { task: Task; by: number };

/**
 * One person's days, week under week. Drag their work to another day, or move it with the arrow keys: the day the project
 * goes live follows as you drag, because it can't come before the work ends. The client sees everyone's days and moves only
 * the ones they owe us. On a stored project the day was agreed with them, so our work doesn't move it: work that runs past it
 * is marked late, and the client's own days stay where the contract put them. Press a bar to change it.
 */
export function PersonCalendar() {
  const { side, me, live: stored, agreed, agreedIso, tasks: all, late, given, team, person, yours, theirs, todayIso, act, overview, row, facts } = useProject();
  const mayPlan = useMay("projects") && side === "crew";
  const tasks = all.filter((t) => !t.undated);
  const ids = [...new Set([...team, ...tasks.map((t) => t.who)])];
  // the client's own days come first for them
  const people = (side === "client" ? [...ids.filter(theirs), ...ids.filter((i) => !theirs(i))] : ids).map(person);
  const [who, setWho] = useState("");
  const [form, setForm] = useState<{ task: Task; isNew: boolean } | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const isDone = useDone();
  // on a phone a bar has no room for its name, so the list is what opens there
  const phone = useIsPhone();
  const asked = useSearchParams().get("view");
  const [picked, setView] = useState<"days" | "list" | null>(asked === "list" || asked === "days" ? asked : null);
  const view = picked ?? (phone ? "list" : "days");
  useKey("v", () => setView(view === "list" ? "days" : "list"), [view]);
  const early = ["request", "proposal", "revision"].includes(row.step);
  if (!agreedIso && (early || !stored)) return <Body><None>The days show here once the contract is signed.</None></Body>;

  const seen = held ? tasks.map((t) => (t.id === held.task.id ? moveTask(t, held.by) : t)) : tasks;
  const liveWith = (ts: readonly Task[]) => (agreed || !agreedIso ? agreedIso : goLive(agreedIso, ts));
  const live = liveWith(seen);
  // what the contract says stands over what each of us does in it
  const phases = stored ? overview.phases.flatMap((p): Task[] => (p.startIso && p.endIso ? [{ id: `phase:${p.name}`, who: "", title: p.name, startIso: p.startIso, endIso: p.endIso, kind: "work" }] : [])) : [];
  const mine = [...(who ? [] : phases), ...seen.filter((t) => !who || t.who === who)];
  const weeks = weeksBetween(addDays(todayIso, -7), addDays([...seen, ...phases].reduce((end, t) => (t.endIso > end ? t.endIso : end), live ?? todayIso), 9));

  // work can end today and no sooner: a day that has passed would read as done
  const noSooner = (task: Task, by: number) => (by === 0 ? 0 : Math.max(by, daysBetween(task.endIso, todayIso)));
  const move = (task: Task, wanted: number) => {
    const by = noSooner(task, wanted);
    if (!by) return;
    const next = tasks.map((t) => (t.id === task.id ? moveTask(t, by) : t));
    const [was, is] = [liveWith(tasks), liveWith(next)];
    void act({ kind: "move", task: task.id, days: by }, `${task.title}, now ${shortDate(addDays(task.endIso, by))}.${was === is || !is ? "" : ` Live moves to ${shortDate(is)}.`}`);
  };
  // the window listens, not the bar: a bar dragged into another week is drawn there anew, and would lose the pointer
  const lift = (e: PointerEvent<HTMLButtonElement>, task: Task) => {
    const week = grid.current?.querySelector("[data-week]")?.getBoundingClientRect();
    if (e.button || !week) return;
    const [x, y, day, row] = [e.clientX, e.clientY, week.width / 7, week.height + 4];
    let by = 0;
    const end = new AbortController();
    const stop = (keep: boolean) => {
      end.abort();
      setHeld(null);
      if (!keep) return;
      if (by) move(task, by);
      // pressed and not dragged
      else if (mayPlan) setForm({ task, isNew: false });
    };
    const on = { signal: end.signal };
    window.addEventListener("pointermove", (m) => {
      by = noSooner(task, Math.round((m.clientX - x) / day) + 7 * Math.round((m.clientY - y) / row));
      setHeld((h) => (h?.by === by ? h : { task, by }));
    }, on);
    window.addEventListener("pointerup", () => stop(true), on);
    window.addEventListener("pointercancel", () => stop(false), on);
    window.addEventListener("keydown", (k) => k.key === "Escape" && stop(false), on);
    setHeld({ task, by });
  };

  const bar = (b: Bar, week: string) => {
    const t = b.task;
    const place = { left: `calc(${(b.from / 7) * 100}% + 3px)`, width: `calc(${((b.to - b.from + 1) / 7) * 100}% - 6px)`, top: HEAD + b.row * ROW };
    const name = `${t.title}, ${range(t)}`;
    const part = Math.max(0, Math.ceil(daysBetween(t.startIso, week) / 7));
    // the same bar in the next week carries on from this one, so each piece has its own number
    const id = `${t.id}-${part}`;
    const on = held?.task.id === t.id;
    const done = isDone(t);
    const behind = side === "crew" ? daysLate(t, todayIso) : 0;
    // each side moves its own days: we our work, they what they owe us
    const phase = t.id.startsWith("phase:") && t.who === "";
    const mayMove = !done && !phase && (side === "client" ? t.who === me && !stored : t.kind === "work" && mayPlan);
    const over = late.some((l) => l.id === t.id);
    const whose = !who && !phase && <Face person={person(t.who)} size={16} />;
    if (t.kind === "ask" && !mayMove)
      return (
        <span key={id} title={name} className="absolute flex h-6 items-center gap-1.5 px-1.5 text-[12px] font-medium text-ink-1" style={place}>
          {whose || <StatusGlyph state={given.has(t.id) ? "done" : "waiting"} />}
          <span className="truncate max-sm:sr-only">{t.title}</span>
        </span>
      );
    return (
      <motion.button
        key={id}
        layout="position"
        layoutId={id}
        type="button"
        title={name}
        tabIndex={mayMove ? undefined : -1}
        aria-label={mayMove ? `${name}. Arrow keys move it a day, Enter changes it` : name}
        onClick={(e) => e.detail === 0 && mayMove && mayPlan && setForm({ task: t, isNew: false })}
        onPointerDown={(e) => mayMove && lift(e, t)}
        data-task={b.starts ? t.id : undefined}
        onKeyDown={(e) => {
          const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
          if (!by || !mayMove) return;
          e.preventDefault();
          move(t, by);
          // it may be drawn anew in another week: the keyboard goes with it
          requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-task="${t.id}"]`)?.focus());
        }}
        className={cn(
          "absolute flex h-6 select-none items-center gap-1.5 overflow-hidden px-2 text-left text-[12px] font-medium",
          b.starts && "rounded-l-md",
          b.ends && "rounded-r-md",
          mayMove && "touch-none",
          phase ? "cursor-default bg-raised text-ink-2" : done ? "cursor-default bg-raised text-faint" : !mayMove ? "cursor-default bg-[#2a2a2a] text-ink-1" : on ? "z-10 cursor-grabbing bg-ink text-noir" : side === "client" ? "cursor-grab bg-ink text-noir hover:bg-ink-1" : "cursor-grab bg-[#333] text-ink hover:bg-[#404040]",
        )}
        style={place}
      >
        {whose}
        <span className={cn("truncate", !b.starts && b.from === 0 && "opacity-60", "max-sm:sr-only")}>{t.title}</span>
        {(behind > 0 || over) && b.ends && <span className={cn("ml-auto shrink-0", on ? "" : "text-state-attention")}>{behind > 0 ? `${daysWord(behind)} late` : "After launch"}</span>}
      </motion.button>
    );
  };

  return (
    <Body>
      <div className="mb-4 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Whose days">
        {people.length > 1 && (
          <button type="button" role="tab" aria-selected={!who} onClick={() => setWho("")} className={cn("h-8 rounded-md px-2.5 text-[13px] font-medium transition-colors duration-150 hover:duration-0", who ? "text-faint hover:text-ink-1" : "bg-raised text-ink")}>
            Everyone
          </button>
        )}
        {people.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={p.id === who} onClick={() => setWho(p.id)} className={cn("flex h-8 items-center gap-2 rounded-md pl-1.5 pr-2.5 text-[13px] font-medium transition-colors duration-150 hover:duration-0", p.id === who ? "bg-raised text-ink" : "text-faint hover:text-ink-1")}>
            <Face person={p} />
            {yours(p.id) ? "You" : p.name}
          </button>
        ))}
        <span className="ml-auto text-[13px] tabular-nums text-faint" aria-live="polite">
          {/* ours has the day at the top of every page, so here it is only said when dragging moves it */}
          {live ? (side === "client" || live !== agreedIso) && "Goes live " : !facts.stopped && "No launch day yet"}
          {live && (side === "client" || live !== agreedIso) && <span className={cn("font-medium", live === agreedIso ? "text-ink-1" : "text-state-attention")}>{shortDate(live)}</span>}
          {live && agreedIso && live !== agreedIso && `, was ${shortDate(agreedIso)}`}
        </span>
        <SwitchTabs label="Show" className="flex gap-1.5" active={view} onChange={setView} tabs={[{ id: "days", label: "Days" }, { id: "list", label: "List" }]} />
        {mayPlan && <Button onClick={() => setForm({ isNew: true, task: { id: `new-${crypto.randomUUID()}`, who: who && !theirs(who) ? who : (team[0] ?? ""), title: "", startIso: todayIso, endIso: todayIso, kind: "work" } })}>Add work</Button>}
      </div>

      {view === "list" && <WorkList who={who} onChange={(task) => setForm({ task, isNew: false })} />}
      {view === "days" && <>
      <div className="sticky top-0 z-20 grid grid-cols-7 gap-1 bg-surface py-1.5 text-[12px] text-faint">
        {days.map((d) => (
          <span key={d} className="pl-2">
            {d}
          </span>
        ))}
      </div>
      <MotionConfig reducedMotion="user" transition={{ type: "spring", visualDuration: 0.22, bounce: 0.12 }}>
        <LayoutGroup id={`days-${who}`}>
          <div ref={grid} className="grid gap-1">
            {weeks.map((week) => {
              const bars = barsOf(week, mine);
              const rows = Math.max(2, ...bars.map((b) => b.row + 1));
              return (
                <div key={week} data-week className="relative grid grid-cols-7 gap-1" style={{ height: HEAD + rows * ROW + 6 }}>
                  {days.map((d, i) => {
                    const iso = addDays(week, i);
                    const today = iso === todayIso;
                    const first = iso.endsWith("-01") || (week === weeks[0] && i === 0);
                    return (
                      <div key={d} data-day className={cn("rounded-md", iso < todayIso ? "bg-overlay/50" : i > 4 ? "bg-overlay/70" : "bg-overlay")}>
                        <span className={cn("m-1.5 inline-flex h-5 items-center rounded px-1 text-[12px] font-medium tabular-nums", today ? "bg-ink text-noir" : iso < todayIso ? "text-ink-3" : "text-ink-2")}>
                          {Number(iso.slice(8))}
                          {first && <span className="whitespace-pre max-sm:hidden"> {shortDate(iso).split(" ")[1]}</span>}
                        </span>
                        {iso === live && (
                          <motion.span layoutId="live" className="heat-day absolute flex h-6 items-center rounded-md px-2 text-[12px] font-semibold text-noir max-sm:px-1" style={{ top: HEAD, marginLeft: 3 }}>
                            Live
                          </motion.span>
                        )}
                      </div>
                    );
                  })}
                  {bars.map((b) => bar(b, week))}
                </div>
              );
            })}
          </div>
        </LayoutGroup>
      </MotionConfig>
      </>}
      {form && <TaskForm key={form.task.id} task={form.task} isNew={form.isNew} onClose={() => setForm(null)} />}
    </Body>
  );
}
