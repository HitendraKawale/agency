"use client";

import { useState, useTransition } from "react";
import { saveBusinessAction } from "@/app/(platform)/admin/settings/business";
import { Button } from "@/components/platform/button";
import { Field, PropRow, TextArea } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { tidyBusiness, wrongBusiness, type BusinessDetails } from "@/lib/invoices/details";
import type { BusinessData } from "@/lib/server/invoices";
import { yearLabel } from "@/lib/invoices/number";

const labels: Record<keyof BusinessDetails, string> = {
  legalName: "Legal name",
  tradingAs: "Trading as",
  address: "Address",
  phone: "Phone",
  email: "Billing email",
  accountName: "Account holder",
  bank: "Bank",
  account: "Account number",
  ifsc: "IFSC",
  upi: "UPI",
  dueDays: "Invoice due after",
};
const NEXT = "Next invoice number";
const digits = (s: string, most: number) => s.replace(/\D/g, "").slice(0, most);

/**
 * What every invoice says about us and where it asks to be paid (A18, Business). An edit is kept on top of what is saved,
 * so if someone else saves first, theirs shows and yours stays. Drafts follow a change; issued invoices keep their text.
 */
export function BusinessSettings({ business: { details: stored, rev, next, start, year, startable } }: { business: BusinessData }) {
  const [edits, setEdits] = useState<Partial<BusinessDetails>>({});
  const [seq, setSeq] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const d = { ...stored, ...edits };
  const servedSeq = String(start.year === year ? start.seq : 1);

  const changed = (Object.keys(edits) as (keyof BusinessDetails)[]).filter((k) => d[k] !== stored[k]).map((k) => labels[k]);
  if (startable && seq !== null && seq !== servedSeq) changed.push(NEXT);

  const set = (patch: Partial<BusinessDetails>) => {
    setError(null);
    setEdits((e) => ({ ...e, ...patch }));
  };
  const discard = () => {
    setEdits({});
    setSeq(null);
    setError(null);
  };
  const save = () =>
    startSaving(async () => {
      const details = tidyBusiness(d);
      const [wrong] = Object.values(wrongBusiness(details));
      if (wrong) return setError(`${wrong}.`);
      if (startable && seq !== null && !Number(seq)) return setError(`${NEXT} starts at 1.`);
      const result = await saveBusinessAction({ rev, details, nextSeq: startable && seq !== null ? Number(seq) : null }).catch(() => null);
      if (!result?.ok) return setError(result?.message ?? "Didn't save. Try again.");
      // with the page's own new values, so the old ones don't show in between
      startSaving(discard);
      toast("Business details saved");
    });

  const text = (key: Exclude<keyof BusinessDetails, "address" | "dueDays">, maxLength: number, input: { type?: "email"; inputMode?: "email" | "numeric" } = {}) => (
    <Field label={labels[key]} inputMode="text" autoComplete="off" maxLength={maxLength} value={d[key]} onChange={(v) => set({ [key]: v })} {...input} />
  );

  return (
    <form
      className="pf-biz"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!saving) save();
      }}
    >
      <section aria-label="Issuer">
        <h3 className="pf-h">Issuer</h3>
        <div className="pf-biz-grid">
          {text("legalName", 120)}
          {text("tradingAs", 60)}
          <TextArea label={labels.address} maxLength={300} value={d.address} onChange={(address) => set({ address })} />
          {text("phone", 30)}
          {text("email", 120, { type: "email", inputMode: "email" })}
        </div>
        <PropRow label="GST">
          Not registered <span className="dim">no GST charged</span>
        </PropRow>
      </section>

      <section aria-label="Bank and UPI">
        <h3 className="pf-h">Bank and UPI</h3>
        <div className="pf-biz-grid">
          {text("accountName", 120)}
          {text("bank", 80)}
          {text("account", 30, { inputMode: "numeric" })}
          {text("ifsc", 14)}
          {text("upi", 80)}
        </div>
      </section>

      <section aria-label="Numbering and due date">
        <h3 className="pf-h">Numbering and due date</h3>
        <div className="pf-biz-grid">
          <Field label={labels.dueDays} unit="days" inputMode="numeric" autoComplete="off" value={String(d.dueDays)} onChange={(v) => set({ dueDays: Math.min(90, Number(digits(v, 2))) })} />
          {startable && <Field label={NEXT} inputMode="numeric" autoComplete="off" value={seq ?? servedSeq} onChange={(v) => (setError(null), setSeq(digits(v, 4)))} />}
        </div>
        {startable && <p className="pf-form-note">If you issued invoices by hand in {yearLabel(year)}, start after the last one. This can&apos;t change once the first is issued here.</p>}
        <PropRow label="Invoices">
          <span className="mono">{next.invoice}</span> <span className="dim">next, and 001 again on 1 April</span>
        </PropRow>
        <PropRow label="Credit notes">
          <span className="mono">{next.credit}</span> <span className="dim">next</span>
        </PropRow>
      </section>

      <div className="pf-biz-foot">
        <p role="alert">{error ?? <span className="dim">{changed.length > 2 ? `${changed.length} fields changed` : changed.length ? `${changed.join(" and ")} changed` : ""}</span>}</p>
        <Button tone="ghost" onClick={discard} disabled={!changed.length || saving}>
          Discard
        </Button>
        <Button type="submit" tone="primary" disabled={!changed.length || saving}>
          Save changes
        </Button>
      </div>
    </form>
  );
}
