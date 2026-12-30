// The emails about a project that waits on its client (lib/jobs/chase.ts sends them), drawn as the Doop frames D13 to D16:
// waiting on you, paused, closing, closed. The card counts the days: the ones gone grey, the ones left in colour. Nothing is
// deleted when a project pauses or closes, so none of them says so.
import type { Ask } from "@/lib/chase/asks";
import { inDays } from "@/lib/changes/change";
import { daysBetween, firstName, shortDate } from "@/lib/platform/format";
import { Action, artOf, Card, Fact, Facts, Item, Letter, Say, type Signed } from "./parts";

export type ChaseEmailProps = {
  base: string;
  /** null before the project has a name of its own */
  title: string | null;
  contact: string;
  asks: Ask[];
  /** the day the move became theirs */
  sinceIso: string;
  todayIso: string;
  pausedIso: string | null;
  icon: string | null;
  sign: Signed;
  /** their project page; null while it isn't shared with them */
  url: string | null;
};
type Built = { subject: string; body: React.ReactElement };

const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const waiting = (n: number) => `${words[n] ?? n} ${n === 1 ? "thing is" : "things are"} waiting on you`;
const named = (p: ChaseEmailProps) => p.title ?? "Your project";
const inSentence = (p: ChaseEmailProps) => p.title ?? "your project";
const things = (n: number) => `${n} ${n === 1 ? "thing" : "things"}`;

const open = (p: ChaseEmailProps, label: string, note: string) => (p.url === null ? null : <Action label={label} url={p.url} note={note} />);
const answer = (p: ChaseEmailProps) => (p.url ? "Reply, or answer on your project page" : "Reply");

/** The days from when it became theirs to `endIso`: gone grey, left in colour. */
const daysArt = (p: ChaseEmailProps, endIso: string) => {
  const whole = Math.max(1, daysBetween(p.sinceIso, endIso));
  const gone = Math.min(whole, Math.max(0, daysBetween(p.sinceIso, p.todayIso)));
  return artOf(p.base, gone / whole, (whole - gone) / whole);
};

function Asks({ asks }: { asks: Ask[] }) {
  return asks.map((a, i) => <Item key={i} title={a.title} meta={a.sub ?? ""} body={a.body} gap={i === 0 ? 36 : 28} />);
}

const ALREADY = "Already sent these? Reply with where they are and we'll pick them up.";

/** Day 23, and a nudge someone pressed, which names no date. */
export function waitingEmail(p: ChaseEmailProps, pausesIso: string | null): Built {
  const n = waiting(p.asks.length);
  const by = pausesIso && shortDate(pausesIso);
  const left = pausesIso ? Math.max(0, daysBetween(p.todayIso, pausesIso)) : 0;
  return {
    subject: by ? `${n} before ${by}` : n,
    body: (
      <Letter
        base={p.base}
        preview={by ? `If we don't hear from you by then, ${inSentence(p)} pauses. One answer starts it again.` : `${p.asks.map((a) => a.title).join(", ")}.`}
        about={named(p)}
        statement={`${n}.`}
        lead={`${named(p)} has been with you since ${shortDate(p.sinceIso)}.`}
        signature={p.sign}
        foot={ALREADY}
      >
        {pausesIso && (
          <Card base={p.base} name={inDays(left).replace(/^./, (c) => c.toUpperCase())} sub={`Before it pauses on ${by}`} fields={[["With you since", shortDate(p.sinceIso)], ["Waiting", things(p.asks.length)], ["Pauses", by ?? ""]]} icon={p.icon} art={daysArt(p, pausesIso)} />
        )}
        <Asks asks={p.asks} />
        {by && (
          <Say gap={36}>
            If nothing comes back before <strong>{by}</strong>, we pause the project that day. We stop work on it, everything stays where it is, and one answer from you starts it again.
          </Say>
        )}
        {open(p, "Open what's waiting", `Sign in with the address this came to, or reply and it reaches ${p.sign.name}.`)}
      </Letter>
    ),
  };
}

/** Day 30. */
export function pausedEmail(p: ChaseEmailProps): Built {
  const title = `${named(p)} is paused`;
  return {
    subject: title,
    body: (
      <Letter
        base={p.base}
        preview="We hadn't heard from you, so we've stopped work on it. One answer starts it again."
        about={named(p)}
        statement={`${title}.`}
        lead={`Hi ${firstName(p.contact)}, we hadn't heard from you, so we've stopped work on it for now. Everything stays where it is. ${answer(p)}, and it starts again.`}
        signature={p.sign}
        foot="If it stays quiet we close it later on. We email you twice before that."
      >
        <Card base={p.base} name="Paused" sub={p.pausedIso ? `Since ${shortDate(p.pausedIso)}` : named(p)} fields={[["With you since", shortDate(p.sinceIso)], ["Waiting", things(p.asks.length)], ["Starts again", "When you answer"]]} icon={p.icon} art={artOf(p.base, 1, 0)} />
        <Asks asks={p.asks} />
        {open(p, "Open what's waiting", ALREADY)}
      </Letter>
    ),
  };
}

/** Days 76 and 89. */
export function closingEmail(p: ChaseEmailProps, closesIso: string, last: boolean): Built {
  const on = shortDate(closesIso);
  const title = `${named(p)} closes on ${on}`;
  const left = Math.max(0, daysBetween(p.todayIso, closesIso));
  return {
    subject: title,
    body: (
      <Letter
        base={p.base}
        preview={`Answer us before ${on} and it starts again instead.`}
        about={named(p)}
        statement={`${title}.`}
        lead={`Hi ${firstName(p.contact)}, if we don't hear from you before ${on}, we close the project that day. Want to keep going? ${answer(p)}, and it starts again.`}
        signature={p.sign}
        foot={last ? "This is the last email before it closes." : `We email you once more before ${on}.`}
      >
        <Card
          base={p.base}
          name={inDays(left).replace(/^./, (c) => c.toUpperCase())}
          sub={`Before it closes on ${on}`}
          fields={[...(p.pausedIso ? [["Paused since", shortDate(p.pausedIso)] as const] : []), ["With you since", shortDate(p.sinceIso)], ["Closes", on]]}
          icon={p.icon}
          art={daysArt(p, closesIso)}
        />
        <Asks asks={p.asks} />
        <Facts heading="What closing means">
          <Fact label="Work on it" value="Stops" tone="item" />
          {p.url && <Fact label="Your project page" value="Stays open to read" tone="item" />}
          <Fact label="Anything already invoiced" value="Still due" tone="item" />
        </Facts>
        {open(p, "Open the project", `Or reply, and it reaches ${p.sign.name}.`)}
      </Letter>
    ),
  };
}

/** Day 90. */
export function closedEmail(p: ChaseEmailProps): Built {
  const title = `${named(p)} is closed`;
  return {
    subject: title,
    body: (
      <Letter
        base={p.base}
        preview="Write to us if you want to pick it up again."
        about={named(p)}
        statement={`${title}.`}
        lead={`Hi ${firstName(p.contact)}, we didn't hear from you, so we've closed it. ${p.url ? "Your project page stays open to read, and anything" : "Anything"} already invoiced is still due.`}
        signature={{ ...p.sign, note: `Replies to this reach ${p.sign.name === "Blank" ? "us" : "me"}.` }}
      >
        <Say gap={20}>If you want to pick it up again, reply to this and we&apos;ll look at it with you.</Say>
        {open(p, "Open the project", "")}
      </Letter>
    ),
  };
}
