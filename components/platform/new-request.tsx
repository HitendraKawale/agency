"use client";

import { useState } from "react";
import { addRequestAction } from "@/app/(platform)/admin/pipeline/actions";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, TextArea } from "@/components/platform/primitives";
import { requestSources, type RequestSource } from "@/lib/requests/sources";

type Draft = { name: string; company: string; email: string; referrer: string; source: RequestSource; details: string };
const blank: Draft = { name: "", company: "", email: "", referrer: "", source: "Call", details: "" };

/**
 * New request (C on the Pipeline): file someone who called, was referred or wrote to one of us. What is typed
 * stays if the form is closed, until it is added. `onAdded` gets the new project's id.
 */
export function NewRequest({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (open: boolean) => void; onAdded: (projectId: string) => void }) {
  const [draft, setDraft] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <FormDialog
      title="New request"
      open={open}
      onOpenChange={onOpenChange}
      submit="Add request"
      onSubmit={() => addRequestAction(draft)}
      onSaved={({ projectId }) => {
        setDraft(blank);
        onAdded(projectId);
      }}
      error={error}
      onError={setError}
    >
      <Field label="Name" inputMode="text" required maxLength={80} autoComplete="off" value={draft.name} onChange={(name) => set({ name })} />
      <Field label="Company" unit="Optional" inputMode="text" maxLength={80} autoComplete="off" value={draft.company} onChange={(company) => set({ company })} />
      <Field label="Email" unit="Optional" type="email" inputMode="email" maxLength={120} autoComplete="off" value={draft.email} onChange={(email) => set({ email })} />
      {draft.source === "Referral" && (
        <Field label="Referred by" inputMode="text" maxLength={80} autoComplete="off" value={draft.referrer} onChange={(referrer) => set({ referrer })} />
      )}
      <div className="fd pf-form-wide" data-pf="Field">
        <span className="fdl">Came from</span>
        <span>
          <Choice
            name="Came from"
            align="start"
            closeOnPick
            value={draft.source}
            label={draft.source}
            options={requestSources.map((s) => ({ value: s, label: s }))}
            onChange={(v) => set({ source: requestSources.find((s) => s === v) ?? draft.source })}
          />
        </span>
      </div>
      <TextArea label="What they need" required maxLength={2000} value={draft.details} onChange={(details) => set({ details })} />
    </FormDialog>
  );
}
