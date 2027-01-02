"use client";

// What waits on the client, one thing at a time, and every answer given here in place. What moves the launch comes first
// (lib/platform/desk.ts). When it is answered the next one comes in; when none is left it says so and what we are on.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/platform/button";
import { Face } from "@/components/platform/projects/face";
import { usePieces } from "@/components/platform/projects/pieces";
import { useProject } from "@/components/platform/projects/project-provider";
import { PhaseMoves, StrandActs, strandHref, tryLine } from "@/components/platform/projects/strand";
import { CONTRACT, daysWord, liveWith, type Change, type Strand, type Turn } from "@/lib/platform/desk";
import { daysBetween, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import type { Problem, Task } from "@/lib/platform/project";
import { owed } from "@/lib/invoices/status";
import { total } from "@/lib/proposals/content";
import type { ProposalRecord } from "@/lib/proposals/load";
import { cn } from "@/lib/utils";
import { Pay } from "./pay";

export function YourTurn() {
  const { turns } = useProject();
  const [at, setAt] = useState(0);
  const [way, setWay] = useState(1);
  const still = useReducedMotion();
  const i = Math.min(at, Math.max(0, turns.length - 1));
  const turn = turns[i];
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLElement>(null);
  const last = useRef(turn?.id);
  // answering takes its own button away: the keyboard goes on to what is next, unless it is already somewhere else
  useEffect(() => {
    if (last.current === turn?.id) return;
    last.current = turn?.id;
    const on = document.activeElement;
    if (!on || on === document.body || (card.current?.contains(on) && !on.closest("[data-pager]"))) heading.current?.focus({ preventScroll: true });
  }, [turn?.id]);
  const go = (by: number) => {
    setWay(by);
    setAt((i + by + turns.length) % turns.length);
  };
  return (
    <section ref={card} className="col-span-2 flex min-h-[354px] min-w-0 flex-col overflow-hidden rounded-2xl bg-overlay p-5 lg:row-span-2 lg:p-6" aria-label="Your turn">
      <div className="flex h-7 items-center justify-between text-[13px]">
        <h2 ref={heading} tabIndex={-1} data-after="turn" className="font-medium text-ink outline-none!">{turn ? "Your turn" : "Nothing needs you"}</h2>
        {turns.length > 1 && (
          <span data-pager className="-mr-2 flex items-center text-faint">
            <span className="mr-1 tabular-nums">
              {i + 1} of {turns.length}
            </span>
            {[-1, 1].map((by) => (
              <button key={by} type="button" onClick={() => go(by)} aria-label={by < 0 ? "The one before" : "The next one"} className="grid size-7 place-items-center rounded-md transition-colors duration-150 hover:bg-raised hover:text-ink hover:duration-0 max-md:size-10">
                <svg viewBox="0 0 24 24" className={cn("size-4 fill-none stroke-current stroke-2", by < 0 && "rotate-180")} aria-hidden>
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
            ))}
          </span>
        )}
      </div>
      <AnimatePresence mode="popLayout" initial={false} custom={way}>
        <motion.div
          key={turn?.id ?? "none"}
          custom={way}
          variants={{ in: (w: number) => ({ opacity: 0, x: still ? 0 : w * 36 }), on: { opacity: 1, x: 0 }, out: (w: number) => ({ opacity: 0, x: still ? 0 : w * -36, transition: { duration: 0.16 } }) }}
          initial="in"
          animate="on"
          exit="out"
          transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-1 flex-col pt-4"
        >
          {turn ? <One turn={turn} /> : <Nothing />}
        </motion.div>
      </AnimatePresence>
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
      return <Owed turn={turn} />;
    case "need":
      return <Needed task={turn.task} />;
    case "sign":
      return <ToSign record={turn.record} />;
  }
}

const Title = ({ children }: { children: ReactNode }) => <h3 className="max-w-[18ch] text-balance text-[30px] font-semibold leading-[1.04] tracking-[-0.045em] text-ink max-md:text-[26px]">{children}</h3>;
const Say = ({ children }: { children: ReactNode }) => <p className="mt-3 max-w-[52ch] text-pretty text-[14px] leading-5 text-ink-2">{children}</p>;
const Acts = ({ children }: { children: ReactNode }) => <div className="mt-auto flex flex-wrap gap-2 pt-6">{children}</div>;
function Figures({ of }: { of: [string, string][] }) {
  return (
    <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
      {of.map(([figure, what]) => (
        <div key={what} className="flex flex-col-reverse">
          <dt className="text-[13px] text-faint">{what}</dt>
          <dd className="text-[20px] font-semibold tracking-[-0.03em] tabular-nums text-ink">{figure}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A change we priced: yes, no, or a question, and what each does to the day and the bill. */
function Priced({ change: c }: { change: Change }) {
  const { liveIso, agreed, agreedIso, tasks, facts, strands } = useProject();
  const to = liveWith({ agreed, agreedIso, tasks }, c);
  const days = liveIso ? daysBetween(liveIso, to) : 0;
  const from = facts.people.find((p) => p.name === c.note.author);
  const strand = strands.find((s) => s.change?.id === c.id);
  return (
    <>
      <Title>{c.title}</Title>
      <p className="mt-3 flex max-w-[54ch] items-start gap-2.5 text-[14px] leading-5 text-ink-2">
        {from && <Face person={from} title={from.name} />}
        <span className="text-pretty">{c.note.body}</span>
      </p>
      <Figures of={[[formatRupees(c.pricePaise), c.billedPaise && c.billedPaise !== c.pricePaise ? `more, ${formatRupees(c.billedPaise)} with tax` : "more"], [shortDate(to), days ? `live, ${daysWord(days)} later` : "live, no later"]]} />
      <PhaseMoves change={c} className="mt-3" />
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
      <Title>{`${s.title} is ready`}</Title>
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
      <Title>It&apos;s fixed. Does it work for you?</Title>
      <p className="mt-3 line-clamp-2 max-w-[52ch] text-[14px] leading-5 text-faint">{p.title}</p>
      <Say>{p.note ?? `${firstName(who)} fixed it. Have a look when you can.`}</Say>
      <Acts>
        <Button size="md" tone="primary" onClick={() => void act({ kind: "works", problem: p.id }, "Good. Thank you for checking.")}>It works</Button>
        <Button size="md" onClick={() => write({ title: "What's still wrong?", about: null, broken: true, again: p.id, placeholder: "What did you do, and what happened? A screenshot helps." })}>Still broken</Button>
        {address?.startsWith("http") && <ButtonLink size="md" href={address} target="_blank" rel="noreferrer">Open the site</ButtonLink>}
      </Acts>
    </>
  );
}

function Owed({ turn: { invoice: i } }: { turn: Extract<Turn, { kind: "pay" }> }) {
  const { todayIso } = useProject();
  const late = i.dueIso ? daysBetween(i.dueIso, todayIso) : 0;
  return (
    <>
      <Title>{`${formatRupees(owed(i))} for ${i.title}`}</Title>
      {i.dueIso && <p className={cn("mb-4 mt-2 text-[14px]", late > 0 ? "text-state-attention" : "text-faint")}>{late > 0 ? `It was due on ${shortDate(i.dueIso)}.` : `Due on ${shortDate(i.dueIso)}.`}</p>}
      <div className="mt-auto">
        <Pay invoice={i} />
      </div>
    </>
  );
}

/** Something we need: files, dropped or picked here, or only their word. */
function Needed({ task: t }: { task: Task }) {
  const { act, write, liveIso, todayIso, facts, lead, looking, live, address } = useProject();
  const { take, busy } = usePieces();
  const picker = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const give = async (files: FileList | null) => {
    if (!files?.length || busy) return;
    const pieces = looking ? [] : await take(files);
    if (pieces.length || looking) void act({ kind: "need", task: t.id, pieces }, `${t.title} sent. Thank you.`);
  };
  const what = t.give === "files" ? "them" : "it";
  const launch = liveIso ? ` to go live on ${shortDate(liveIso)}` : "";
  const by = t.undated ? "No date yet, but the sooner the better." : t.endIso < todayIso ? `We asked for ${what} by ${shortDate(t.endIso)}, and still need ${what}${launch}.` : `We need ${what} by ${shortDate(t.endIso)}${launch}.`;
  if (t.give !== "files")
    return (
      <>
        <Title>{t.title}</Title>
        <Say>{`${by} ${t.why ?? ""}`}</Say>
        <Acts>
          <Button size="md" tone="primary" onClick={() => void act({ kind: "need", task: t.id, pieces: [] }, "Thank you. That's your yes.")}>It&apos;s good to go</Button>
          <Button size="md" onClick={() => write({ title: "What isn't right?", about: t.title, broken: true, placeholder: "Say what you saw. A screenshot helps." })}>Something isn&apos;t right</Button>
          {facts.shot && address && <span className="sr-only">{address}</span>}
        </Acts>
      </>
    );
  return (
    <>
      <Title>{t.title}</Title>
      <Say>{`${by} ${t.why ?? ""}`}</Say>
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
        className={cn("mt-5 flex min-h-28 flex-1 flex-col items-center justify-center gap-3 rounded-xl p-4 text-[13px] transition-colors duration-150", over ? "bg-raised-hover text-ink" : "bg-raised text-faint")}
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
      <Title>{v.content.title}</Title>
      <Say>{v.content.intro}</Say>
      <Figures of={[[formatRupees(total(v.content)), "in all"], ...(ends ? [[shortDate(ends), "finished"] as [string, string]] : []), ...(left >= 0 ? [[`${left} ${left === 1 ? "day" : "days"}`, "left to sign"] as [string, string]] : [])]} />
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

function Nothing() {
  const { open, lead, overview, write, href, record, writes, facts } = useProject();
  const name = lead?.name ?? "We";
  return (
    <>
      <Title>{open.length ? `${name} ${lead ? "has" : "have"} what you asked.` : record?.signed && !overview.phases.length ? "Signed. We start next." : facts.stopped ? "Nothing to do here." : "We're on it."}</Title>
      <Say>{`When something needs you it shows here, and ${lead ? firstName(lead.name) : "we"} will email you.`}</Say>
      <Acts>
        {writes && <Button size="md" onClick={() => write({ title: `Write to ${lead?.name ?? "us"}`, placeholder: "Tell us something, or ask" })}>{`Write to ${lead?.name ?? "us"}`}</Button>}
        <ButtonLink size="md" href={href("activity")}>See what we did</ButtonLink>
      </Acts>
    </>
  );
}
