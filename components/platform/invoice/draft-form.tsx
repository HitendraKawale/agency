"use client";

import { useState } from "react";
import { editInvoiceAction } from "@/app/(platform)/admin/invoices/actions";
import { useAmount } from "@/components/platform/amount-field";
import { Button, IconButton } from "@/components/platform/button";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, TextArea } from "@/components/platform/primitives";
import { MAX_INVOICE_NOTE } from "@/lib/invoices/details";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { formatRupees } from "@/lib/platform/format";
import { notSaved } from "@/lib/server/saved";

type Line = { key: number; description: string; amountPaise: number | null };
const MAX_LINES = 8;

function LineRow({ line, fixed, onChange, onRemove }: { line: Line; fixed: boolean; onChange: (patch: Partial<Line>) => void; onRemove?: () => void }) {
  const { value, onChange: type, onBlur } = useAmount(line.amountPaise, (amountPaise) => onChange({ amountPaise }), true);
  return (
    <li>
      <Field label="Line" inputMode="text" maxLength={200} autoComplete="off" value={line.description} onChange={(description) => onChange({ description })} />
      <div className="pf-amount" onBlur={onBlur}>
        <Field label="Amount" disabled={fixed} autoComplete="off" value={value} onChange={type} />
      </div>
      {onRemove && <IconButton icon="close" label="Remove line" onClick={onRemove} />}
    </li>
  );
}

/**
 * Edit a draft: its lines, the note under them, the purchase order and the days to pay. One for a payment in the proposal
 * keeps the amount they signed, so only its words change. Mount it with a new `key` each time it opens.
 */
export function DraftForm({ invoice, open, onOpenChange }: { invoice: InvoiceRecord; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { facts, paymentId } = invoice;
  const [lines, setLines] = useState<Line[]>(() => facts.lines.map((l, key) => ({ key, ...l })));
  const [note, setNote] = useState(facts.note);
  const [poNumber, setPo] = useState(facts.to.poNumber);
  const [days, setDays] = useState(String(invoice.dueDays));
  const [error, setError] = useState<string | null>(null);
  const patch = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const totalPaise = lines.reduce((sum, l) => sum + (l.amountPaise ?? 0), 0);

  const save = async () => {
    if (lines.some((l) => !l.description.trim() || !l.amountPaise)) return notSaved("Every line needs words and an amount.");
    if (!/^\d{1,2}$/.test(days.trim()) || Number(days) > 90) return notSaved("Due after 0 to 90 days.");
    return editInvoiceAction({ invoiceId: invoice.id, rev: invoice.rev, lines: lines.map(({ description, amountPaise }) => ({ description, amountPaise })), note, poNumber, dueDays: Number(days) });
  };

  return (
    <FormDialog title="Edit draft" subtitle={invoice.project.clientName} open={open} onOpenChange={onOpenChange} submit="Save" onSubmit={save} error={error} onError={setError} foot={paymentId ? "The amount is the one they signed." : formatRupees(totalPaise)}>
      <ul className="pf-form-lines pf-form-wide" data-many={lines.length > 1 ? "" : undefined}>
        {lines.map((l) => (
          <LineRow key={l.key} line={l} fixed={paymentId !== null} onChange={(p) => patch(l.key, p)} onRemove={lines.length > 1 ? () => setLines((ls) => ls.filter((x) => x.key !== l.key)) : undefined} />
        ))}
        {!paymentId && lines.length < MAX_LINES && (
          <li>
            <Button tone="ghost" onClick={() => setLines((ls) => [...ls, { key: Math.max(...ls.map((l) => l.key)) + 1, description: "", amountPaise: null }])}>
              Add a line
            </Button>
          </li>
        )}
      </ul>
      <TextArea label="Note" maxLength={MAX_INVOICE_NOTE} value={note} onChange={setNote} />
      <Field label="Purchase order" unit="Optional" inputMode="text" maxLength={60} autoComplete="off" value={poNumber} onChange={setPo} />
      <Field label="Due after" unit="days" inputMode="numeric" maxLength={2} autoComplete="off" value={days} onChange={(v) => setDays(v.replace(/\D/g, ""))} />
    </FormDialog>
  );
}
