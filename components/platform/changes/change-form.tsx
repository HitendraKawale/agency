"use client";

import { useState } from "react";
import { saveChangeAction } from "@/app/(platform)/admin/clients/[id]/changes";
import { useMay } from "@/components/platform/access";
import { AmountField } from "@/components/platform/amount-field";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, TextArea } from "@/components/platform/primitives";
import { changeProblem, MAX_BODY, MAX_TITLE, type Change, type SignedLine } from "@/lib/changes/change";
import { addDays, shortDate } from "@/lib/platform/format";
import { notSaved } from "@/lib/server/saved";
import "./changes.css";

export type SavedChange = { id: number; rev: number; sent: boolean };

/**
 * A change and its price (P on a client's message, or New change). It has to point at the line of the signed proposal that
 * doesn't cover it. Send emails the client; Keep draft doesn't, and is all there is for someone who may not write to clients.
 * `from` is a draft to go on with, or an answered one to price again as a new change.
 */
export function ChangeForm({
  projectId,
  them,
  lines,
  ends,
  message,
  from,
  open,
  onOpenChange,
  onSaved,
}: {
  projectId: string;
  /** the client's first name */
  them: string;
  lines: SignedLine[];
  /** the phase whose end the days move */
  ends: { phase: string; endIso: string } | null;
  /** the message it came from, quoted under the title */
  message?: { id: number; body: string };
  from?: Change;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (saved: SavedChange) => void;
}) {
  const maySend = useMay("clients");
  // the draft as it was opened: if someone saves it meanwhile, this one is refused rather than written over theirs
  const [of] = useState(from?.state === "draft" ? { id: from.id, rev: from.rev } : null);
  const [title, setTitle] = useState(from?.title ?? "");
  const [body, setBody] = useState(from?.body ?? "");
  const [lineId, setLineId] = useState<string | null>(lines.find((l) => l.basis === from?.basis)?.id ?? (lines.length === 1 ? (lines[0]?.id ?? null) : null));
  const [pricePaise, setPrice] = useState<number | null>(from?.pricePaise ?? null);
  const [days, setDays] = useState(from?.days ? String(from.days) : "");
  const [error, setError] = useState<string | null>(null);
  const line = lines.find((l) => l.id === lineId);
  const moved = Number(days || 0);

  const save = (send: boolean) => async () => {
    const fields = { title, body, lineId: line?.id ?? null, pricePaise, days: moved };
    const why = changeProblem(fields, send);
    if (why || !line || !pricePaise) return notSaved(why ?? undefined);
    return saveChangeAction({ projectId, of, messageId: message?.id ?? from?.messageId ?? null, fields: { ...fields, lineId: line.id, pricePaise }, send });
  };
  const keep = { label: "Keep draft", onSubmit: save(false) };

  return (
    <FormDialog
      title={of ? "Change" : "New change"}
      subtitle={message && (message.body.length > 160 ? `${message.body.slice(0, 159)}…` : message.body)}
      open={open}
      onOpenChange={onOpenChange}
      submit={maySend ? `Send to ${them}` : keep.label}
      onSubmit={maySend ? save(true) : keep.onSubmit}
      also={maySend ? keep : undefined}
      onSaved={onSaved}
      error={error}
      onError={setError}
    >
      <div className="pf-form-wide">
        <Field label="Title" inputMode="text" autoComplete="off" maxLength={MAX_TITLE} value={title} onChange={setTitle} />
      </div>
      <TextArea label="What they get" maxLength={MAX_BODY} value={body} onChange={setBody} />
      <div className="fd pf-form-wide pf-ch-basis" data-pf="Field">
        <span className="fdl">Not covered by</span>
        <span>
          <Choice name="Not covered by" align="start" closeOnPick value={lineId ?? ""} label={line?.label ?? "Pick a line they signed"} options={lines.map((l) => ({ value: l.id, label: l.label }))} onChange={setLineId} />
        </span>
      </div>
      <AmountField label="Price" paise={pricePaise} onChange={setPrice} />
      <Field label="Moves the end by" unit="days" inputMode="numeric" autoComplete="off" maxLength={3} value={days} onChange={(v) => setDays(v.replace(/\D/g, ""))} />
      {ends && moved > 0 && (
        <p className="pf-form-note">
          {ends.phase} would end on {shortDate(addDays(ends.endIso, moved))}, not {shortDate(ends.endIso)}.
        </p>
      )}
    </FormDialog>
  );
}
