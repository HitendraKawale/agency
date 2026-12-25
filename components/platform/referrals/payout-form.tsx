"use client";

import Link from "next/link";
import { useState } from "react";
import { recordPayoutAction, removePayoutAction } from "@/app/(platform)/admin/referrals/actions";
import { useMay } from "@/components/platform/access";
import { AmountField, DateField } from "@/components/platform/amount-field";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, PropRow } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { Toggle } from "@/components/platform/toggle";
import { formatRupees } from "@/lib/platform/format";
import { methodLabel, owedTo, payoutMethods, type PayoutMethod, type ReferrerRecord } from "@/lib/referrals/share";
import { notSaved } from "@/lib/server/saved";

/**
 * Record payout (P): money we have already sent them, or a credit note already issued on one of their own invoices, which is
 * recorded whole. The email goes 10 seconds later, so Undo can stop it. Mount it with a new `key` each time it opens.
 */
export function PayoutForm({ referrer: r, method: first, todayIso, open, onOpenChange }: { referrer: ReferrerRecord; method: PayoutMethod; todayIso: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const owedPaise = owedTo(r);
  const fits = r.credits.filter((c) => c.paise <= owedPaise);
  const [method, setMethod] = useState(first);
  const [typed, setTyped] = useState<number | null>(owedPaise);
  const [number, setNumber] = useState(fits[0]?.number ?? "");
  const [reference, setReference] = useState("");
  const [sentOn, setSentOn] = useState<string | null>(todayIso);
  const maySend = useMay("clients") && r.email !== "";
  const [email, setEmail] = useState(maySend);
  const [error, setError] = useState<string | null>(null);

  const credit = method === "credit";
  const note = credit ? fits.find((c) => c.number === number) : undefined;
  const paise = credit ? (note?.paise ?? 0) : (typed ?? 0);
  const onIso = credit ? (note?.issuedIso ?? null) : sentOn;
  const methods = payoutMethods.filter((m) => m !== "credit" || r.clientId);

  const undo = (payoutId: number) =>
    void removePayoutAction({ payoutId, undo: true })
      .catch(() => notSaved())
      .then((result) => toast(result.ok ? "Payout taken off" : result.message, { about: result.ok ? r.name : undefined }));

  const save = async () => {
    if (credit && !note) return notSaved("It needs a credit note.");
    if (paise <= 0) return notSaved("Type what you paid them.");
    if (paise > owedPaise) return notSaved(`That is ${formatRupees(paise - owedPaise)} more than is owed.`);
    if (!onIso || onIso > todayIso) return notSaved("The date can't be ahead of today.");
    return recordPayoutAction({ referrerId: r.id, owedPaise, email, paid: { paise, method, reference: credit ? number : reference, onIso } });
  };

  return (
    <FormDialog
      title="Record payout"
      subtitle={`${r.name}, ${formatRupees(owedPaise)} owed`}
      open={open}
      onOpenChange={onOpenChange}
      submit="Record payout"
      onSubmit={save}
      onSaved={({ payoutId }) => toast("Payout recorded", { about: `${formatRupees(paise)} to ${r.name}`, undo: () => undo(payoutId), ms: email ? 10_000 : undefined })}
      error={error}
      onError={setError}
    >
      <div className="fd" data-pf="Field">
        <span className="fdl">Paid by</span>
        <span>
          <Choice
            name="Paid by"
            align="start"
            closeOnPick
            value={method}
            label={methodLabel[method]}
            options={methods.map((m) => ({ value: m, label: methodLabel[m] }))}
            onChange={(v) => {
              setError(null);
              setMethod(payoutMethods.find((m) => m === v) ?? method);
            }}
          />
        </span>
      </div>
      {credit ? (
        fits.length > 0 ? (
          <fieldset className="pf-bills pf-ref-list">
            <legend>Which credit note</legend>
            {fits.map((c) => (
              <label key={c.number}>
                <input type="radio" name="note" checked={number === c.number} onChange={() => setNumber(c.number)} />
                <span>{c.number}</span>
                <span className="mono">{formatRupees(c.paise)}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="pf-form-note">
            {r.credits.length > 0 ? `${r.clientName}'s credit notes are for more than is owed.` : `${r.clientName} has no credit note to use yet.`} Issue one on <Link href="/admin/invoices?view=unpaid" className="pf-ref-link">an invoice of theirs</Link> for up to {formatRupees(owedPaise)}, then record it here.
          </p>
        )
      ) : (
        <>
          <DateField label="Date" iso={sentOn} required onChange={setSentOn} />
          <AmountField label="Amount" exact paise={typed} onChange={setTyped} />
          <Field label="Reference" unit="Optional" inputMode="text" maxLength={60} autoComplete="off" value={reference} onChange={setReference} />
        </>
      )}
      {(!credit || fits.length > 0) && (
      <div className="pf-form-wide pf-money-figs">
        {r.note && <PropRow label="Pay to">{r.note}</PropRow>}
        <PropRow label="Leaves">
          <span className="mono">{formatRupees(Math.max(0, owedPaise - paise))}</span>
          <span className="dim">owed</span>
        </PropRow>
        <PropRow label="Email">
          {maySend && <Toggle on={email} onChange={setEmail} label="Email them that it's paid" />}
          <span className="dim">{email ? `Tells ${r.email}` : r.email ? "Not sent" : "No address for them"}</span>
        </PropRow>
      </div>
      )}
    </FormDialog>
  );
}
