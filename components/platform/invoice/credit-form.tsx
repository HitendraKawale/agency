"use client";

import { useState } from "react";
import { creditInvoiceAction } from "@/app/(platform)/admin/invoices/actions";
import { AmountField } from "@/components/platform/amount-field";
import { FormDialog } from "@/components/platform/form-dialog";
import { TextArea } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { MAX_REASON } from "@/lib/invoices/details";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { owed } from "@/lib/invoices/status";
import { formatRupees } from "@/lib/platform/format";
import { notSaved } from "@/lib/server/saved";

/**
 * A credit note against an issued invoice: some or all of what is still unpaid, and why. It is issued and emailed as soon
 * as it is submitted, and can't be taken back. `number` is the one it will get, and `to` where their invoices go now, which
 * may not be the address this invoice says. Mount it with a new `key` each time.
 */
export function CreditForm({ invoice, number, to, open, onOpenChange }: { invoice: InvoiceRecord; number: string; to: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const owedPaise = owed(invoice);
  const [amountPaise, setAmount] = useState<number | null>(owedPaise);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!amountPaise) return notSaved("Type the amount to credit.");
    if (amountPaise > owedPaise) return notSaved(`Only ${formatRupees(owedPaise)} of it is unpaid.`);
    if (!reason.trim()) return notSaved("Say why. The client reads it.");
    return creditInvoiceAction({ invoiceId: invoice.id, amountPaise, reason, seen: { number, owedPaise } });
  };
  return (
    <FormDialog
      title="Credit note"
      subtitle={`${number}, against ${invoice.number}`}
      open={open}
      onOpenChange={onOpenChange}
      submit="Issue and send"
      onSubmit={save}
      onSaved={(result) => toast(`Issued ${result.number}`, { about: `Sending it to ${to}` })}
      error={error}
      onError={setError}
      foot={`${formatRupees(Math.max(0, owedPaise - (amountPaise ?? 0)))} left to pay`}
    >
      <AmountField label="Amount" exact paise={amountPaise} onChange={setAmount} />
      <TextArea label="Reason" maxLength={MAX_REASON} value={reason} onChange={setReason} />
      <p className="pf-form-note">This emails the PDF to {to}. It can&apos;t be undone.</p>
    </FormDialog>
  );
}
