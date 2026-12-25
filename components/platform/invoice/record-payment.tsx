"use client";

import { useMay } from "@/components/platform/access";
import { useState } from "react";
import { recordPaymentAction, removePaymentAction } from "@/app/(platform)/admin/invoices/actions";
import { AmountField, DateField } from "@/components/platform/amount-field";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, PropRow } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { Toggle } from "@/components/platform/toggle";
import { nameOf, type InvoiceRecord } from "@/lib/invoices/record";
import { owed, paymentMethods, tdsLabel, tdsLeft, type PaymentMethod } from "@/lib/invoices/status";
import { formatRupees } from "@/lib/platform/format";
import { notSaved } from "@/lib/server/saved";

/**
 * Record payment (P): what reached the bank and the TDS they held back, which together can't be more than is owed. It
 * starts from the invoice paid in full. The receipt goes 10 seconds later, so Undo can stop it. `later` is what the
 * proposal still has to come. Mount it with a new `key` each time it opens.
 */
export function RecordPayment({ invoice, todayIso, later, open, onOpenChange }: { invoice: InvoiceRecord; todayIso: string; later?: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const owedPaise = owed(invoice);
  const expected = tdsLeft(invoice) ?? 0;
  const [receivedPaise, setReceived] = useState<number | null>(owedPaise - expected);
  const [tdsPaise, setTds] = useState<number | null>(expected || null);
  const [receivedOn, setDay] = useState<string | null>(todayIso);
  const [method, setMethod] = useState<PaymentMethod>("NEFT");
  const [reference, setReference] = useState("");
  // it goes to the client, so it takes being allowed to write to them
  const maySend = useMay("clients");
  const [receipt, setReceipt] = useState(maySend);
  const [error, setError] = useState<string | null>(null);
  const settles = (receivedPaise ?? 0) + (tdsPaise ?? 0);
  const leftPaise = owedPaise - settles;
  const name = nameOf(invoice);

  const undo = (paymentId: number) =>
    void removePaymentAction({ paymentId, undo: true })
      .catch(() => notSaved())
      .then((result) => toast(result.ok ? "Payment taken off" : result.message, { about: result.ok ? name : undefined }));

  const save = async () => {
    if (settles === 0) return notSaved("Type what came in.");
    if (leftPaise < 0) return notSaved(`That is ${formatRupees(-leftPaise)} more than is owed.`);
    if (!receivedOn || receivedOn > todayIso) return notSaved("The date it came in can't be ahead of today.");
    return recordPaymentAction({ invoiceId: invoice.id, owedPaise, receipt, paid: { receivedPaise: receivedPaise ?? 0, tdsPaise: tdsPaise ?? 0, receivedOn, method, reference } });
  };

  return (
    <FormDialog
      title="Record payment"
      subtitle={`${invoice.project.clientName}, ${name}, ${invoice.title}`}
      open={open}
      onOpenChange={onOpenChange}
      submit="Record payment"
      onSubmit={save}
      onSaved={({ paymentId }) => toast(leftPaise === 0 ? "Paid in full" : "Payment recorded", { about: name, undo: () => undo(paymentId), ms: receipt ? 10_000 : undefined })}
      error={error}
      onError={setError}
      foot={later}
    >
      <AmountField label="Received in the bank" exact paise={receivedPaise} onChange={setReceived} />
      <AmountField label="TDS held back" exact paise={tdsPaise} onChange={setTds} />
      <DateField label="Date" iso={receivedOn} required onChange={setDay} />
      <div className="fd" data-pf="Field">
        <span className="fdl">Method</span>
        <span>
          <Choice name="Method" align="start" closeOnPick value={method} label={method} options={paymentMethods.map((m) => ({ value: m, label: m }))} onChange={(v) => setMethod(paymentMethods.find((m) => m === v) ?? method)} />
        </span>
      </div>
      <div className="pf-form-wide">
        <Field label="Reference" unit="Optional" inputMode="text" maxLength={60} autoComplete="off" value={reference} onChange={setReference} />
      </div>
      <div className="pf-form-wide pf-money-figs">
        <PropRow label="Billed">
          <span className="mono">{formatRupees(invoice.totalPaise)}</span>
          {owedPaise !== invoice.totalPaise && <span className="dim">{formatRupees(owedPaise)} still owed</span>}
        </PropRow>
        <PropRow label="TDS">
          {invoice.tdsPct === null ? "Not set" : tdsLabel(invoice.tdsPct)}
          {expected > 0 && <span className="dim">{formatRupees(expected)} expected</span>}
        </PropRow>
        <PropRow label="Settles">
          <StatusGlyph state={leftPaise === 0 ? "paid" : "active"} />
          {leftPaise === 0 ? `${name} in full` : leftPaise > 0 ? `${name} in part` : `${formatRupees(-leftPaise)} too much`}
          {leftPaise > 0 && <span className="dim">{formatRupees(leftPaise)} left</span>}
        </PropRow>
        <PropRow label="Receipt">
          {maySend && <Toggle on={receipt} onChange={setReceipt} label="Email them a receipt" />}
          <span className="dim">{receipt ? "Emailed to them" : "Not sent"}</span>
        </PropRow>
      </div>
    </FormDialog>
  );
}
