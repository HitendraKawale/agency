// The client's Proposal page (/c/<project>/proposal). It opens on whatever is next for them (the Doop page "Next
// moment", N4 to N8, and C4 and C9's last step); lib/proposals/moment.ts picks which. The words that say who does
// what next use the names of the people in it, and promise no times we haven't set.
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/platform/button";
import { Icon, type IconName } from "@/components/platform/icon";
import { ChangeLine, LinkRow, PortalHeader, ProposalPdfLink } from "@/components/platform/portal/parts";
import { ProposalRead } from "@/components/platform/proposal/read";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import { Message } from "@/components/platform/thread";
import type { Viewer } from "@/lib/auth/server";
import type { PortalProject, PortalProposal } from "@/lib/db/portal";
import { payLine } from "@/lib/invoices/list";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid } from "@/lib/invoices/status";
import { agoLabel, firstName, formatRupees, istDate, shortDate } from "@/lib/platform/format";
import { messageTime } from "@/lib/platform/inbox";
import { compare } from "@/lib/proposals/compare";
import { paymentAmounts, rangeLabel, readingMinutes, span, total, type Content } from "@/lib/proposals/content";
import type { Said } from "@/lib/proposals/load";
import { Ask, type AskProps } from "./ask";

type Props = { project: PortalProject; proposal: PortalProposal; viewer: Viewer; nowIso: string };
type MomentProps = Props & { /** issued to them after they signed; null before that */ firstInvoice: InvoiceRecord | null };

/** A sentence's worth of "22 Dec", "today" or "yesterday". */
const when = (iso: string, todayIso: string) => {
  const label = agoLabel(iso, todayIso);
  return label === "Today" || label === "Yesterday" ? label.toLowerCase() : `on ${label}`;
};
const dayOf = (atIso: string) => istDate(new Date(atIso));
const minutes = (c: Content) => `${readingMinutes(c)} ${readingMinutes(c) === 1 ? "minute" : "minutes"}`;
/** Who sends the next version: whoever has the project, or "we". */
const crewName = (p: PortalProject) => (p.ownerName ? firstName(p.ownerName) : null);

/** The page: the wordmark, one sentence, the state it is in, what that means, and the price with what to do about it. */
function Screen({ project, viewer, title, glyph, status, dock, children }: { project: PortalProject; viewer: Viewer; title: string; glyph: GlyphState; status: ReactNode; dock?: ReactNode; children?: ReactNode }) {
  return (
    <main className="pf-c-page pf-moment">
      <PortalHeader initials={viewer.initials} name={viewer.name} href={`/c/${project.id}`} photo={viewer.kind === "client" ? viewer.photo : null} />
      <div className="pf-moment-body">
        <h1 className="pf-moment-title">{title}</h1>
        <p className="pf-moment-status">
          <StatusGlyph state={glyph} />
          <span>{status}</span>
        </p>
        {children}
      </div>
      {dock}
    </main>
  );
}

function Dock({ content, dates, actions, line }: { content: Content; dates?: string; actions: ReactNode; line: string }) {
  const { startIso, endIso } = span(content);
  return (
    <div className="pf-dock">
      <p className="pf-dock-top">
        <strong>{formatRupees(total(content))}</strong>
        <span>{dates ?? rangeLabel(startIso, endIso)}</span>
      </p>
      <div className="pf-dock-do">{actions}</div>
      <p className="pf-dock-line">
        {content.monthly && `Or ${formatRupees(content.monthly.pricePaise)} a month. `}
        {line}
      </p>
    </div>
  );
}

/** Why nothing here can be pressed, when it is the crew looking. */
const lookingOnly = (p: PortalProject) => `You're looking at ${firstName(p.contactName)}'s page. Only they can accept or ask.`;

