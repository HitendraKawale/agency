"use client";

import { useState } from "react";
import { addReferrerAction, editReferrerAction } from "@/app/(platform)/admin/referrals/actions";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, TextArea } from "@/components/platform/primitives";
import { MAX_REFERRER_NOTE, noReferrer, wrongReferrer, type ReferrerDetails } from "@/lib/referrals/details";
import type { ReferralsData } from "@/lib/referrals/load";
import { linkText, takesLabel, takesWays, type ReferrerRecord } from "@/lib/referrals/share";
import { notSaved } from "@/lib/server/saved";

const NOBODY = "";

/** Add a referrer, or edit `referrer`. Mount it with a new `key` each time it opens, so it starts from what is saved. */
export function ReferrerForm({ referrer, clients, open, onOpenChange, onSaved }: { referrer: ReferrerRecord | null; clients: ReferralsData["clients"]; open: boolean; onOpenChange: (open: boolean) => void; onSaved: (id: string) => void }) {
  const [from] = useState<ReferrerDetails>(() => (referrer ? { name: referrer.name, email: referrer.email, clientId: referrer.clientId, takes: referrer.takes, note: referrer.note } : noReferrer));
  const [to, setTo] = useState(from);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<ReferrerDetails>) => {
    setError(null);
    setTo((d) => ({ ...d, ...patch }));
  };
  const client = clients.find((c) => c.id === to.clientId);
  const pick = (id: string) => {
    const c = clients.find((c) => c.id === id);
    // a client's contact is most likely the person, unless a name is typed already
    set(c ? { clientId: c.id, name: to.name || c.contactName, email: to.email || c.contactEmail } : { clientId: null });
  };
  const save = async () => {
    const wrong = wrongReferrer(to);
    if (wrong) return notSaved(wrong);
    if (!referrer) return addReferrerAction({ details: to });
    const result = await editReferrerAction({ id: referrer.id, from, to });
    return result.ok ? { ...result, id: referrer.id } : result;
  };
  return (
    <FormDialog title={referrer ? `Edit ${referrer.name}` : "Add referrer"} open={open} onOpenChange={onOpenChange} submit={referrer ? "Save" : "Add referrer"} onSubmit={save} onSaved={({ id }) => onSaved(id)} error={error} onError={setError} foot={referrer ? linkText(referrer.id) : undefined}>
      <Field label="Name" inputMode="text" required maxLength={80} autoComplete="off" value={to.name} onChange={(name) => set({ name })} />
      <Field label="Email" type="email" inputMode="email" unit="Optional" maxLength={120} autoComplete="off" value={to.email} onChange={(email) => set({ email })} />
      <div className="fd" data-pf="Field">
        <span className="fdl">Also a client</span>
        <span className="pf-ref-pick">
          <Choice name="Also a client" align="start" closeOnPick value={to.clientId ?? NOBODY} label={client?.name ?? "No"} options={[{ value: NOBODY, label: "No" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]} onChange={pick} />
        </span>
      </div>
      <div className="fd" data-pf="Field">
        <span className="fdl">Takes it as</span>
        <span>
          <Choice name="Takes it as" align="start" closeOnPick value={to.takes} label={takesLabel[to.takes]} options={takesWays.map((t) => ({ value: t, label: takesLabel[t] }))} onChange={(v) => set({ takes: takesWays.find((t) => t === v) ?? to.takes })} />
        </span>
      </div>
      <TextArea label="UPI ID, or anything to know when paying them" maxLength={MAX_REFERRER_NOTE} value={to.note} onChange={(note) => set({ note })} />
    </FormDialog>
  );
}
