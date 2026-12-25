// The emails about a project that waits on its client (lib/jobs/chase.ts sends them), drawn as the Doop frames "E4 Waiting on
// you" and "E5 Closing warning". Nothing is deleted when a project pauses or closes, so none of them says so.
import { Fragment } from "react";
import { Section, Text } from "react-email";
import type { Ask } from "@/lib/chase/asks";
import { firstName, shortDate } from "@/lib/platform/format";
import { MoneyEmail, small, text } from "./parts";

export type ChaseEmailProps = {
  /** null before the project has a name of its own */
  title: string | null;
  contact: string;
  asks: Ask[];
  /** the day the move became theirs */
  sinceIso: string;
  pausedIso: string | null;
  from: string;
  /** their project page; null while it isn't shared with them */
  url: string | null;
};
type Built = { subject: string; body: React.ReactElement };

const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const waiting = (n: number) => `${words[n] ?? n} ${n === 1 ? "thing is" : "things are"} waiting on you`;
const named = (p: ChaseEmailProps) => p.title ?? "Your project";
const inSentence = (p: ChaseEmailProps) => p.title ?? "your project";

const open = (p: ChaseEmailProps, label: string) => p.url === null ? null : { label, url: p.url, note: `Sign in with the address this came to, or reply and it reaches ${p.from}.` };

const answer = (p: ChaseEmailProps) => (p.url ? "Reply, or answer on your project page" : "Reply");

function Asks({ asks }: { asks: Ask[] }) {
  return asks.map((a, i) => (
    <Section key={i} style={{ marginTop: 32 }}>
      <Text style={{ margin: 0, fontSize: 16, lineHeight: "22px", fontWeight: 600 }}>{a.title}</Text>
      {a.sub && <Text style={{ ...small, marginTop: 2 }}>{a.sub}</Text>}
      <Text style={text}>
        {a.body.split("\n").map((line, n) => (
          <Fragment key={n}>
            {n > 0 && <br />}
            {line}
          </Fragment>
        ))}
      </Text>
    </Section>
  ));
}

const ALREADY = "Already sent these? Reply with where they are and we'll pick them up.";

/** Day 23, and a nudge someone pressed, which names no date. */
export function waitingEmail(p: ChaseEmailProps, pausesIso: string | null): Built {
  const n = waiting(p.asks.length);
  const by = pausesIso && shortDate(pausesIso);
  return {
    subject: by ? `${n} before ${by}` : n,
    body: (
      <MoneyEmail preview={by ? `If we don't hear from you by then, ${inSentence(p)} pauses. One answer starts it again.` : `${p.asks.map((a) => a.title).join(", ")}.`} title={n} sub={`${named(p)}. With you since ${shortDate(p.sinceIso)}.`} action={open(p, "Open what's waiting")} foot={ALREADY}>
        <Asks asks={p.asks} />
        {by && (
          <Text style={{ ...text, marginTop: 40 }}>
            If nothing comes back before <strong>{by}</strong>, we pause the project that day. We stop work on it, everything stays where it is, and one answer from you starts it again.
          </Text>
        )}
      </MoneyEmail>
    ),
  };
}

/** Day 30. */
export function pausedEmail(p: ChaseEmailProps): Built {
  const title = `${named(p)} is paused`;
  return {
    subject: title,
    body: (
      <MoneyEmail preview="We hadn't heard from you, so we've stopped work on it. One answer starts it again." title={title} sub={`With you since ${shortDate(p.sinceIso)}.`} action={open(p, "Open what's waiting")} foot={ALREADY}>
        <Text style={{ ...text, marginTop: 24 }}>Hi {firstName(p.contact)}, we hadn&apos;t heard from you, so we&apos;ve stopped work on it for now. Everything stays where it is. {answer(p)}, and it starts again.</Text>
        <Asks asks={p.asks} />
        <Text style={{ ...text, marginTop: 40 }}>If it stays quiet we close it later on. We email you twice before that.</Text>
      </MoneyEmail>
    ),
  };
}

/** Days 76 and 89. */
export function closingEmail(p: ChaseEmailProps, closesIso: string, last: boolean): Built {
  const on = shortDate(closesIso);
  const title = `${named(p)} closes on ${on}`;
  const since = `${p.pausedIso ? `Paused since ${shortDate(p.pausedIso)}, with you` : "With you"} since ${shortDate(p.sinceIso)}.`;
  return {
    subject: title,
    body: (
      <MoneyEmail
        preview={`Answer us before ${on} and it starts again instead.`}
        title={title}
        sub={since}
        action={open(p, "Open the project")}
        foot={last ? "This is the last email before it closes." : `We email you once more before ${on}.`}
      >
        <Text style={{ ...text, marginTop: 24 }}>
          Hi {firstName(p.contact)}, if we don&apos;t hear from you before <strong>{on}</strong>, we close the project that day.
        </Text>
        <Asks asks={p.asks} />
        <Section style={{ marginTop: 40 }}>
          <Text style={{ margin: 0, fontSize: 16, lineHeight: "22px", fontWeight: 600 }}>What closing means</Text>
          <Text style={text}>We stop work on it. {p.url ? "Your project page stays open to read. " : ""}Anything already invoiced is still due.</Text>
        </Section>
        <Text style={{ ...text, marginTop: 24 }}>Want to keep going? {answer(p)}, and it starts again.</Text>
      </MoneyEmail>
    ),
  };
}

/** Day 90. */
export function closedEmail(p: ChaseEmailProps): Built {
  const title = `${named(p)} is closed`;
  return {
    subject: title,
    body: (
      <MoneyEmail preview="Write to us if you want to pick it up again." title={title} sub={`With you since ${shortDate(p.sinceIso)}.`} action={open(p, "Open the project")} foot={`Replies to this reach ${p.from}.`}>
        <Text style={{ ...text, marginTop: 24 }}>Hi {firstName(p.contact)}, we didn&apos;t hear from you, so we&apos;ve closed it. {p.url ? "Your project page stays open to read. " : ""}Anything already invoiced is still due.</Text>
        <Text style={text}>If you want to pick it up again, reply to this and we&apos;ll look at it with you.</Text>
      </MoneyEmail>
    ),
  };
}