/** The ask button with what this proposal can be asked about, and what follows. */
function AskAbout({ project: p, proposal, viewer, label, kind, primary, about }: Pick<Props, "project" | "proposal" | "viewer"> & Pick<AskProps, "label" | "kind" | "primary" | "about">) {
  const c = proposal.latest.content;
  const who = crewName(p);
  const next = `${who ? `${who} sends` : "We send"} version ${proposal.latest.version + 1} with your changes.`;
  const until = proposal.canAccept ? ` Until then you can still accept version ${proposal.latest.version}, valid until ${shortDate(proposal.untilIso)}.` : "";
  const anchors = [...new Set([...c.phases.flatMap((phase) => phase.lines.map((l) => l.title.trim())), "Dates", ...(c.needs.length ? ["What we need from you"] : []), "Payments", "Terms"])];
  return (
    <Ask
      projectId={p.id}
      label={label}
      kind={kind}
      primary={primary}
      about={about}
      anchors={anchors}
      then={{ question: `${who ? `${who} answers` : "We answer"} by email, and the answer shows here too.`, changes: next + until }}
      disabled={viewer.kind === "crew"}
    />
  );
}

function AcceptLink({ project, children }: { project: PortalProject; children: string }) {
  return (
    <ButtonLink tone="primary" size="md" href={`/c/${project.id}/proposal/accept`}>
      {children}
    </ButtonLink>
  );
}

/** A fact about what happens next (the Doop NextStep). */
function NextStep({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="nxs" data-pf="NextStep">
      <span className="nxsi">
        <Icon name={icon} />
      </span>
      <div className="nxst">
        <p className="nxsn">{title}</p>
        {children && <p className="nxsb">{children}</p>}
      </div>
    </div>
  );
}

/** What they and the crew wrote, oldest first. To the client their own messages are "You". */
export function Thread({ said, viewer, nowIso }: { said: Said[]; viewer: Viewer; nowIso: string }) {
  return (
    <div className="pf-thread-c">
      {said.map((m) => (
        <Message
          key={m.id}
          state="sent"
          initials={m.initials}
          author={m.from === "client" && viewer.kind === "client" ? "You" : m.name}
          when={messageTime(m.atIso, nowIso)}
          body={m.body}
          anchor={m.anchor ?? undefined}
        />
      ))}
    </div>
  );
}

