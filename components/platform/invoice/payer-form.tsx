"use client";

import { useState } from "react";
import { saveBillingAction } from "@/app/(platform)/admin/invoices/actions";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, TextArea } from "@/components/platform/primitives";
import { tidyBilling, wrongBilling } from "@/lib/invoices/details";
import type { Billing } from "@/lib/invoices/load";
import { tdsLabel, tdsRates } from "@/lib/invoices/status";
import { notSaved } from "@/lib/server/saved";

/**
 * Who pays: what a client's invoices say about them, where they go, and the TDS they hold back. It is the client's, so
 * their other projects' drafts change with it; an issued invoice keeps what it says. Mount it with a new `key` each time
 * it opens, so it starts from what is saved.
 */
export function PayerForm({ projectId, clientName, contactEmail, billing, open, onOpenChange }: { projectId: string; clientName: string; contactEmail: string; billing: Billing; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [details, setDetails] = useState(billing.details);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof details>) => setDetails((d) => ({ ...d, ...patch }));
  const save = async () => {
    const tidy = tidyBilling(details);
    const [wrong] = Object.values(wrongBilling(tidy));
    return wrong ? notSaved(`${wrong}.`) : saveBillingAction({ projectId, rev: billing.rev, details: tidy });
  };
  return (
    <FormDialog title="Who pays" subtitle={clientName} open={open} onOpenChange={onOpenChange} submit="Save" onSubmit={save} error={error} onError={setError}>
      <div className="pf-form-wide">
        <Field label="Name on the invoice" inputMode="text" maxLength={120} autoComplete="off" value={details.name} onChange={(name) => set({ name })} />
      </div>
      <TextArea label="Address" maxLength={300} value={details.address} onChange={(address) => set({ address })} />
      <Field label="Email invoices to" type="email" inputMode="email" maxLength={120} autoComplete="off" value={details.email} onChange={(email) => set({ email })} />
      <Field label="GSTIN" unit="Optional" inputMode="text" maxLength={20} autoComplete="off" value={details.gstin} onChange={(gstin) => set({ gstin })} />
      <Field label="Vendor code" unit="Optional" inputMode="text" maxLength={40} autoComplete="off" value={details.vendorCode} onChange={(vendorCode) => set({ vendorCode })} />
      <div className="fd" data-pf="Field">
        <span className="fdl">TDS they deduct</span>
        <span>
          <Choice
            name="TDS they deduct"
            align="start"
            closeOnPick
            value={String(details.tdsPct)}
            label={tdsLabel(details.tdsPct)}
            options={tdsRates.map((r) => ({ value: String(r), label: tdsLabel(r) }))}
            onChange={(v) => set({ tdsPct: tdsRates.find((r) => String(r) === v) ?? null })}
          />
        </span>
      </div>
      {!details.email.trim() && contactEmail && <p className="pf-form-note">With no address here, invoices go to {contactEmail}.</p>}
    </FormDialog>
  );
}
