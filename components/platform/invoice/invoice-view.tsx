"use client";

import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { deleteInvoiceAction, issueInvoiceAction, remindInvoiceAction, removePaymentAction, resendInvoiceAction } from "@/app/(platform)/admin/invoices/actions";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { FormDialog } from "@/components/platform/form-dialog";
import { Icon } from "@/components/platform/icon";
import { ActivityItem, PropRow } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { stillToCome, type Billable } from "@/lib/invoices/billable";
import { daysLate, stateGlyph } from "@/lib/invoices/list";
import type { Billing } from "@/lib/invoices/load";
import { nameOf, type EmailState, type InvoiceRecord, type PaymentRecord } from "@/lib/invoices/record";
import { missingFrom, type Missing } from "@/lib/invoices/sheet";
import { isUnpaid, owed, stateLabel, tdsLabel, tdsLeft } from "@/lib/invoices/status";
import type { Command } from "@/lib/platform/commands";
import { agoLabel, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { activityKey, type ActivityEntry } from "@/lib/platform/pipeline";
import { notSaved } from "@/lib/server/saved";
import { CreditForm } from "./credit-form";
import { DraftForm } from "./draft-form";
import { PayerForm } from "./payer-form";
import { RecordPayment } from "./record-payment";
import { Sheet } from "./sheet";

type Props = {
  invoice: InvoiceRecord;
  /** the project's other invoices, newest first, and what its proposal still has to come */
  others: InvoiceRecord[];
  billables: Billable[];
  /** the payment it bills, "30% at design sign-off"; null for one that was typed */
  bills: string | null;
  activity: ActivityEntry[];
  billing: Billing;
  businessRev: number;
  next: { invoice: string; credit: string };
  todayIso: string;
  /** false on the fixtures, which can only be read; `pdfHref` keeps their pinned day */
  live: boolean;
  pdfHref: string;
  /** what it cost us outside and who earns on it, once it is issued */
  outside?: ReactNode;
};

type Form = "edit" | "payer" | "payment" | "credit" | "delete";

/**
 * One invoice (A8): the sheet as the client gets it, and beside it who it is for, what it comes to and what has happened.
 * A draft is edited (E) and issued from here; an issued one takes payments (P) and credit notes.
 */
export function InvoiceView({ invoice: i, others, billables, bills, activity, billing, businessRev, next, todayIso, live, pdfHref, outside }: Props) {
  const draft = i.number === null;
  const credit = i.kind === "credit";
  const unpaid = isUnpaid(i.state);
  const { facts, project } = i;
  const missing = draft ? missingFrom(facts) : [];
  useRefresh(live && (i.email === "sending" || i.payments.some((p) => p.receipt === "sending")));

  // each form is mounted anew when it opens, so it starts from what is saved
  const [form, setForm] = useState<{ which: Form | null; open: boolean; key: number }>({ which: null, open: false, key: 0 });
  const openForm = (which: Form) => setForm((f) => ({ which, open: true, key: f.key + 1 }));
  const formProps = { open: form.open, onOpenChange: (open: boolean) => setForm((f) => ({ ...f, open })) };
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const router = useRouter();
  const deleted = () => {
    router.replace("/admin/invoices");
    router.refresh();
    toast("Draft deleted", { about: project.clientName });
  };

  const [issuing, setIssuing] = useState(false);
  const canEdit = live && draft;
  const canPay = live && unpaid;
  // issuing, a credit note and sending again all email the client
  const maySend = useMay("clients");
  const admin = useMay("people");
  const last = i.reminders?.findLast((r) => r.email !== "failed");
  const canRemind = live && maySend && i.state === "overdue" && last?.onIso !== todayIso;
  const { remind, reminding } = useRemind(i);
  const press = (which: Form) => (e: KeyboardEvent) => {
    // the key that opens the form must not land in it
    e.preventDefault();
    openForm(which);
  };
  useKey("e", press("edit"), [], canEdit);
  useKey("p", press("payment"), [], canPay);

  const commands = useMemo(() => {
    const group = i.number ?? `Draft for ${project.clientName}`;
    const page = (id: string, label: string, name: "invoice" | "file" | "user" | "check" | "close", keys?: string[]): Command => ({ id: `page-${id}`, group, label, lead: { kind: "icon", name }, keys, run: { kind: "page", id } });
    const list: Command[] = [];
    if (canPay) list.push(page("payment", "Record payment", "check", ["P"]));
    if (canRemind) list.push(page("remind", "Send reminder", "invoice"));
    if (canEdit && maySend) list.push(page("issue", "Issue invoice", "check"));
    if (canEdit) list.push(page("edit", "Edit draft", "file", ["E"]));
    list.push({ id: "page-pdf", group, label: draft ? "Preview PDF" : "Download PDF", lead: { kind: "icon", name: "file" }, run: { kind: "open", href: pdfHref } });
    if (live && !credit) list.push(page("payer", "Who pays", "user"));
    if (canPay && maySend) list.push(page("credit", "Credit note", "invoice"));
    if (canEdit) list.push(page("delete", "Delete draft", "close"));
    return { group, commands: list, hides: [`invoice-${i.id}`] };
  }, [i.id, i.number, project.clientName, canPay, canEdit, canRemind, maySend, draft, credit, live, pdfHref]);
  useRegisterPageCommands(commands, (id) => {
    if (id === "issue") setIssuing(true);
    else if (id === "remind") remind();
    else if (id === "edit" || id === "payer" || id === "payment" || id === "credit" || id === "delete") openForm(id);
  });

  const fix = (m: Missing) =>
    m.where === "business" ? (
      admin ? (
        <ButtonLink tone="ghost" href="/admin/settings/business">
          Settings
        </ButtonLink>
      ) : (
        <span className="dim">An admin can</span>
      )
    ) : (
      <Button tone="ghost" onClick={() => openForm(m.where === "billing" ? "payer" : "edit")}>
        {m.where === "billing" ? "Who pays" : "Edit"}
      </Button>
    );

  const expected = tdsLeft(i);
  const paidPaise = i.receivedPaise + i.tdsPaise;

  return (
    <div className="pf-client pf-invoice">
      <section className="pf-page">
        <header className="pf-head">
          <Link href="/admin/invoices" className="pf-crumb">
            Invoices
          </Link>
          <span className="pf-crumb-sep">
            <Icon name="chevron" />
          </span>
          <h1>{nameOf(i)}</h1>
        </header>
        <div className="pf-invoice-body">
          <Sheet facts={facts} />
        </div>
      </section>

      <aside className="pf-peek-col pf-client-side" aria-label={`${nameOf(i)}, properties`}>
        <div className="pf-peek-top">
          <StatusGlyph state={stateGlyph[i.state]} />
          {credit ? "Credit note" : stateLabel[i.state]}
          <span className="pf-grow" />
          <ButtonLink tone="ghost" href={pdfHref} target="_blank" prefetch={false}>
            {draft ? "Preview PDF" : "PDF"}
          </ButtonLink>
          {live && (
            <Menu.Root>
              <Menu.Trigger render={<IconButton icon="more" label="More" />} />
              <Menu.Portal>
                <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
                  <Menu.Popup className="pf-pop pop pop-menu">
                    {canEdit && <Item onClick={() => openForm("edit")}>Edit draft</Item>}
                    {!credit && <Item onClick={() => openForm("payer")}>Who pays</Item>}
                    {canRemind && <Item onClick={remind}>Send reminder</Item>}
                    {canPay && maySend && <Item onClick={() => openForm("credit")}>Credit note</Item>}
                    <Menu.LinkItem className="menu-item" href={`/admin/clients/${project.id}?tab=money`}>
                      <span className="grow">Open client</span>
                    </Menu.LinkItem>
                    {canEdit && <Item onClick={() => openForm("delete")}>Delete draft</Item>}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          )}
          {canEdit && maySend && <Issue invoice={i} seen={{ rev: i.rev, businessRev, billingRev: billing.rev, number: next.invoice }} ready={missing.length === 0} open={issuing} onOpenChange={setIssuing} />}
          {canPay && (
            <Button tone="primary" hint="P" onClick={() => openForm("payment")} aria-keyshortcuts="P">
              Record payment
            </Button>
          )}
        </div>

        {canEdit && missing.length > 0 && (
          <section className="pf-side-section pf-side-rows">
            <h3 className="pf-h">Before it can go</h3>
            {missing.map((m) => (
              <div key={m.text} className="pf-invoice-row">
                <StatusGlyph state="waiting" />
                <span className="pf-grow">{m.text}</span>
                {fix(m)}
              </div>
            ))}
          </section>
        )}

        <div className="pf-peek-props">
          <PropRow label="Client">
            <Link href={`/admin/clients/${project.id}`} className="pf-quiet-link">
              {project.clientName}
            </Link>
          </PropRow>
          <PropRow label={draft ? "Send to" : "Billed to"}>{facts.to.email || <span className="dim">No address yet</span>}</PropRow>
          {!draft && <EmailRow state={i.email} resend={live && maySend ? { invoiceId: i.id } : undefined} />}
          {facts.to.poNumber && (
            <PropRow label="PO">
              <span className="mono">{facts.to.poNumber}</span>
            </PropRow>
          )}
          {facts.from.vendorCode && (
            <PropRow label="Vendor code">
              <span className="mono">{facts.from.vendorCode}</span>
            </PropRow>
          )}
          {i.against ? (
            <PropRow label="Against">
              <Link href={`/admin/invoices/${i.against.id}`} className="pf-quiet-link">
                {i.against.number}
              </Link>
            </PropRow>
          ) : (
            <PropRow label="Bills">{bills ?? i.title}</PropRow>
          )}
          <PropRow label="Amount">
            <span className="mono">{formatRupees(i.totalPaise)}</span>
          </PropRow>
          {i.creditedPaise > 0 && (
            <PropRow label="Credited">
              <span className="mono">{formatRupees(i.creditedPaise)}</span>
            </PropRow>
          )}
          {paidPaise > 0 && (
            <PropRow label="Paid">
              <span className="mono">{formatRupees(paidPaise)}</span>
              {i.tdsPaise > 0 && <span className="dim">{formatRupees(i.tdsPaise)} of it TDS</span>}
            </PropRow>
          )}
          {unpaid && owed(i) !== i.totalPaise && (
            <PropRow label="Left to pay">
              <span className="mono">{formatRupees(owed(i))}</span>
            </PropRow>
          )}
          {!credit && facts.dueIso && (
            <PropRow label="Due date">
              {shortDate(facts.dueIso)}
              <span className="dim">{i.state === "overdue" ? daysLate(i, todayIso) : i.dueDays === 0 ? "the day it is issued" : `${i.dueDays} ${i.dueDays === 1 ? "day" : "days"} after issue`}</span>
            </PropRow>
          )}
          {unpaid && (last || canRemind) && (
            <PropRow label="Reminded">
              {last ? agoLabel(last.onIso, todayIso) : <span className="dim">Not yet</span>}
              {canRemind && (
                <button type="button" className="pf-prop-edit" onClick={remind} disabled={reminding}>
                  Send reminder
                </button>
              )}
            </PropRow>
          )}
          {(draft || unpaid) && (
            <PropRow label="TDS expected">
              {expected === null ? (
                live ? (
                  <button type="button" className="pf-prop-edit" onClick={() => openForm("payer")}>
                    Not set
                  </button>
                ) : (
                  "Not set"
                )
              ) : expected === 0 ? (
                "None"
              ) : (
                <>
                  <span className="mono">{formatRupees(expected)}</span>
                  <span className="dim">
                    {tdsLabel(i.tdsPct)}, bank gets {formatRupees(owed(i) - expected)}
                  </span>
                </>
              )}
            </PropRow>
          )}
          <PropRow label="GST">
            {facts.tax.length > 0 ? (
              facts.tax.map((t) => t.label).join(" and ")
            ) : (
              <>
                Not registered <span className="dim">no GST charged</span>
              </>
            )}
          </PropRow>
        </div>

        {i.payments.length > 0 && (
          <section className="pf-side-section pf-side-rows">
            <h3 className="pf-h">Payments</h3>
            {i.payments.map((p) => (
              <Payment key={p.id} payment={p} invoiceId={i.id} live={live} maySend={maySend} />
            ))}
          </section>
        )}

        {outside}

        {(others.length > 0 || billables.length > 0) && (
          <section className="pf-side-section pf-side-rows">
            <h3 className="pf-h">On this project</h3>
            {others.map((o) => (
              <Link key={o.id} href={`/admin/invoices/${o.id}`} className="pf-invoice-row">
                <StatusGlyph state={stateGlyph[o.state]} />
                <span>{nameOf(o)}</span>
                <span className="dim">{o.kind === "credit" ? `against ${o.against?.number}` : o.title}</span>
                <span className="mono">{formatRupees(o.totalPaise)}</span>
              </Link>
            ))}
            {billables.map((b) => (
              <div key={b.paymentId} className="pf-invoice-row" data-later="">
                <StatusGlyph state="draft" />
                <span className="dim">{b.label}</span>
                <span className="mono">{formatRupees(b.amountPaise)}</span>
              </div>
            ))}
          </section>
        )}

        <section className="pf-side-section">
          <h3 className="pf-h">Activity</h3>
          <ol className="pf-feed">
            {activity.map((a, n) => (
              <ActivityItem key={activityKey(a, n)} initials={a.initials} action={a.text} when={agoLabel(a.whenIso, todayIso)} />
            ))}
          </ol>
        </section>
      </aside>

      {form.which === "edit" && <DraftForm key={form.key} invoice={i} {...formProps} />}
      {form.which === "payer" && <PayerForm key={form.key} projectId={project.id} clientName={project.clientName} contactEmail={project.contactEmail} billing={billing} {...formProps} />}
      {form.which === "payment" && <RecordPayment key={form.key} invoice={i} todayIso={todayIso} later={stillToCome(billables)} {...formProps} />}
      {form.which === "credit" && <CreditForm key={form.key} invoice={i} number={next.credit} to={billing.details.email || project.contactEmail} {...formProps} />}
      {form.which === "delete" && (
        <FormDialog key={form.key} title="Delete this draft?" subtitle={`${project.clientName}, ${formatRupees(i.totalPaise)}, ${i.title}`} {...formProps} submit="Delete draft" onSubmit={() => deleteInvoiceAction({ invoiceId: i.id })} onSaved={deleted} error={deleteError} onError={setDeleteError}>
          <p className="pf-form-note">Nothing has been sent. New invoice makes it again.</p>
        </FormDialog>
      )}
    </div>
  );
}

function Item({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Menu.Item className="menu-item" onClick={onClick}>
      <span className="grow">{children}</span>
    </Menu.Item>
  );
}

/** Issue, which asks first: it is the one thing here that can't be taken back. */
function Issue({ invoice: i, seen, ready, open, onOpenChange }: { invoice: InvoiceRecord; seen: { rev: number; businessRev: number; billingRev: number; number: string }; ready: boolean; open: boolean; onOpenChange: (open: boolean) => void }) {
  const go = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, start] = useTransition();
  const to = i.facts.to.email;
  const copied = i.project.contactEmail && i.project.contactEmail.toLowerCase() !== to.toLowerCase() ? `, with a copy to ${i.project.contactEmail},` : "";
  const issue = () =>
    start(async () => {
      setError(null);
      const result = await issueInvoiceAction({ invoiceId: i.id, seen }).catch(() => notSaved("Didn't issue it. Try again."));
      if (!result.ok) return setError(result.message);
      onOpenChange(false);
      toast(`Issued ${result.number}`, { about: `Sending it to ${to}` });
    });
  return (
    <Popover.Root
      open={open && ready}
      onOpenChange={(o) => {
        setError(null);
        onOpenChange(o);
      }}
    >
      <Popover.Trigger
        render={
          <Button tone="primary" disabled={!ready}>
            Issue
          </Button>
        }
      />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={8} collisionPadding={8} {...pfPortal}>
          <Popover.Popup className="pf-pop pop pf-issue" initialFocus={go}>
            <Popover.Title>Issue {seen.number}?</Popover.Title>
            <Popover.Description>
              This emails the PDF to {to}
              {copied} and fixes the number. Issuing cannot be undone. A correction needs a credit note.
            </Popover.Description>
            {error && <p role="alert">{error}</p>}
            <div>
              <Popover.Close render={<Button tone="ghost">Cancel</Button>} />
              <Button ref={go} tone="primary" hint="↵" onClick={issue} disabled={sending}>
                Issue and send
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

const useResend = (ask: { invoiceId: number; paymentId?: number }) => {
  const [resending, start] = useTransition();
  const resend = () =>
    start(async () => {
      const result = await resendInvoiceAction(ask).catch(() => notSaved("Didn't send. Try again."));
      if (!result.ok) toast(result.message);
    });
  return { resend, resending };
};

/** Less than the server's 10 seconds, so a press on Undo still gets there in time. */
const UNDO_FOR_MS = 8000;

/** Tell the client an overdue invoice is unpaid, with Undo until the email goes. */
function useRemind(i: InvoiceRecord) {
  const [reminding, start] = useTransition();
  const about = i.number ?? undefined;
  const send = (undo: boolean) => () =>
    start(async () => {
      const result = await remindInvoiceAction({ invoiceId: i.id, undo }).catch(() => notSaved("Didn't send. Try again."));
      if (!result.ok) return toast(result.message, { about });
      if (undo) return toast("Taken back", { about });
      toast(`Reminding ${firstName(i.project.contactName)}`, { about, undo: send(true), ms: UNDO_FOR_MS });
    });
  return { remind: send(false), reminding };
}

const emailWord: Record<EmailState, string> = { sending: "Sending", sent: "Sent", failed: "Not sent" };

function EmailRow({ state, resend: ask }: { state: EmailState | null; resend?: { invoiceId: number } }) {
  const { resend, resending } = useResend(ask ?? { invoiceId: 0 });
  if (!state) return null;
  return (
    <PropRow label="Email">
      {state === "sending" ? <span className="dim">{emailWord.sending}</span> : emailWord[state]}
      {state === "failed" && ask && (
        <button type="button" className="pf-prop-edit" onClick={resend} disabled={resending}>
          Try again
        </button>
      )}
    </PropRow>
  );
}

function Payment({ payment: p, invoiceId, live, maySend }: { payment: PaymentRecord; invoiceId: number; live: boolean; maySend: boolean }) {
  const { resend, resending } = useResend({ invoiceId, paymentId: p.id });
  const [removing, start] = useTransition();
  const remove = () =>
    start(async () => {
      const result = await removePaymentAction({ paymentId: p.id, undo: false }).catch(() => notSaved("Didn't remove it. Try again."));
      if (!result.ok) toast(result.message);
    });
  const facts = [p.method, p.reference, p.tdsPaise > 0 && `${formatRupees(p.tdsPaise)} TDS`].filter(Boolean).join(", ");
  return (
    <div className="pf-invoice-pay">
      <p>
        <span className="mono">{formatRupees(p.receivedPaise)}</span>
        <span className="dim">on {shortDate(p.onIso)}</span>
        <span className="pf-grow" />
        {live && (
          <Button tone="ghost" onClick={remove} disabled={removing} aria-label={`Remove the payment of ${formatRupees(p.receivedPaise)}`}>
            Remove
          </Button>
        )}
      </p>
      <p className="dim">
        {facts}
        {p.receipt === "failed" ? ". The receipt didn't send." : p.receipt === "sending" ? ". Sending the receipt" : p.receipt === "sent" ? ". Receipt sent" : ""}
        {p.receipt === "failed" && live && maySend && (
          <button type="button" className="pf-prop-edit" onClick={resend} disabled={resending}>
            Try again
          </button>
        )}
      </p>
    </div>
  );
}
