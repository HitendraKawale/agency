"use client";

import { Menu } from "@base-ui/react/menu";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition, type ReactNode } from "react";
import { resendProposalAction, sendProposalAction, startDraftAction, undoSendAction } from "@/app/(platform)/admin/clients/[id]/actions";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink } from "@/components/platform/button";
import { Choice } from "@/components/platform/choice";
import { ClientHead } from "@/components/platform/client/client-head";
import { ContactForm } from "@/components/platform/contact-form";
import { pfPortal } from "@/components/platform/fonts";
import { FormDialog } from "@/components/platform/form-dialog";
import { Icon } from "@/components/platform/icon";
import { ChangeLine, ProposalPdfLink } from "@/components/platform/portal/parts";
import { Avatar, PropRow, StateNotice, TextArea } from "@/components/platform/primitives";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useRefresh } from "@/components/platform/use-refresh";
import { projectBySlug } from "@/content/showcase";
import type { Command } from "@/lib/platform/commands";
import { daysBetween, firstName, formatRupees, istDate, shortDate } from "@/lib/platform/format";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import type { Crew, PipelineRow } from "@/lib/platform/pipeline";
import { gstWord } from "@/lib/platform/tax";
import { compare } from "@/lib/proposals/compare";
import { paymentAmounts, problems, proposalPdfHref, sections, total, type Content, type Plan, type SectionId } from "@/lib/proposals/content";
import type { ProposalRecord, SentVersion } from "@/lib/proposals/load";
import { currentRev, dropDraft, flushDraft, useDraft, type Draft } from "./draft";
import { ProposalRead } from "./read";
import { sectionViews } from "./sections";
import { Signature } from "./signature";

type Props = {
  row: PipelineRow;
  /** null before anyone has started one */
  record: ProposalRecord | null;
  owner: Crew | undefined;
  todayIso: string;
  section: SectionId;
};

/** The day a version went, in India. */
const sentDay = (v: SentVersion) => shortDate(istDate(new Date(v.sentAtIso)));

const FAILED = { ok: false as const, message: "Didn't save. Try again." };

/**
 * The Client page's Proposal tab on Postgres (A5). While there is a draft it is the builder: the outline, the section
 * being written and the properties column. Once a version is sent it is what the client reads, which nobody can
 * change; the next version starts as a copy of it. After they sign, it is the signed proposal.
 */
export function ProposalTab({ row, record, owner, todayIso, section }: Props) {
  // the note in the email outlives the form, so taking a version back keeps what was written
  const [note, setNote] = useState("");
  const [contact, setContact] = useState({ open: false, key: 0 });
  const mayEdit = useMay("projects");
  const editContact = mayEdit ? () => setContact((c) => ({ open: true, key: c.key + 1 })) : undefined;
  const [starting, startWriting] = useTransition();
  const write = () =>
    startWriting(async () => {
      const result = await startDraftAction({ projectId: row.id }).catch(() => FAILED);
      if (!result.ok) toast(result.message);
    });
  const stopped = row.step === "paused" || row.step === "closed";
  const last = record?.versions.at(-1);
  const shared = { row, owner, todayIso, editContact };

  return (
    <div className="pf-client">
      {record?.draft ? (
        <Builder {...shared} record={record} content={record.draft} last={last} section={section} note={note} onNote={setNote} stopped={stopped} />
      ) : record && last ? (
        <Sent {...shared} record={record} last={last} onWrite={stopped || record.signed ? undefined : write} starting={starting} />
      ) : (
        <section className="pf-page">
          <ClientHead row={row} tab="proposal">
            {null}
          </ClientHead>
          <div className="pf-notice">
            <StateNotice
              lead={<Icon name="file" />}
              title="No proposal yet"
              body={stopped ? `The project is ${row.step}. Reopen it to write one.` : `It starts with three phases, a 40/30/30 split and our usual terms. ${firstName(row.contact.name)} sees nothing until you send it.`}
              action={
                !stopped && (
                  <Button tone="primary" onClick={write} disabled={starting}>
                    Write the proposal
                  </Button>
                )
              }
            />
          </div>
        </section>
      )}
      {contact.key > 0 && <ContactForm key={contact.key} row={row} open={contact.open} onOpenChange={(open) => setContact((c) => ({ ...c, open }))} />}
    </div>
  );
}

type Shared = Pick<Props, "row" | "owner" | "todayIso"> & { /** none for someone who may not change projects */ editContact: (() => void) | undefined };

