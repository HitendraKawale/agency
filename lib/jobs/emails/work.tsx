// The emails about the work (lib/jobs/work.ts sends them), drawn as the Doop frame "E3 Phase update": an update that is At
// risk or Late, the Tuesday and Friday digest, a phase to approve, and something they sent that we don't have.
import { Fragment } from "react";
import { Section, Text } from "react-email";
import { rangeLabel } from "@/lib/proposals/content";
import { shortDate } from "@/lib/platform/format";
import { updateTitle, type WorkPhase, type WorkUpdate } from "@/lib/work/plan";
import { MoneyEmail, small, text } from "./parts";

/** "21 Nov, 18:20 IST" */
const moment = (iso: string) => {
  const at = new Date(iso);
  const part = (o: Intl.DateTimeFormatOptions) => at.toLocaleString("en-GB", { timeZone: "Asia/Kolkata", ...o });
  return `${part({ day: "numeric", month: "short" })}, ${part({ hour: "2-digit", minute: "2-digit" })} IST`;
};

function Update({ update: u, heading }: { update: WorkUpdate; heading?: string }) {
  return (
    <Section style={{ marginTop: 40 }}>
      {heading && <Text style={{ margin: "0 0 8px", fontSize: 16, lineHeight: "22px", fontWeight: 600 }}>{heading}</Text>}
      <Text style={{ margin: 0, fontSize: 16, lineHeight: "24px" }}>
        <strong>{u.author}</strong>, BLANK
      </Text>
      <Text style={small}>{moment(u.atIso)}</Text>
      <Text style={text}>
        {u.body.split("\n").map((line, i) => (
          <Fragment key={i}>
            {i > 0 && <br />}
            {line}
          </Fragment>
        ))}
      </Text>
    </Section>
  );
}

const NOTE = "Questions about it go in Messages on the project page, so the whole crew sees them.";

export function UpdateEmail({ update: u, title, phase, url }: { update: WorkUpdate; title: string; phase: WorkPhase | undefined; url: string }) {
  const agreed = phase?.agreedEndIso;
  const dates = u.movedTo ? ` ${u.phase} now ends ${shortDate(u.movedTo)}${agreed && agreed !== u.movedTo ? `. The agreed end was ${shortDate(agreed)}` : ""}.` : phase ? ` ${u.phase} runs ${rangeLabel(phase.startIso, phase.endIso)}.` : "";
  return (
    <MoneyEmail preview={u.body} title={updateTitle({ ...u, movedTo: null })} sub={`${title}.${dates}`} action={{ label: "Open the project", url, note: NOTE }} foot="You get one of these when a date on your project is at risk or late.">
      <Update update={u} />
    </MoneyEmail>
  );
}

export const digestSubject = (updates: readonly WorkUpdate[], title: string) => (updates.length === 1 && updates[0] ? updateTitle(updates[0]) : `${updates.length} updates on ${title}`);

/** What we posted since the last one, the newest first. */
export function UpdatesEmail({ updates, title, status, url }: { updates: WorkUpdate[]; title: string; status: string | null; url: string }) {
  const [only] = updates;
  if (!only) return null;
  const one = updates.length === 1;
  return (
    <MoneyEmail
      preview={only.body}
      title={one ? updateTitle(only) : `${updates.length} updates`}
      sub={`${title}.${status ? ` ${status}` : ""}`}
      action={{ label: "Open the project", url, note: NOTE }}
      foot="We send this on Tuesdays and Fridays, when there is something new."
    >
      {updates.map((u) => (
        <Update key={u.id} update={u} heading={one ? undefined : updateTitle({ ...u, movedTo: null })} />
      ))}
    </MoneyEmail>
  );
}

export const approvalSubject = (phase: string) => `${phase} is ready for you to approve`;

export function ApprovalEmail({ phase, next, title, from, url }: { phase: WorkPhase; next: WorkPhase | undefined; title: string; from: string; url: string }) {
  return (
    <MoneyEmail
      preview={`${from} asks you to look at ${phase.name} and approve it.`}
      title={approvalSubject(phase.name)}
      sub={`${title}.`}
      action={{ label: `Look at ${phase.name}`, url, note: "Approve it there, or say what isn't right." }}
      foot={`Reply to this email and it comes straight to ${from}.`}
    >
      <Text style={{ ...text, marginTop: 24 }}>
        {from} says {phase.name} is done.{next ? ` Once you approve it, ${next.name} starts.` : ""}
      </Text>
      {phase.lines.length > 0 && (
        <Section style={{ marginTop: 24 }}>
          <Text style={{ margin: "0 0 8px", fontSize: 16, lineHeight: "22px", fontWeight: 600 }}>What {phase.name} covers</Text>
          {phase.lines.map((line, i) => (
            <Text key={i} style={{ margin: 0, fontSize: 15, lineHeight: "23px" }}>
              {line}
            </Text>
          ))}
        </Section>
      )}
    </MoneyEmail>
  );
}

export const missingSubject = (need: string) => `We don't have this yet: ${need}`;

export function MissingEmail({ need, note, title, from, url }: { need: { label: string; dateIso: string | null }; note: string; title: string; from: string; url: string }) {
  return (
    <MoneyEmail
      preview={`${from} looked and couldn't find it.`}
      title={missingSubject(need.label)}
      sub={`${title}.${need.dateIso ? ` We asked for it by ${shortDate(need.dateIso)}.` : ""}`}
      action={{ label: "Open the project", url, note: "Send it again, then tell us there where it is." }}
      foot={`Reply to this email and it comes straight to ${from}.`}
    >
      <Text style={{ ...text, marginTop: 24 }}>You told us it was sent. {from} looked and couldn&apos;t find it.</Text>
      {note && <Text style={{ ...small, marginTop: 12 }}>You wrote: {note}</Text>}
    </MoneyEmail>
  );
}
