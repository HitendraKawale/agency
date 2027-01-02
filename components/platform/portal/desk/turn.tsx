"use client";

// What waits on the client, as a list, and every answer given here in place. What moves the launch comes first
// (lib/platform/desk.ts). When one is answered the next opens; when none is left it says so.
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button, ButtonLink } from "@/components/platform/button";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import { Face } from "@/components/platform/projects/face";
import { usePieces } from "@/components/platform/projects/pieces";
import { useProject } from "@/components/platform/projects/project-provider";
import { PhaseMoves, StrandActs, strandHref, tryLine } from "@/components/platform/projects/strand";
import { CONTRACT, daysOf, daysWord, type Change, type Strand, type Turn } from "@/lib/platform/desk";
import { daysBetween, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import type { Problem, Task } from "@/lib/platform/project";
import { owed } from "@/lib/invoices/status";
import { total } from "@/lib/proposals/content";
import type { ProposalRecord } from "@/lib/proposals/load";
import { cn } from "@/lib/utils";
import { Pay } from "./pay";

/** What each one is, and the one fact that says how soon or how much. It stays in the row when the row is open, so nothing under it says it again. */
function useRow(): (t: Turn) => { title: string; fact: string | null; late?: boolean; glyph: GlyphState } {
  const { todayIso, untilIso } = useProject();
  return (t) => {
    switch (t.kind) {
      case "sign": {
        const v = t.record.versions.at(-1)!;
        const left = daysBetween(todayIso, untilIso ?? v.validUntilIso);
        return { title: `Your contract is ready to sign`, fact: left >= 0 ? `${daysWord(left)} left` : "Out of date", late: left < 3, glyph: "proposal" };
      }
      case "change":
        return { title: t.change.title, fact: `${formatRupees(t.change.pricePaise)} more`, glyph: "waiting" };
      case "try":
        return { title: `Try ${t.strand.title}`, fact: "Ready", glyph: "waiting" };
      case "check":
        return { title: "Does it work now?", fact: "Fixed", glyph: "done" };
      case "pay": {
        const late = t.invoice.dueIso ? daysBetween(t.invoice.dueIso, todayIso) : 0;
        return { title: `Pay ${formatRupees(owed(t.invoice))} for ${t.invoice.title}`, fact: t.invoice.dueIso && (late > 0 ? `${daysWord(late)} late` : `Due ${shortDate(t.invoice.dueIso)}`), late: late > 0, glyph: late > 0 ? "overdue" : "issued" };
      }
      case "need": {
        const late = t.task.undated ? 0 : daysBetween(t.task.endIso, todayIso);
        return { title: t.task.title, fact: t.task.undated ? null : late > 0 ? `${daysWord(late)} late` : `By ${shortDate(t.task.endIso)}`, late: late > 0, glyph: late > 0 ? "overdue" : "waiting" };
      }
    }
  };
}

/** Everything that waits on them, all of it in sight. One is open, with its answer; pressing another opens that instead. */
export function NeedsYou() {
  const { turns } = useProject();
  const [picked, setPicked] = useState<string | null>(null);
  const rowOf = useRow();
  const still = useReducedMotion();
  const open = turns.find((t) => t.id === picked) ?? turns[0];
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLElement>(null);
  const first = turns[0]?.id;
  const count = useRef(turns.length);
  // answering takes its own button away: the keyboard goes back to the list, unless it is already somewhere else
  useEffect(() => {
    const fewer = turns.length < count.current;
    count.current = turns.length;
    if (!fewer) return;
    const on = document.activeElement;
    if (!on || on === document.body || card.current?.contains(on)) heading.current?.focus({ preventScroll: true });
  }, [turns.length, first]);
  if (!open) return <section ref={card} className="flex min-h-[220px] flex-1 flex-col rounded-2xl bg-overlay p-5 lg:p-6" aria-label="Needs you"><Nothing heading={heading} /></section>;
  return (
    <section ref={card} className="flex-1 rounded-2xl bg-overlay p-2 text-[13px]" aria-label="Needs you">
      <h2 ref={heading} tabIndex={-1} data-after="turn" className="px-3 pb-1 pt-2.5 font-medium text-faint outline-none!">Needs you</h2>
      <ul>
        {turns.map((t) => {
          const r = rowOf(t);
          const on = t === open;
          return (
            <li key={t.id} className={cn("rounded-xl transition-colors duration-150", on && turns.length > 1 && "bg-raised/60")}>
              <h3>
                <button type="button" aria-expanded={on} onClick={() => setPicked(t.id)} className={cn("flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", !on && "transition-colors duration-150 hover:bg-raised hover:duration-0")}>
                  <StatusGlyph state={r.glyph} />
                  <span className={cn("min-w-0 flex-1 text-pretty font-medium text-ink", on ? "text-[18px] leading-6 tracking-[-0.025em]" : "text-[14px] leading-5")}>{r.title}</span>
                  {r.fact && <span className={cn("shrink-0 tabular-nums", r.late ? "text-state-attention" : "text-faint")}>{r.fact}</span>}
                </button>
              </h3>
              {on && (
                <motion.div key={t.id} initial={still ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }} className="pb-4 pl-[41px] pr-4 max-md:pl-3 max-md:pr-3">
                  <One turn={t} />
                </motion.div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function One({ turn }: { turn: Turn }) {
  switch (turn.kind) {
    case "change":
      return <Priced change={turn.change} />;
    case "try":
      return <ToTry strand={turn.strand} />;
    case "check":
      return <ToCheck problem={turn.problem} />;
    case "pay":
      return <Pay invoice={turn.invoice} />;
    case "need":
      return <Needed task={turn.task} />;
    case "sign":
      return <ToSign record={turn.record} />;
  }
}

const Say = ({ children }: { children: ReactNode }) => <p className="max-w-[56ch] text-pretty text-[14px] leading-5 text-ink-2">{children}</p>;
const Acts = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap gap-2 pt-4">{children}</div>;
function Figures({ of }: { of: [string, string][] }) {
  return (
    <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
      {of.map(([figure, what]) => (
        <div key={what} className="flex flex-col-reverse">
          <dt className="text-[13px] text-faint">{what}</dt>
          <dd className="text-[20px] font-semibold tracking-[-0.03em] tabular-nums text-ink">{figure}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A change we priced: yes, no, or a question. Its price is in the row, and the day it would move to is on the road below. */
function Priced({ change: c }: { change: Change }) {
  const { facts, strands, liveIso } = useProject();
  const from = facts.people.find((p) => p.name === c.note.author);
  const strand = strands.find((s) => s.change?.id === c.id);
  const days = daysOf(c);
  const taxed = c.billedPaise && c.billedPaise !== c.pricePaise ? `${formatRupees(c.billedPaise)} with tax. ` : "";
  return (
    <>
      <p className="flex max-w-[60ch] items-start gap-2.5 text-[14px] leading-5 text-ink-2">
        {from && <Face person={from} title={from.name} />}
        <span className="text-pretty">{c.note.body}</span>
      </p>
      {/* a day that moves is drawn on the road below */}
      <p className="mt-2 text-[13px] text-faint">{`${taxed}${days === 0 ? "Launch stays where it is." : liveIso ? "" : `It adds ${daysWord(days)}.`}`}</p>
      <PhaseMoves change={c} className="mt-2" />
      {strand && (
        <Acts>
          <StrandActs strand={strand} />
        </Acts>
      )}
    </>
  );
}

/** Something we built, for them to try: their second yes, or what isn't right yet. */
function ToTry({ strand: s }: { strand: Strand }) {
  const { address, person, href } = useProject();
  return (
    <>
      <Say>{tryLine(s.who && person(s.who).name)}</Say>
      {address && (
        <p className="mt-3 text-[14px] font-medium text-ink">
          {address.startsWith("http") ? (
            <a href={address} target="_blank" rel="noreferrer" className="underline decoration-ink-4 underline-offset-4 hover:decoration-ink">
              {address.replace(/^https?:\/\/|\/$/g, "")}
            </a>
          ) : (
            address
          )}
        </p>
      )}
      <Acts>
        <StrandActs strand={s} />
        <ButtonLink size="md" href={strandHref(href("activity"), s.id)}>See how it got here</ButtonLink>
      </Acts>
    </>
  );
}

/** What they said was broken and we say is mended: their word is the one that closes it. */
function ToCheck({ problem: p }: { problem: Problem }) {
  const { act, write, person, lead, address } = useProject();
  const who = p.who ? person(p.who).name : (lead?.name ?? "We");
  return (
    <>
      <p className="mb-1 line-clamp-2 max-w-[56ch] text-[14px] leading-5 text-faint">{p.title}</p>
      <Say>{p.note ?? `${firstName(who)} fixed it. Have a look when you can.`}</Say>
      <Acts>
        <Button size="md" tone="primary" onClick={() => void act({ kind: "works", problem: p.id }, "Good. Thank you for checking.")}>It works</Button>
        <Button size="md" onClick={() => write({ title: "What's still wrong?", about: null, broken: true, again: p.id, placeholder: "What did you do, and what happened? A screenshot helps." })}>Still broken</Button>
        {address?.startsWith("http") && <ButtonLink size="md" href={address} target="_blank" rel="noreferrer">Open the site</ButtonLink>}
      </Acts>
    </>
  );
}

/** Something we need: files, dropped or picked here, or only their word. */
function Needed({ task: t }: { task: Task }) {
  const { act, write, lead, looking, live } = useProject();
  const { take, busy } = usePieces();
  const picker = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const give = async (files: FileList | null) => {
    if (!files?.length || busy) return;
    const pieces = looking ? [] : await take(files);
    if (pieces.length || looking) void act({ kind: "need", task: t.id, pieces }, `${t.title} sent. Thank you.`);
  };
  if (t.give !== "files")
    return (
      <>
        {t.why && <Say>{t.why}</Say>}
        <Acts>
          <Button size="md" tone="primary" onClick={() => void act({ kind: "need", task: t.id, pieces: [] }, "Thank you. That's your yes.")}>It&apos;s good to go</Button>
          <Button size="md" onClick={() => write({ title: "What isn't right?", about: t.title, broken: true, placeholder: "Say what you saw. A screenshot helps." })}>Something isn&apos;t right</Button>
        </Acts>
      </>
    );
  return (
    <>
      {t.why && <Say>{t.why}</Say>}
      <div
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void give(e.dataTransfer.files);
        }}
        className={cn("mt-4 flex min-h-24 flex-col items-center justify-center gap-3 rounded-xl p-4 text-[13px] transition-colors duration-150", over ? "bg-raised-hover text-ink" : "bg-raised text-faint")}
      >
        <span className="max-md:hidden">{busy ? "Uploading" : over ? "Let go to send them" : "Drop them here"}</span>
        <span className="flex flex-wrap justify-center gap-2">
          <Button size="md" tone="primary" disabled={busy > 0} onClick={() => picker.current?.click()}>{live ? "Choose files" : "Choose photos"}</Button>
          {/* sent some other way: by email, or a link they gave us before */}
          {live && <Button size="md" onClick={() => void act({ kind: "need", task: t.id, pieces: [] }, "Thank you. We'll look for it.")}>It&apos;s already sent</Button>}
          <Button size="md" onClick={() => write({ title: t.title, about: t.title, placeholder: `Tell ${lead?.name ?? "us"} what's in the way, or when you'll have them` })}>I need more time</Button>
        </span>
        <input ref={picker} type="file" accept={live ? undefined : "image/*,application/pdf"} multiple hidden onChange={(e) => void give(e.target.files)} />
      </div>
    </>
  );
}

function ToSign({ record }: { record: ProposalRecord }) {
  const { href, write, todayIso, untilIso } = useProject();
  const v = record.versions.at(-1)!;
  const left = daysBetween(todayIso, untilIso ?? v.validUntilIso);
  const ends = v.content.phases.map((p) => p.endIso).filter((d) => d !== null).sort().at(-1);
  return (
    <>
      <Say>{v.content.intro}</Say>
      <Figures of={[[formatRupees(total(v.content)), "in all"], ...(ends ? [[shortDate(ends), "finished"] as [string, string]] : [])]} />
      <Acts>
        <ButtonLink size="md" tone="primary" href={href("contract")}>{left >= 0 ? `Read and sign version ${v.version}` : "Read it"}</ButtonLink>
        {left >= 0 ? (
          <Button size="md" onClick={() => write({ title: "What should be different?", about: CONTRACT, placeholder: "Something to add, take out or change" })}>Ask to change it</Button>
        ) : (
          <Button size="md" onClick={() => write({ title: "Ask for new dates", about: CONTRACT, placeholder: "Say when you could start" })}>Ask for new dates</Button>
        )}
      </Acts>
    </>
  );
}

function Nothing({ heading }: { heading: RefObject<HTMLHeadingElement | null> }) {
  const { lead, overview, record, facts } = useProject();
  return (
    <>
      <h2 ref={heading} tabIndex={-1} data-after="turn" className="text-[22px] font-semibold leading-[1.15] tracking-[-0.035em] text-ink outline-none!">{record?.signed && !overview.phases.length ? "Signed. We start next." : "Nothing needs you."}</h2>
      {!facts.stopped && <div className="mt-2"><Say>{`When something does, it shows here and ${lead ? firstName(lead.name) : "we"} will email you.`}</Say></div>}
    </>
  );
}