function Builder({
  row,
  owner,
  todayIso,
  editContact,
  record,
  content: servedContent,
  last,
  section: from,
  note,
  onNote,
  stopped,
}: Shared & { record: ProposalRecord; content: Content; last: SentVersion | undefined; section: SectionId; note: string; onNote: (note: string) => void; stopped: boolean }) {
  const router = useRouter();
  const served = useMemo((): Draft => ({ content: servedContent, rev: record.draftRev, state: null }), [servedContent, record.draftRev]);
  const { draft, edit } = useDraft(
    row.id,
    served,
    useCallback(() => router.refresh(), [router]),
  );
  const { content } = draft;
  const version = (last?.version ?? 0) + 1;
  const who = firstName(row.contact.name);

  // the section is in the URL so it can be linked and survives a reload; going between them asks the server nothing
  const [section, setSection] = useState(from);
  const go = useCallback((to: SectionId) => {
    setSection(to);
    const url = new URL(window.location.href);
    url.searchParams.set("section", to);
    window.history.replaceState(null, "", url);
    document.querySelector(".pf-build-main")?.scrollTo({ top: 0 });
    // below 1200px the whole page is the scroller: back up to where the section starts, not past it
    const page = document.querySelector(".pf-client");
    const start = document.querySelector<HTMLElement>(".pf-build")?.offsetTop ?? 0;
    if (page && page.scrollTop > start) page.scrollTop = start;
  }, []);
  const View = sectionViews[section];

  // what stops it from going: the draft's own gaps, then what is wrong around it
  const missing = problems(content, todayIso);
  const noEmail = !row.contact.email;
  const blocked = missing.length > 0 || noEmail || stopped;
  // writing a proposal takes prices; sending it writes to the client too
  const maySend = useMay("clients");
  const canContact = editContact !== undefined;

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openSend = () => {
    setError(null);
    setSending(true);
  };
  const undo = async (sent: number) => {
    const result = await undoSendAction({ projectId: row.id, version: sent }).catch(() => ({ ok: false as const, message: "Didn't undo. Try again." }));
    if (!result.ok) toast(result.message);
  };
  const [opening, startOpening] = useTransition();
  const preview = () =>
    startOpening(async () => {
      const result = await flushDraft(row.id);
      if (result.ok) router.push(`/c/${row.id}/proposal/read?draft=1`);
      else if (!result.stale) toast(result.message);
    });

  const commands = useMemo(() => {
    const group = row.name;
    const list: Command[] = [
      { id: "page-preview", group, label: `Preview version ${version}`, sub: `As ${who} will read it`, lead: { kind: "icon", name: "file" }, run: { kind: "page", id: "preview" } },
      ...(blocked || !maySend ? [] : [{ id: "page-send", group, label: `Send version ${version}`, sub: `To ${who}`, lead: { kind: "icon", name: "mail" }, run: { kind: "page", id: "send" } } satisfies Command]),
      ...sections.map((s): Command => ({ id: `page-section-${s.id}`, group, label: s.label, sub: "Proposal section", lead: { kind: "icon", name: "file" }, run: { kind: "page", id: `section:${s.id}` } })),
      ...(canContact ? [{ id: "page-contact", group, label: "Edit contact", lead: { kind: "icon", name: "user" }, run: { kind: "page", id: "contact" } } satisfies Command] : []),
    ];
    return { group, commands: list, hides: [`client-${row.id}`] };
  }, [row.id, row.name, version, who, blocked, maySend, canContact]);
  useRegisterPageCommands(commands, (id) => {
    if (id === "preview") preview();
    else if (id === "send") openSend();
    else if (id === "contact") editContact?.();
    const to = sections.find((s) => id === `section:${s.id}`);
    if (to) go(to.id);
  });

  const since = last && compare(last.content, content);
  const sendLabel = (
    <>
      Send<span className="pf-wide"> version {version}</span>
    </>
  );

  return (
    <>
      <section className="pf-page">
        <ClientHead row={row} tab="proposal">
          <SaveState state={draft.state} onRetry={() => void flushDraft(row.id)} />
          <Button onClick={preview} disabled={opening}>
            Preview
          </Button>
          {!maySend ? null : blocked ? (
            <Menu.Root>
              <Menu.Trigger render={<Button tone="primary">{sendLabel}</Button>} />
              <Menu.Portal>
                <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
                  <Menu.Popup className="pf-pop pop pop-menu">
                    <Menu.Group>
                      <Menu.GroupLabel className="pf-menu-label">Before it can go</Menu.GroupLabel>
                      {missing.map((p) => (
                        <Menu.Item key={p.section + p.text} className="menu-item" onClick={() => go(p.section)}>
                          <span className="grow">{p.text}</span>
                        </Menu.Item>
                      ))}
                      {noEmail && editContact && (
                        <Menu.Item className="menu-item" onClick={editContact}>
                          <span className="grow">Add {who}&apos;s email</span>
                        </Menu.Item>
                      )}
                      {stopped && (
                        <Menu.LinkItem className="menu-item" href={`/admin/pipeline?peek=${row.id}`}>
                          <span className="grow">Reopen the project, it is {row.step}</span>
                        </Menu.LinkItem>
                      )}
                    </Menu.Group>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          ) : (
            <Button tone="primary" onClick={openSend}>
              {sendLabel}
            </Button>
          )}
        </ClientHead>
        <div className="pf-build">
          <nav className="pf-outline" aria-label="Proposal sections">
            {sections.map((s) => (
              <button key={s.id} type="button" className="ni" data-pf="NavItem" data-active={s.id === section ? "true" : "false"} aria-current={s.id === section ? "true" : undefined} onClick={() => go(s.id)}>
                <span className="nic">
                  <Icon name="file" />
                </span>
                <span className="nl">{s.label}</span>
                {missing.some((p) => p.section === s.id) && (
                  <span className="pf-outline-gap">
                    <span className="sr-only">, not finished</span>
                  </span>
                )}
              </button>
            ))}
          </nav>
          <div className="pf-build-main">
            <View key={section} content={content} edit={edit} contactName={row.contact.name} todayIso={todayIso} go={go} />
          </div>
        </div>
      </section>

      <Properties
        row={row}
        owner={owner}
        todayIso={todayIso}
        editContact={editContact}
        number={record.number}
        content={content}
        version={
          <>
            <StatusGlyph state="draft" />
            {version}, draft
            {last && (
              <a className="dim pf-quiet-link" href={`/c/${row.id}/proposal/read?version=${last.version}`}>
                v{last.version} sent {sentDay(last)}
              </a>
            )}
          </>
        }
        untilIso={content.validUntilIso}
      >
        {since && last && <Since version={last.version} {...since} />}
      </Properties>

      <FormDialog
        title={`Send version ${version} to ${who}`}
        open={sending}
        onOpenChange={setSending}
        submit="Send"
        error={error}
        onError={setError}
        onSubmit={async () => {
          const flushed = await flushDraft(row.id);
          if (!flushed.ok) return flushed;
          return sendProposalAction({ projectId: row.id, draftRev: currentRev(row.id, served), note });
        }}
        onSaved={({ version: sent }) => {
          dropDraft(row.id);
          toast(`Sending version ${sent} to ${who}`, { undo: () => void undo(sent), ms: 10_000 });
        }}
      >
        <TextArea label="Note at the top of the email, optional" maxLength={1500} value={note} onChange={onNote} />
        <p className="pf-form-note">
          Goes to {row.contact.email}. {row.clientShared ? "" : `It also opens the project to ${who}, who signs in with that address. `}Once sent it can&apos;t be edited; changes go in version {version + 1}.
        </p>
      </FormDialog>
    </>
  );
}

