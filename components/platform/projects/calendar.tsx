"use client";

import { LayoutGroup, MotionConfig, motion } from "motion/react";
import { useRef, useState, type PointerEvent } from "react";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { addDays, daysBetween, shortDate } from "@/lib/platform/format";
import { barsOf, goLive, moveTask, weeksBetween, type Bar, type Task } from "@/lib/platform/project";
import { cn } from "@/lib/utils";
import { Face } from "./face";
import { Body, None } from "./panel";
import { Stored } from "./stored";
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
 * the ones they owe us.
 */
export function PersonCalendar() {
  const { side, me, live: stored, agreedIso, tasks, given, team, person, yours, todayIso, act } = useProject();
  const ids = [...new Set([...team, ...tasks.map((t) => t.who)])];
  // the client's own days come first for them
  const people = (side === "client" ? [me, ...ids.filter((i) => i !== me)] : ids).map(person);
  const [who, setWho] = useState(side === "client" ? "" : (people[0]?.id ?? ""));
  const [held, setHeld] = useState<Held | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  if (stored) return <Stored what="Its phases and days are on the Client page." tab="work" />;
  if (!agreedIso) return <Body><None>The days show here once the contract is signed.</None></Body>;

  const seen = held ? tasks.map((t) => (t.id === held.task.id ? moveTask(t, held.by) : t)) : tasks;
  const live = goLive(agreedIso, seen);
  const mine = seen.filter((t) => !who || t.who === who);
  const weeks = weeksBetween(addDays(todayIso, -7), addDays(seen.reduce((end, t) => (t.endIso > end ? t.endIso : end), live), 9));

  // work can end today and no sooner: a day that has passed would read as done
  const noSooner = (task: Task, by: number) => Math.max(by, daysBetween(task.endIso, todayIso));
  const move = (task: Task, wanted: number) => {
    const by = noSooner(task, wanted);
    if (!by) return;
    const next = tasks.map((t) => (t.id === task.id ? moveTask(t, by) : t));
    const [was, is] = [goLive(agreedIso, tasks), goLive(agreedIso, next)];
    act({ kind: "move", task: task.id, days: by }, `${task.title}, now ${shortDate(addDays(task.endIso, by))}.${was === is ? "" : ` Live moves to ${shortDate(is)}.`}`);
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
      if (keep) move(task, by);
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
    const done = t.endIso < todayIso || given.has(t.id);
    // each side moves its own days: we our work, they what they owe us
    const mayMove = !done && (side === "client" ? t.who === me : t.kind === "work");
    const whose = !who && <Face person={person(t.who)} size={16} />;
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
        aria-label={mayMove ? `${name}. Arrow keys move it a day` : name}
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
          done ? "cursor-default bg-raised text-faint" : !mayMove ? "cursor-default bg-[#2a2a2a] text-ink-1" : on ? "z-10 cursor-grabbing bg-ink text-noir" : side === "client" ? "cursor-grab bg-ink text-noir hover:bg-ink-1" : "cursor-grab bg-[#333] text-ink hover:bg-[#404040]",
        )}
        style={place}
      >
        {whose}
        <span className={cn("truncate", !b.starts && b.from === 0 && "opacity-60", "max-sm:sr-only")}>{t.title}</span>
      </motion.button>
    );
  };

  return (
    <Body>
      <div className="mb-4 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Whose days">
        {side === "client" && (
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
          Goes live <span className={cn("font-medium", live === agreedIso ? "text-ink-1" : "text-state-attention")}>{shortDate(live)}</span>
          {live !== agreedIso && `, was ${shortDate(agreedIso)}`}
        </span>
      </div>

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
      <ul className="mt-5 grid gap-2.5 text-[13px] sm:hidden">
        {mine.map((t) => (
          <li key={t.id} className="flex justify-between gap-4">
            <span className="text-ink-1">{t.title}</span>
            <span className="shrink-0 text-faint">{range(t)}</span>
          </li>
        ))}
      </ul>
    </Body>
  );
}
