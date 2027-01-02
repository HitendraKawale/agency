"use client";

// One line of the timeline on its own: what it is, how far it has come, and the one thing to do about it. The same buttons
// are on the client's "Your turn" card (components/platform/portal/desk/turn.tsx).
import Link from "next/link";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink } from "@/components/platform/button";
import { moveLine } from "@/lib/changes/change";
import { daysOf, daysWord, liveWith, type Change, type Stage, type Strand } from "@/lib/platform/desk";
import { daysBetween, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { cn } from "@/lib/utils";
import { Face } from "./face";
import { tone } from "./graph";
import { useProject } from "./project-provider";

/** Where the strand `id` opens. */
export const strandHref = (activity: string, id: string) => `${activity}?line=${encodeURIComponent(id)}`;

/** Whose move it is, in a line: "waiting on you", "Mayank is building it". */
export function useStanding(): (s: Strand) => string {
  const { side, overview, person, lead } = useProject();
  const them = side === "client" ? "you" : overview.shortName;
  return (s) => {
    const ours = s.who ? person(s.who).name : (lead?.name ?? "We");
    const line: Record<Stage, string> = {
      asked: side === "client" ? `${lead?.name ?? "We"} ${lead ? "has" : "have"} your question` : `${them} asked something`,
      priced: `waiting on ${them}`,
      building: `${ours} ${ours === "We" ? "are" : "is"} building it`,
      ready: side === "client" ? "ready for you to try" : `waiting on ${them} to try it`,
      in: "in the project",
      out: "left out",
    };
    return line[s.stage];
  };
}

/** What can be done to a strand now, by whoever is looking. */
export function StrandActs({ strand: s }: { strand: Strand }) {
  const { side, act, write, liveIso, agreed, agreedIso, tasks, facts, writes } = useProject();
  const client = side === "client";
  // while it is paused or closed nobody is asked for anything
  if (facts.stopped) return null;
  if (client && s.stage === "priced" && s.change) {
    const c = s.change;
    const to = liveWith({ agreed, agreedIso, tasks }, c);
    const moves = liveIso !== null && to !== liveIso;
    return (
      <>
        <Button size="md" tone="primary" onClick={() => void act({ kind: "answer", change: c.id, yes: true }, moves ? `Agreed. Live moves to ${shortDate(to)}.` : "Agreed. The launch stays where it is.")}>Agree</Button>
        <Button size="md" onClick={() => void act({ kind: "answer", change: c.id, yes: false }, c.meanwhile ? `Left out. ${c.meanwhile.charAt(0).toUpperCase()}${c.meanwhile.slice(1)}.` : "Left out.")}>Not this</Button>
        <Button size="md" onClick={() => write({ title: c.title, about: c.title, placeholder: "Ask something, or say what you'd add or change" })}>Ask or change it</Button>
      </>
    );
  }
  if (client && s.stage === "ready")
    return (
      <>
        <Button size="md" tone="primary" onClick={() => void act({ kind: "right", strand: s.id }, `${s.title} is in`)}>It&apos;s right</Button>
        <Button size="md" onClick={() => write({ title: "What isn't right yet?", about: s.title, back: s.id, placeholder: "Say what you saw. A screenshot helps." })}>Not yet</Button>
      </>
    );
  if (!client && writes && s.stage === "building") return <Button size="md" tone="primary" onClick={() => void act({ kind: "ready", strand: s.id }, "They can try it now")}>It&apos;s ready to try</Button>;
  return null;
}

const order: Stage[] = ["priced", "building", "ready", "in"];

/** The steps it takes, as the line it is: what is behind it solid, where it is now open, and the rest still dotted. */
function Track({ strand: s }: { strand: Strand }) {
  const { side, overview } = useProject();
  const them = side === "client" ? "you" : overview.shortName;
  const at = s.stage === "asked" ? 0 : order.indexOf(s.stage);
  const steps = [...(s.change ? [{ id: "priced", done: `Price agreed`, next: `The price, for ${them} to agree` }] : []), { id: "building", done: "Built", next: "We build it" }, { id: "ready", done: "Tried", next: `${side === "client" ? "You try" : `${them} tries`} it` }, { id: "in", done: "In the project", next: "It joins the project" }] as { id: Stage; done: string; next: string }[];
  const colour = s.stage === "asked" || s.stage === "building" ? tone("active") : tone("waiting");
  return (
    <ol className="grid gap-y-0 sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))] sm:[grid-auto-flow:column]" aria-label="Steps">
      {steps.map((p, i) => {
        const index = order.indexOf(p.id);
        const past = s.stage === "in" || index < at;
        const now = !past && index === at;
        return (
          <li key={p.id} aria-current={now ? "step" : undefined} className="relative flex gap-3 pb-5 text-[13px] last:pb-0 sm:flex-col sm:gap-2.5 sm:pb-0">
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className={cn("absolute max-sm:bottom-0 max-sm:left-[5px] max-sm:top-[14px] max-sm:w-[2px] sm:left-3 sm:right-0 sm:top-[5px] sm:h-[2px]", past ? "bg-[#8c8c8c]" : "max-sm:bg-[repeating-linear-gradient(#4d4d4d_0_2px,transparent_2px_7px)] sm:bg-[repeating-linear-gradient(90deg,#4d4d4d_0_2px,transparent_2px_7px)]")}
              />
            )}
            <span aria-hidden className={cn("relative z-[1] mt-px size-3 shrink-0 rounded-full sm:mt-0", past ? "bg-ink" : "border-2 bg-overlay")} style={past ? undefined : { borderColor: now ? colour : "#4d4d4d" }} />
            <span className={cn("leading-[18px] sm:pr-4", past ? "text-ink-2" : now ? "font-medium text-ink" : "text-faint")}>{past ? p.done : p.next}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The phase a price would make longer, when the launch stays where it is and so doesn't say it. Only until they answer. */
export function PhaseMoves({ change: c, className }: { change: Change; className?: string }) {
  if (c.answer || !c.ends || daysOf(c) !== 0) return null;
  return <p className={cn("text-[13px] text-ink-2", className)}>{moveLine(c.ends)}</p>;
}

/** The top of a strand's own view. */
export function StrandHead({ strand: s }: { strand: Strand }) {
  const { side, href, person, liveIso, agreed, agreedIso, tasks, address } = useProject();
  const priced = useMay("money");
  const standing = useStanding()(s);
  const c = s.change;
  const people = [...new Set(s.commits.map((x) => x.who))].map(person);
  const to = c && s.stage !== "out" && liveIso ? (c.answer === "yes" ? liveIso : liveWith({ agreed, agreedIso, tasks }, c)) : null;
  const first = s.commits.at(-1)?.whenIso;
  const last = s.commits[0]?.whenIso;
  const figures: [string, string][] = [
    ...(c && priced ? [[formatRupees(c.pricePaise), c.answer === "yes" ? "added to the price" : "more"] as [string, string]] : []),
    ...(c && daysOf(c) > 0 && to ? [[`${daysOf(c)} ${daysOf(c) === 1 ? "day" : "days"}`, c.answer === "yes" ? `so it goes live ${shortDate(to)}` : to === liveIso ? "and the launch stays" : `and you'd go live ${shortDate(to)}`.replace("you'd", side === "client" ? "you'd" : "they'd")] as [string, string]] : []),
    ...(!c && first && last ? [[daysWord(daysBetween(first, last) + 1), "of work so far"] as [string, string]] : []),
  ];
  return (
    <div className="mb-8">
      <Link href={href("activity")} className="-ml-1 inline-flex h-8 items-center gap-1 rounded-md pr-2 text-[13px] text-faint transition-colors duration-150 hover:text-ink">
        <svg viewBox="0 0 24 24" className="size-4 rotate-180 fill-none stroke-current stroke-2" aria-hidden>
          <path d="m9 6 6 6-6 6" />
        </svg>
        The whole timeline
      </Link>
      <section className="mt-2 rounded-2xl bg-overlay p-5 md:p-7" aria-label={s.title}>
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
          <div>
            <h1 className="max-w-[20ch] text-balance text-[34px] font-semibold leading-[1.02] tracking-[-0.045em] text-ink max-md:text-[28px]">{s.title}</h1>
            <p className="mt-2 text-[14px] text-faint">{standing.charAt(0).toUpperCase() + standing.slice(1)}. {!c ? "It's in the contract." : c.answer === "yes" ? "Agreed on top of the contract." : "It isn't in the contract, so it has its own price."}</p>
          </div>
          <span className="flex items-center gap-2 text-[13px] text-faint">
            {people.map((p) => (
              <Face key={p.id} person={p} size={28} title={p.name} />
            ))}
          </span>
        </div>
        {figures.length > 0 && (
          <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-3">
            {figures.map(([figure, what]) => (
              <div key={what} className="flex flex-col-reverse">
                <dt className="text-[13px] text-faint">{what}</dt>
                <dd className="text-[20px] font-semibold tracking-[-0.03em] tabular-nums text-ink">{figure}</dd>
              </div>
            ))}
          </dl>
        )}
        {c && <PhaseMoves change={c} className="mt-4" />}
        {s.stage !== "out" && (
          <div className="mt-7">
            <Track strand={s} />
          </div>
        )}
        {s.stage === "ready" && address && <p className="mt-6 text-[14px] text-ink-2">It&apos;s on {address}.</p>}
        <div className="mt-7 flex flex-wrap gap-2 empty:hidden">
          <StrandActs strand={s} />
          {s.stage === "in" && c && side === "crew" && <ButtonLink size="md" href={href("money")}>Send its invoice</ButtonLink>}
        </div>
      </section>
    </div>
  );
}

/** The second yes, named for the one who gives it. */
export const tryLine = (name: string | null) => `${name ? firstName(name) : "We"} built it. Try it, then tell us if it's right.`;