export function ProposalMoment(props: MomentProps) {
  const { project: p, proposal, viewer, nowIso } = props;
  const { latest, versions, moment } = proposal;
  const c = latest.content;
  const crew = crewName(p);
  const sentDay = dayOf(latest.sentAtIso);
  const read = <LinkRow href={`/c/${p.id}/proposal/read`} icon="file" label={versions.length > 1 ? `Read version ${latest.version}` : "Read the proposal"} meta={minutes(c)} />;
  const looking = viewer.kind === "crew" ? lookingOnly(p) : null;

  switch (moment) {
    case "read":
      return (
        <Screen project={p} viewer={viewer} title={c.title} glyph="proposal" status={`Proposal for ${p.clientName}, ${minutes(c).replace("minutes", "minute")} read`} dock={<ReadDock {...props} />}>
          <ProposalRead content={c} />
        </Screen>
      );

    case "changed": {
      const before = versions.at(-2);
      const { changes, also } = before ? compare(before.content, c) : { changes: [], also: [] };
      const was = latest.version - 1;
      return (
        <Screen
          project={p}
          viewer={viewer}
          title={`What changed in version ${latest.version}`}
          glyph="proposal"
          status={`Sent ${when(sentDay, p.todayIso)}, replaces version ${was}`}
          dock={
            <Dock
              content={c}
              actions={
                <>
                  <AcceptLink project={p}>{`Accept version ${latest.version}`}</AcceptLink>
                  <AskAbout {...props} label="Ask for changes" kind="changes" />
                </>
              }
              line={looking ?? `Accepting asks you to sign version ${latest.version}, valid until ${shortDate(proposal.untilIso)}. Version ${was} stays here to read.`}
            />
          }
        >
          {changes.length > 0 && (
            <div className="pf-moment-card">
              {changes.map((change, i) => (
                <ChangeLine key={change.label + i} {...change} />
              ))}
            </div>
          )}
          <p className="pf-moment-same">
            {also.length === 0
              ? `Everything else is the same as version ${was}.`
              : `${changes.length > 0 ? "We also reworked" : "The price and dates are the same. We reworked"} ${listed(also)}.`}
          </p>
          <div className="pf-moment-links">
            {read}
            <LinkRow href={`/c/${p.id}/proposal/read?version=${was}`} icon="clock" label={`Read version ${was}`} />
          </div>
        </Screen>
      );
    }

    case "waiting": {
      const last = proposal.said.at(-1);
      const changes = last?.kind === "changes";
      const waitingOn = proposal.said.slice(proposal.said.findLastIndex((m) => m.from === "crew") + 1);
      return (
        <Screen
          project={p}
          viewer={viewer}
          title={changes ? `${crew ? `${crew} is` : "We're"} working on your changes` : `${crew ? `${crew} is` : "We're"} checking on it for you`}
          glyph="waiting"
          status={`You ${changes ? "asked for changes" : "asked"} ${when(dayOf(last?.atIso ?? latest.sentAtIso), p.todayIso)}`}
          dock={
            <Dock
              content={c}
              actions={
                <>
                  <ButtonLink tone="primary" size="md" href={`/c/${p.id}/proposal/read`}>
                    Keep reading
                  </ButtonLink>
                  <AskAbout {...props} label={changes ? "Add to your message" : "Add to your question"} kind={changes ? "changes" : "question"} />
                </>
              }
              line={looking ?? "We email you when it's answered."}
            />
          }
        >
          <Thread said={waitingOn} viewer={viewer} nowIso={nowIso} />
          <h2 className="pf-moment-h">While you wait</h2>
          {proposal.canAccept ? (
            <>
              <NextStep icon="calendar" title="Your date moves with us">
                Days you spend waiting on us are added to {shortDate(latest.validUntilIso)}.
              </NextStep>
              <NextStep icon="file" title="Everything else stands">
                The price and the rest of the proposal don&apos;t change while we check.
              </NextStep>
            </>
          ) : (
            <NextStep icon="calendar" title={`Version ${latest.version} ended on ${shortDate(proposal.untilIso)}`}>
              {crew ?? "One of us"} sends version {latest.version + 1} with new dates.
            </NextStep>
          )}
        </Screen>
      );
    }

    case "answered": {
      const answer = proposal.said.findLast((m) => m.from === "crew");
      return (
        <Screen
          project={p}
          viewer={viewer}
          title={`${firstName(answer?.name ?? "We")} answered you`}
          glyph="done"
          status={answer ? `Answered ${when(dayOf(answer.atIso), p.todayIso)}` : "Answered"}
          dock={
            <Dock
              content={c}
              actions={
                <>
                  <AcceptLink project={p}>Accept</AcceptLink>
                  <AskAbout {...props} label="Ask something" kind="question" />
                </>
              }
              line={looking ?? `Valid until ${shortDate(proposal.untilIso)}, plus any days you wait on us.`}
            />
          }
        >
          <Thread said={proposal.said} viewer={viewer} nowIso={nowIso} />
          <div className="pf-moment-links">{read}</div>
        </Screen>
      );
    }

    case "ended":
      return (
        <Screen
          project={p}
          viewer={viewer}
          title={`This proposal ended on ${shortDate(proposal.untilIso)}`}
          glyph="paused"
          status="What we'd make still stands. The dates don't"
          dock={
            <Dock
              content={c}
              dates="Dates to be set"
              actions={
                <>
                  <AskAbout {...props} label="Ask for new dates" kind="changes" about="Dates" primary />
                  <AskAbout {...props} label="Ask something" kind="question" />
                </>
              }
              line={looking ?? `${crew ? `${crew} sends` : "We send"} version ${latest.version + 1} with fixed dates. You don't start over.`}
            />
          }
        >
          <div className="pf-moment-links">{read}</div>
        </Screen>
      );

    case "stopped":
      return (
        <Screen project={p} viewer={viewer} title={c.title} glyph={p.step === "closed" ? "closed" : "paused"} status={`This project is ${p.step}, so the proposal is here to read only`}>
          <div className="pf-moment-links">{read}</div>
        </Screen>
      );

    case "accepted":
      return <Accepted {...props} />;
  }
}