/** Nothing before the first edit, then what became of it. Only a failure is announced. */
function SaveState({ state, onRetry }: { state: Draft["state"]; onRetry: () => void }) {
  if (state === null) return null;
  if (state === "failed") {
    return (
      <span className="pf-save" role="alert">
        Not saved
        <Button tone="ghost" onClick={onRetry}>
          Try again
        </Button>
      </span>
    );
  }
  return <span className="pf-save">{state === "saved" ? "Saved" : "Saving"}</span>;
}

/** A version that went out, as the client reads it, or the one they signed. */
function Sent({ row, owner, todayIso, editContact, record, last, onWrite, starting }: Shared & { record: ProposalRecord; last: SentVersion; onWrite?: () => void; starting: boolean }) {
  const { signed, versions } = record;
  const [picked, setPicked] = useState<number | null>(null);
  const shown = versions.find((v) => v.version === (picked ?? signed?.version)) ?? last;
  const before = versions.find((v) => v.version === shown.version - 1);
  const isSigned = signed?.version === shown.version;
  const who = firstName(row.contact.name);

  // the email goes 10 seconds after it is sent; look again until it has, or hasn't
  useRefresh(versions.some((v) => v.email === "sending"));

  const mayResend = useMay("clients");
  const [resending, startResending] = useTransition();
  const resend = () =>
    startResending(async () => {
      const result = await resendProposalAction({ projectId: row.id, version: shown.version }).catch(() => ({ ok: false as const, message: "Didn't send. Try again." }));
      if (!result.ok) toast(result.message);
    });

  const canWrite = onWrite !== undefined;
  const next = last.version + 1;
  const commands = useMemo(() => {
    const group = row.name;
    const list: Command[] = [
      { id: "page-as-client", group, label: "View as client", lead: { kind: "icon", name: "user" }, run: { kind: "open", href: `/c/${row.id}/proposal` } },
      { id: "page-pdf", group, label: "Download PDF", sub: `Version ${shown.version}`, lead: { kind: "icon", name: "file" }, run: { kind: "open", href: proposalPdfHref(row.id, shown.version) } },
      ...(canWrite ? [{ id: "page-write", group, label: `Write version ${next}`, sub: `Starts as a copy of version ${next - 1}`, lead: { kind: "icon", name: "file" }, run: { kind: "page", id: "write" } } satisfies Command] : []),
      { id: "page-contact", group, label: "Edit contact", lead: { kind: "icon", name: "mail" }, run: { kind: "page", id: "contact" } },
    ];
    return { group, commands: list, hides: [`client-${row.id}`] };
  }, [row.id, row.name, canWrite, next, shown.version]);
  useRegisterPageCommands(commands, (id) => {
    if (id === "write") onWrite?.();
    else if (id === "contact") editContact?.();
  });

  const glyph: GlyphState = isSigned ? "accepted" : shown.version === last.version ? "proposal" : "closed";
  return (
    <>
      <section className="pf-page">
        <ClientHead row={row} tab="proposal">
          <ButtonLink href={`/c/${row.id}/proposal`} aria-label="View as client">
            View<span className="pf-roomy"> as client</span>
          </ButtonLink>
          <ProposalPdfLink projectId={row.id} version={shown.version} />
          {onWrite && (
            <Button onClick={onWrite} disabled={starting}>
              {`Write version ${next}`}
            </Button>
          )}
        </ClientHead>
        <div className="pf-client-body">
          <div className="pf-sent-doc">
            <h2 className="pf-client-headline">{shown.content.title}</h2>
            <p className="pf-client-status">
              <StatusGlyph state={glyph} />
              {isSigned ? `Accepted ${shortDate(signed.dayIso)}, signed by ${signed.signerName}` : `Version ${shown.version}, sent ${sentDay(shown)} by ${shown.by.name}`}
            </p>
            {isSigned && (
              <div className="pf-signed">
                <Signature path={signed.signature} label={`${signed.signerName}'s signature`} />
              </div>
            )}
            <ProposalRead content={shown.content} agreed={isSigned ? signed.plan : undefined} />
          </div>
        </div>
      </section>

      <Properties
        row={row}
        owner={owner}
        todayIso={todayIso}
        editContact={editContact}
        number={record.number}
        content={shown.content}
        version={
          <>
            <StatusGlyph state={glyph} />
            {versions.length > 1 ? (
              <Choice
                value={String(shown.version)}
                label={String(shown.version)}
                name="Version"
                align="start"
                closeOnPick
                options={versions.map((v) => ({ value: String(v.version), label: `Version ${v.version}, ${sentDay(v)}` }))}
                onChange={(v) => setPicked(Number(v))}
              />
            ) : (
              shown.version
            )}
            <span className="dim">{isSigned ? `accepted ${shortDate(signed.dayIso)}` : `sent ${sentDay(shown)}`}</span>
          </>
        }
        // the newest one's date moves with the days the client waited on us
        untilIso={isSigned ? null : ((shown.version === last.version && row.proposal?.validUntilIso) || shown.validUntilIso)}
        agreed={isSigned ? signed.plan : undefined}
        email={
          <PropRow label="Email">
            {shown.email === "failed" ? (
              <>
                Not sent
                {mayResend && shown.version === last.version && (
                  <button type="button" className="pf-prop-edit" onClick={resend} disabled={resending}>
                    Try again
                  </button>
                )}
              </>
            ) : shown.email === "sent" ? (
              "Sent"
            ) : (
              <span className="dim">Sending</span>
            )}
          </PropRow>
        }
      >
        {isSigned && (
          <section className="pf-side-section pf-side-rows">
            <h3 className="pf-h">Signed</h3>
            <PropRow label="By">{signed.signerName}</PropRow>
            <PropRow label="Company">{signed.company}</PropRow>
            {signed.poNumber && (
              <PropRow label="PO number">
                <span className="mono">{signed.poNumber}</span>
              </PropRow>
            )}
            <PropRow label="Agreed to">
              <span className="mono">{formatRupees(signed.pricePaise)}</span>
              <span className="dim">{signed.plan === "monthly" ? "a month" : "one price"}</span>
            </PropRow>
          </section>
        )}
        {shown.note && (
          <section className="pf-side-section">
            <h3 className="pf-h">Note to {who}</h3>
            <p className="pf-side-text">{shown.note}</p>
          </section>
        )}
        {before && <Since version={before.version} {...compare(before.content, shown.content)} />}
      </Properties>
    </>
  );
}

