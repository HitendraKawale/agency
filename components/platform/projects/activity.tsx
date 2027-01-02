"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/platform/button";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { useIsPhone, useKey } from "@/components/platform/use-key";
import { useViewer } from "@/components/platform/viewer";
import { SwitchTabs } from "@/components/platform/view-tabs";
import { ABOUT_CONTRACT, CONTRACT, daysWord } from "@/lib/platform/desk";
import { agoLabel, daysBetween, firstName, shortDate } from "@/lib/platform/format";
import { chapters, isMoment, quiet, stretches, type Branch, type Chapter, type Commit } from "@/lib/platform/project";
import { rangeLabel } from "@/lib/proposals/content";
import { cn } from "@/lib/utils";
import { DayRail } from "./day-rail";
import { Face } from "./face";
import { laneAt, Lines, tone, useNodes } from "./graph";
import { Glyph, glyphs } from "./glyph";
import { Body, None } from "./panel";
import { Pieces } from "./pieces";
import { usePapers } from "./papers";
import { StrandHead, strandHref, useStanding } from "./strand";
import { useProject } from "./project-provider";
import { Reactions } from "./reactions";
import { Words } from "./words";
import { Write } from "./write";

/** Where a line of the history is, in the whole of it. */
export const lineHref = (activity: string, c: Pick<Commit, "id">) => `${activity}?at=${encodeURIComponent(c.id)}`;

type Side = "all" | "them" | "us";

/**
 * The project's timeline, newest first: what is still ahead, then everything that happened, by phase. The lines are git's:
 * main is what the client agreed to, and a piece of work is a branch off it until they say yes. Faces stand on the lines,
 * the moments that mattered are large, and rows stand apart for the days between them. The work writes it, and so do the two
 * sides, from the box at the top.
 */
export function Activity() {
  const { side: mine, history: all, branches: every, strands, overview, theirs, alone, to, todayIso, liveIso, abouts, act, live, writes, work, postUpdate } = useProject();
  const keys = keysOf(all);
  const [side, setSide] = useState<Side>("all");
  const [picked, setOpen] = useState<string | null | undefined>();
  const [lit, setLit] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const phone = useIsPhone();
  // ?line= is one piece of work on its own: the same timeline with the rest of it left out
  const params = useSearchParams();
  const line = params.get("line");
  // ?at= is one row, come from a line on the Overview: it is open, and in the middle of the screen
  const at = params.get("at");
  const strand = strands.find((s) => s.id === line) ?? null;
  const history = strand ? strand.commits.map((c): Commit => ({ ...c, branch: "main", opens: undefined, about: c.about === strand.title ? undefined : c.about })) : all;
  const branches = strand ? [] : every;
  const client = mine === "client";
  const lines = stretches(history, branches);
  const ahead = lines.filter((l) => !l.merged && l.branch.state).map((l) => l.branch);
  const launch = !strand && liveIso && liveIso >= todayIso ? liveIso : null;
  const ids = history.map((c) => c.id);
  const open = picked === undefined ? at : picked;
  useEffect(() => {
    if (!at) return;
    const row = box.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(at)}"]`);
    row?.scrollIntoView({ block: "center" });
    row?.focus({ preventScroll: true });
  }, [at]);
  const nodes = useNodes(box, `${line}-${ids.length}-${ahead.length}-${launch}-${phone}`);
  const pad = laneAt(Math.max(0, ...lines.map((l) => l.branch.lane)), phone) + (phone ? 20 : 30);
  // a phase that has run over its days keeps what happened since, until the next one starts; the last ends the day it goes live
  const begun = overview.phases.filter((p) => p.state !== "next");
  const parts = chapters(history, strand || begun.some((p) => !p.startIso || !p.endIso) ? [] : begun.map((p) => (launch && p === overview.phases.at(-1) ? { ...p, endIso: launch } : p)));

  const step = (by: number) => {
    const rows = [...(box.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
    const i = rows.findIndex((r) => r.contains(document.activeElement));
    const next = rows[i < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, i + by))];
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: "nearest" });
  };
  useKey("j,down", (e) => (e.preventDefault(), step(1)), []);
  useKey("k,up", (e) => (e.preventDefault(), step(-1)), []);

  return (
    <Body>
      <div className="grid gap-x-10 xl:grid-cols-[minmax(0,1fr)_64px]">
        <div className="min-w-0">
          {strand && <StrandHead strand={strand} />}
          {writes && <Write key={line ?? "all"} about={strand?.title} placeholder={strand ? `Write about ${strand.title}` : client ? "Tell us something, or ask" : `Write to ${to}`} abouts={strand ? [] : abouts} onSend={(d) => void act({ kind: "say", ...d }, `Sent to ${to}`)} />}
          <div className={cn("mb-6 flex items-center justify-between gap-3", writes && "mt-6")}>
          <SwitchTabs label="Whose" className="flex gap-1.5" active={side} onChange={setSide} tabs={[{ id: "all", label: "Everyone" }, { id: "them", label: alone ? "You" : overview.shortName }, { id: "us", label: client ? "Blank" : "Us" }]} />
          {work && !strand && <Button onClick={postUpdate}>Post an update</Button>}
          </div>
          {history.length === 0 && <None>Nothing has happened yet.</None>}
          <div ref={box} className="relative" style={{ "--pad": `${pad}px` } as React.CSSProperties}>
            <Lines at={nodes} ids={ids} stretches={lines} phone={phone} lit={strand ? null : lit} live={launch !== null} state={every.find((b) => b.id === strand?.id)?.state} />
            {(launch || ahead.length > 0) && <Ahead launch={launch} branches={ahead} phone={phone} onLit={setLit} />}
            {parts.map((p, i) => (
              <Part key={p.name ?? "all"} part={p} newer={parts[i - 1]?.commits.at(-1) ?? null}>
                {p.commits.map((c, j) => (
                  <Row key={live ? keys.get(c.id) : c.id} commit={c} newer={p.commits[j - 1] ?? null} phone={phone} dim={(side !== "all" && theirs(c.who) !== (side === "them")) || (!strand && lit !== null && c.branch !== lit && c.merges !== lit && !c.opens?.includes(lit))} open={open === c.id} onOpen={() => setOpen(open === c.id ? null : c.id)} onLit={setLit} />
                ))}
              </Part>
            ))}
          </div>
        </div>
        {history.length > 0 && <DayRail history={history} todayIso={todayIso} liveIso={launch} box={box} />}
      </div>
    </Body>
  );
}