/** "terms", "terms and dates", "terms, dates and payments". */
const listed = (words: string[]) => `the ${words.map((w) => w.replace(/^the /, "")).join(", ").replace(/, ([^,]*)$/, " and $1")}`;

/** The dock under the whole read. */
export function ReadDock({ project: p, proposal, viewer }: Props) {
  return (
    <Dock
      content={proposal.latest.content}
      actions={
        <>
          <AcceptLink project={p}>Accept</AcceptLink>
          <AskAbout project={p} proposal={proposal} viewer={viewer} label="Ask something" kind="question" />
        </>
      }
      line={viewer.kind === "crew" ? lookingOnly(p) : `Valid until ${shortDate(proposal.untilIso)}, plus any days you wait on us. Accepting asks you to sign on this screen.`}
    />
  );
}

/** C9's last step, which stays the proposal's page from then on. */
function Accepted({ project: p, proposal, viewer, firstInvoice: invoice }: MomentProps) {
  const { signed, versions, latest } = proposal;
  if (!signed) return null;
  const c = versions.find((v) => v.version === signed.version)?.content ?? latest.content;
  const { startIso } = span(c);
  const monthly = signed.plan === "monthly";
  const first = monthly ? signed.pricePaise : (paymentAmounts(c)[0] ?? signed.pricePaise);
  const need = [...c.needs].filter((n) => n.dateIso !== null && n.dateIso >= p.todayIso).sort((a, b) => (a.dateIso ?? "").localeCompare(b.dateIso ?? ""))[0];
  const phase = c.phases.find((x) => x.endIso !== null && x.endIso >= p.todayIso);
  // signed after the day it was due to start: that day is not a promise any more
  const title = !startIso || signed.dayIso > startIso ? "It's agreed" : p.todayIso > startIso ? `We started on ${shortDate(startIso)}` : `We start on ${shortDate(startIso)}`;
  return (
    <Screen
      project={p}
      viewer={viewer}
      title={title}
      glyph="accepted"
      status={
        <>
          <span className="pf-c-num">{proposal.number}</span> accepted {shortDate(signed.dayIso)}, signed by {signed.signerName}
        </>
      }
    >
      <h2 className="pf-moment-h">What happens next</h2>
      <NextStep icon="invoice" title={`${monthly ? "First month's invoice" : "First invoice"}, ${formatRupees(first)}`}>
        {!invoice
          ? `We email it to you${signed.poNumber ? `, with your PO number ${signed.poNumber} on it` : ""}. Pay by UPI or NEFT.`
          : isUnpaid(invoice.state)
            ? `${invoice.number} is in your inbox. ${payLine(invoice)}`
            : `${invoice.number}, ${invoice.state === "paid" ? "paid" : "credited"}.`}
      </NextStep>
      {need?.dateIso && (
        <NextStep icon="calendar" title={`${need.label}, by ${shortDate(need.dateIso)}`}>
          The next thing we need from you.
        </NextStep>
      )}
      {phase && (
        <NextStep icon="clock" title={`${phase.name}, ${rangeLabel(phase.startIso, phase.endIso)}`}>
          {phase.note.trim()}
        </NextStep>
      )}
      <NextStep icon="user" title="You can always come back here">
        Sign in with the same email address to see where the project is and read what you signed.
      </NextStep>
      <div className="pf-accept-go">
        {invoice && (
          <ButtonLink tone="primary" size="md" href={`/c/${p.id}/invoices`}>
            See the invoice
          </ButtonLink>
        )}
        <ButtonLink tone={invoice ? "quiet" : "primary"} size="md" href={`/c/${p.id}/proposal/read?version=${signed.version}`}>
          Read what you signed
        </ButtonLink>
        <ProposalPdfLink projectId={p.id} version={signed.version} size="md" />
      </div>
    </Screen>
  );
}
