"use client";

import { useState } from "react";
import { editContactAction } from "@/app/(platform)/admin/pipeline/actions";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field } from "@/components/platform/primitives";
import { firstName } from "@/lib/platform/format";
import type { PipelineRow } from "@/lib/platform/pipeline";

/**
 * Edit the contact of a project's client: name, role and the email they sign in with. Mount it with a new `key`
 * each time it opens, so it starts from the contact as it is now.
 */
export function ContactForm({ row, open, onOpenChange }: { row: PipelineRow; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [from] = useState({ name: row.contact.name, role: row.contact.role ?? "", email: row.contact.email ?? "" });
  const [to, setTo] = useState(from);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof from>) => setTo((c) => ({ ...c, ...patch }));
  return (
    <FormDialog title={`Contact for ${row.name}`} open={open} onOpenChange={onOpenChange} submit="Save" onSubmit={() => editContactAction({ projectId: row.id, from, to })} error={error} onError={setError}>
      <Field label="Name" inputMode="text" required maxLength={80} autoComplete="off" value={to.name} onChange={(name) => set({ name })} />
      <Field label="Role" unit="Optional" inputMode="text" maxLength={80} autoComplete="off" value={to.role} onChange={(role) => set({ role })} />
      <div className="pf-form-wide">
        <Field label="Email" type="email" inputMode="email" required={row.clientShared} unit={row.clientShared ? undefined : "Optional"} maxLength={120} autoComplete="off" value={to.email} onChange={(email) => set({ email })} />
      </div>
      {row.clientShared && <p className="pf-form-note">{firstName(from.name)} signs in with this address. If you change it, the old one stops working.</p>}
    </FormDialog>
  );
}