/**
 * What a row is known by: who did what, and the how-manieth time. What was just pressed comes back as a stored line with a
 * number of its own, and is the same row all the same.
 */
function keysOf(history: readonly Commit[]): Map<string, string> {
  const times = new Map<string, number>();
  return new Map(
    history.toReversed().map((c) => {
      const what = `${c.who} ${c.text}`;
      const n = (times.get(what) ?? 0) + 1;
      times.set(what, n);
      return [c.id, `${what} ${n}`];
    }),
  );
}

/** What stands on a line, in the middle of its first 44px. */
function Node({ id, x, children }: { id: string; x: number; children: ReactNode }) {
  return (
    <span data-node={id} className="absolute top-0 grid h-11 -translate-x-1/2 place-items-center" style={{ left: x }}>
      {children}
    </span>
  );
}

/** From now to the launch: the day, and what is still open on the way there. */
function Ahead({ launch, branches, phone, onLit }: { launch: string | null; branches: readonly Branch[]; phone: boolean; onLit: (id: string | null) => void }) {
  const { side, todayIso, tasks, given, strands, href } = useProject();
  const standing = useStanding();
  const left = launch ? daysBetween(todayIso, launch) : 0;
  const before = tasks.filter((t) => !t.undated && t.endIso >= todayIso && !given.has(t.id)).length;
  return (
    <ul className="mb-3" aria-label="Ahead">
      {launch && (
        <li className="relative flex min-h-11 flex-wrap items-baseline gap-x-3 pb-3 pl-(--pad) pt-1.5">
          <Node id="live" x={laneAt(0, phone)}>
            <span className="heat-day size-[18px] rounded-full" />
          </Node>
          <span className="text-[22px] font-semibold leading-8 tracking-[-0.035em] text-ink">Live {shortDate(launch)}</span>
          <Link href={href("calendar")} className="text-[13px] text-faint underline decoration-transparent underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink-3">
            {left === 0 ? "Today" : `in ${daysWord(left)}`}
            {before > 0 && `, ${before} ${before === 1 ? "thing" : "things"} before it`}
          </Link>
        </li>
      )}
      {branches.map((b) => {
        const s = strands.find((x) => x.id === b.id)!;
        const task = s.stage === "building" ? tasks.find((t) => t.title === s.title) : undefined;
        const theirs = side === "client" && b.state === "waiting";
        return (
          <li key={b.id} className="relative flex min-h-11 flex-wrap items-center gap-x-3 pl-(--pad) text-[13px]" onPointerEnter={() => onLit(b.id)} onPointerLeave={() => onLit(null)}>
            <Node id={`ahead-${b.id}`} x={laneAt(b.lane, phone)}>
              <span className="size-3 rounded-full border-2 bg-surface" style={{ borderColor: tone(b.state) }} />
            </Node>
            <Link href={strandHref(href("activity"), b.id)} className="group/strand flex flex-wrap items-center gap-x-3">
              <span className="font-medium text-ink-1 underline decoration-transparent underline-offset-4 transition-colors duration-150 group-hover/strand:text-ink group-hover/strand:decoration-ink-3">{s.title}</span>
              <span className={theirs ? "text-state-attention" : "text-faint"}>
                {standing(s)}
                {task && `, until ${shortDate(task.endIso)}`}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** A phase: its name, its days, and who said yes to it. */
function Part({ part: p, newer, children }: { part: Chapter; newer: Commit | null; children: ReactNode }) {
  const { person, yours } = useProject();
  return (
    <section aria-label={p.name ?? "History"} style={{ paddingTop: newer ? quiet(newer.whenIso, p.commits[0]!.whenIso) / 2 : 0 }}>
      {p.name && (
        <h2 className="flex flex-wrap items-baseline gap-x-3 pb-2 pl-(--pad) pt-7 text-[26px] font-semibold leading-8 tracking-[-0.045em] text-ink max-md:text-[22px]">
          {p.name}
          {p.startIso && p.endIso && (
            <span className="text-[13px] font-normal leading-5 tracking-normal text-faint">
              {rangeLabel(p.startIso, p.endIso)}
              {p.approved && `, approved by ${yours(p.approved.who) ? "you" : firstName(person(p.approved.who).name)}`}
            </span>
          )}
        </h2>
      )}
      <ol>
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </ol>
    </section>
  );
}

const spring = { duration: 0.42, ease: [0.16, 1, 0.3, 1] as const };

function Row({ commit: c, newer, phone, dim, open, onOpen, onLit }: { commit: Commit; newer: Commit | null; phone: boolean; dim: boolean; open: boolean; onOpen: () => void; onLit: (id: string | null) => void }) {
  const { side, href, strands, branches: every, feelings, open: unanswered, lead, me, person, yours, todayIso, act, answer, live, looking, writes } = useProject();
  const still = useReducedMotion();
  const show = useViewer();
  const client = side === "client";
  const who = person(c.who);
  const branch = every.find((b) => b.id === c.branch);
  // the face stands on a line, and opens it
  const strand = strands.find((s) => s.id === c.branch || s.id === c.merges);
  const moment = isMoment(c);
  const words = c.detail && c.detail !== c.text ? c.detail : null;
  // a moment says everything at once; the rest opens
  const docs = usePapers().of(c);
  /** the paper the line is about; what was sent with it is under it */
  const paper = c.shows ? docs[0] : undefined;
  const folds = words !== null && !moment && !paper;
  const gap = newer ? quiet(newer.whenIso, c.whenIso) : 0;
  const days = newer ? daysBetween(c.whenIso, newer.whenIso) : 0;
  const waits = unanswered.find((d) => d.id === (c.says ?? c.id));
  const felt = feelings.get(c.id) ?? [];
  const title = (
    <span className={cn("min-w-0 break-words", moment ? "text-[18px] font-semibold leading-6 tracking-[-0.03em] text-ink max-md:text-[16px]" : "text-[13px] font-medium leading-[18px] text-ink-1")}>
      {c.health && <span className="mr-2 inline-flex translate-y-0.5"><StatusGlyph state={c.health} /></span>}
      {c.text}
      {/* the line says whose branch it is on; the words are for who can't see the line */}
      {!c.about && branch && <span className="sr-only">{branch.label}</span>}
      {c.inside && !client && <span className="ml-2.5 text-[13px] font-normal tracking-normal text-ink-3">Only us</span>}
    </span>
  );
  const face = (
    <span className="grid rounded-full bg-surface p-[2px]" style={branch?.state ? { background: tone(branch.state) } : c.merges ? { background: "var(--color-ink)" } : undefined}>
      <Face person={who} size={moment ? (phone ? 24 : 30) : phone ? 18 : 20} title={yours(c.who) ? "You" : who.name} />
    </span>
  );
  /** what it is about, which opens that: a line of the contract, or a piece of work */
  const on = strands.find((s) => s.title === c.about);
  const toWhat = on ? strandHref(href("activity"), on.id) : c.about?.startsWith(CONTRACT) ? `${href("contract")}?part=${encodeURIComponent(c.about.slice(ABOUT_CONTRACT.length))}` : null;
  const aboutCls = "shrink-0 text-[13px] leading-[18px] text-faint max-md:-mt-2.5 max-md:basis-full max-md:pb-2.5 md:py-[13px]";
  // "Launch is on track" has named it
  const about = c.about && !(c.health && c.text.startsWith(c.about)) && (toWhat ? <Link href={toWhat} className={cn(aboutCls, "underline decoration-transparent underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink-3")}>{c.about}</Link> : <span className={aboutCls}>{c.about}</span>);
  /** what can be done to it, and what people felt */
  const beside = (
    <span className="flex min-h-11 shrink-0 items-center gap-2 text-[13px] max-md:min-h-8">
      {waits && client && <span className="text-faint">{lead ? `${lead.name} has it` : "We have it"}</span>}
      {waits && !client && writes && <Button onClick={() => answer(waits)}>Answer</Button>}
      {/* one that is still being stored has no number to react to */}
      {!c.inside && !looking && (writes || client) && (!live || c.line !== undefined) && <Reactions under={phone} on={felt} me={me} nameOf={(id) => (id === me ? "You" : person(id).name)} onToggle={(emoji, on) => void act({ kind: "react", commit: c.id, emoji, on })} />}
    </span>
  );
  return (
    <motion.li data-day={c.whenIso} initial={{ opacity: 0, height: still ? "auto" : 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: still ? "auto" : 0 }} transition={spring}>
      {gap > 0 && (
        <p className="flex items-center pl-(--pad) text-[12px] text-ink-3" style={{ height: gap }}>
          {days >= 7 && `${days} days`}
        </p>
      )}
      <div data-row={c.id} tabIndex={-1} onPointerEnter={() => c.branch !== "main" && onLit(c.branch)} onPointerLeave={() => onLit(null)} className={cn("group/line relative rounded-lg pl-(--pad) transition-opacity duration-200", dim && "opacity-35", moment && "pb-3")}>
        <Node id={c.id} x={laneAt(branch?.lane ?? 0, phone)}>
          {strand ? (
            <Link href={strandHref(href("activity"), strand.id)} aria-label={`${yours(c.who) ? "You" : who.name}. Open ${strand.title}`} title={`Open ${strand.title}`} className="rounded-full transition-transform duration-200 ease-expo hover:scale-110 motion-reduce:transition-none">
              {face}
            </Link>
          ) : (
            face
          )}
        </Node>
        <div className="flex min-h-11 items-start gap-x-3">
          <span className="flex min-w-0 flex-1 flex-wrap items-start gap-x-2.5">
          {folds ? (
            <button type="button" aria-expanded={open} onClick={onOpen} className={cn("group/open flex min-w-0 items-start gap-1.5 text-left", moment ? "py-2.5" : "py-[13px]")}>
              {title}
              <svg viewBox="0 0 24 24" className={cn("mt-[2px] size-3.5 shrink-0 fill-none stroke-ink-3 stroke-2 transition-[transform,stroke] duration-200 ease-expo group-hover/open:stroke-ink motion-reduce:transition-none", open && "rotate-90")} aria-hidden>
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
          ) : paper ? (
            <button type="button" onClick={() => show(docs)} aria-label={`Open ${paper.name}. ${c.text}`} className={cn("group/open flex min-w-0 items-start gap-2 text-left", moment ? "py-2.5" : "py-[13px]")}>
              {title}
              <span className={cn("text-faint transition-colors duration-150 group-hover/open:text-ink", moment ? "pt-1" : "pt-px")}>
                <Glyph d={glyphs.sheet} />
              </span>
            </button>
          ) : (
            <span className={cn("flex min-w-0", moment ? "py-2.5" : "py-[13px]")}>{title}</span>
          )}
          {about}
          </span>
          {!phone && beside}
          <time dateTime={c.whenIso} title={`${shortDate(c.whenIso)}${c.time ? `, ${c.time}` : ""}`} className="w-16 shrink-0 py-[13px] text-right text-[13px] leading-[18px] tabular-nums text-faint">
            {c.whenIso === todayIso ? (c.time ?? "Today") : agoLabel(c.whenIso, todayIso)}
          </time>
        </div>
        {(moment || paper) && (words || c.picture) && (
          <div className="-mt-1 max-w-[58ch] pb-1 text-[14px] leading-[21px] text-ink-2">
            {words && <Words text={words} />}
            {/* eslint-disable-next-line @next/next/no-img-element -- a screenshot, shown as it is */}
            {c.picture && <button type="button" onClick={() => show(docs, docs.findIndex((d) => d.id === `${c.id}-p`))} aria-label={`Look at ${c.picture.alt}`} className="mt-4 block w-full max-w-[560px] cursor-zoom-in overflow-hidden rounded-2xl"><img src={c.picture.src} alt={c.picture.alt} width={1200} height={720} className="h-auto w-full" /></button>}
          </div>
        )}
        <AnimatePresence initial={false}>
          {folds && open && (
            <motion.div initial={{ height: still ? "auto" : 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: still ? "auto" : 0, opacity: 0 }} transition={spring} className="overflow-hidden">
              <Words text={words} className="max-w-[60ch] pb-4 text-[13px] leading-5 text-ink-2" />
            </motion.div>
          )}
        </AnimatePresence>
        {c.pieces && c.pieces.length > 0 && (
          <div className="pb-4">
            <Pieces pieces={c.pieces} />
          </div>
        )}
        {phone && (felt.length > 0 || waits || moment) && (
          <div className="-mt-1 pb-2">
            {beside}
          </div>
        )}
      </div>
    </motion.li>
  );
}