/** The properties column of A5: what the proposal comes to, how it is paid, and what changed since the last one. */
function Properties({
  row,
  owner,
  todayIso,
  editContact,
  number,
  content,
  version,
  untilIso,
  agreed,
  email,
  children,
}: Shared & { number: string; content: Content; version: ReactNode; untilIso: string | null; /** how they chose to pay, once signed */ agreed?: Plan; email?: ReactNode; children?: ReactNode }) {
  const days = untilIso ? daysBetween(todayIso, untilIso) : 0;
  const amounts = paymentAmounts(content);
  const projects = content.projects.flatMap((slug) => projectBySlug(slug) ?? []);
  return (
    <aside className="pf-peek-col pf-client-side" aria-label="Proposal, properties">
      <div className="pf-peek-props">
        <PropRow label="Number">
          <span className="mono">{number}</span>
        </PropRow>
        <PropRow label="Version">{version}</PropRow>
        {email}
        {untilIso && (
          <PropRow label="Valid until">
            {shortDate(untilIso)}
            <span className="dim">{days < 0 ? "ended" : days === 0 ? "today" : `${days} ${days === 1 ? "day" : "days"}`}</span>
          </PropRow>
        )}
        <PropRow label="Total">
          <span className="mono">{formatRupees(total(content))}</span>
          <span className="dim">{gstWord}</span>
        </PropRow>
        {content.monthly && !agreed && (
          <PropRow label="Or monthly">
            <span className="mono">{formatRupees(content.monthly.pricePaise)}</span>
            <span className="dim">a month</span>
          </PropRow>
        )}
        <PropRow label="Owner">
          {owner ? (
            <>
              <Avatar initials={owner.initials} />
              {owner.name}
            </>
          ) : (
            <span className="dim">Nobody has it</span>
          )}
        </PropRow>
        <PropRow label="Who sees it">
          <button type="button" className="pf-prop-edit" aria-label={`${row.contact.name}, ${row.contact.email ?? "no email"}. Edit contact`} onClick={editContact}>
            {row.contact.name}
            {!row.contact.email && <span className="dim">no email</span>}
          </button>
        </PropRow>
      </div>

      {content.payments.length > 0 && agreed !== "monthly" && (
        <section className="pf-side-section pf-side-rows">
          <h3 className="pf-h">
            Payment schedule <span>{content.payments.map((p) => p.share).join(" / ")}</span>
          </h3>
          {content.payments.map((p, i) => (
            <PropRow key={p.id} label={p.when.trim() || "Untitled"}>
              <span className="mono">{formatRupees(amounts[i] ?? 0)}</span>
              <span className="dim">{i === 0 ? "on signing" : p.aboutIso && shortDate(p.aboutIso)}</span>
            </PropRow>
          ))}
        </section>
      )}

      {projects.length > 0 && (
        <section className="pf-side-section pf-side-rows">
          <h3 className="pf-h">
            Recent projects <span>{projects.length}</span>
          </h3>
          {projects.map((p) => (
            <PropRow key={p.slug} label={p.name}>
              <a className="dim pf-quiet-link" href={`/showcase/${p.slug}`} target="_blank" rel="noreferrer">
                /showcase/{p.slug}
              </a>
            </PropRow>
          ))}
        </section>
      )}
      {children}
    </aside>
  );
}

function Since({ version, changes, also }: { version: number } & ReturnType<typeof compare>) {
  if (changes.length === 0 && also.length === 0) return null;
  return (
    <section className="pf-side-section">
      <h3 className="pf-h">Since version {version}</h3>
      <div>
        {changes.map((c, i) => (
          <ChangeLine key={c.label + i} {...c} />
        ))}
      </div>
      {also.length > 0 && (
        <p className="pf-side-text dim">
          {changes.length > 0 ? "Also reworded: " : "Reworded: "}
          {also.join(", ")}.
        </p>
      )}
    </section>
  );
}
