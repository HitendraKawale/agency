"use client";

import { useState } from "react";
import { saveDocAction, saveFileAction, saveHandoverAction, saveQuoteAction } from "@/app/(platform)/admin/clients/[id]/handover";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, TextArea } from "@/components/platform/primitives";
import { fileProblem, handoverProblem, MAX_FILE_LABEL, MAX_LETTER, MAX_NAME, MAX_QUOTE, MAX_URL, quoteProblem, starterLetter, webAddress, type FileLink, type Handover, type QuoteFields } from "@/lib/handover/handover";
import type { FileChange } from "@/lib/handover/write";
import { notSaved } from "@/lib/server/saved";
import "./handover.css";

type Over = { open: boolean; onOpenChange: (open: boolean) => void };
/** Who the quote is from, until someone types it. */
export type Contact = { name: string; role: string };

const quoteFrom = (h: Handover | null, contact: Contact): QuoteFields => ({ quote: h?.quote.words ?? "", quoteName: h?.quote.name || contact.name, quoteRole: h?.quote.role || contact.role });

function QuoteFieldset({ value, onChange }: { value: QuoteFields; onChange: (value: QuoteFields) => void }) {
  const set = (change: Partial<QuoteFields>) => onChange({ ...value, ...change });
  return (
    <>
      <TextArea label="Quote for our site" maxLength={MAX_QUOTE} value={value.quote} onChange={(quote) => set({ quote })} />
      <Field label="Name" inputMode="text" autoComplete="off" maxLength={MAX_NAME} value={value.quoteName} onChange={(quoteName) => set({ quoteName })} />
      <Field label="Role" inputMode="text" autoComplete="off" maxLength={MAX_NAME} value={value.quoteRole} onChange={(quoteRole) => set({ quoteRole })} />
    </>
  );
}

/** The letter, the link to the handover doc, and the quote it asks about. Send emails it; Keep draft doesn't. */
export function HandoverForm({ projectId, title, them, contact, shared, handover, onSaved, ...over }: Over & { projectId: string; /** what the project is called to the client */ title: string; them: string; contact: Contact; shared: boolean; handover: Handover | null; onSaved: (done: { sent: boolean }) => void }) {
  // as it was opened: if someone saves it meanwhile, this one is refused rather than written over theirs
  const [rev] = useState(handover?.rev ?? null);
  const [letter, setLetter] = useState(handover ? handover.letter : starterLetter(them, title));
  const [docUrl, setDocUrl] = useState(handover?.docUrl ?? "");
  const [quote, setQuote] = useState(quoteFrom(handover, contact));
  const [error, setError] = useState<string | null>(null);
  const save = (send: boolean) => async () => {
    const fields = { letter, docUrl, ...quote };
    const why = handoverProblem(fields, send) ?? (send && !shared ? `Share the project with ${them} first.` : null);
    return why ? notSaved(why) : saveHandoverAction({ projectId, rev, fields, send });
  };
  return (
    <FormDialog title="Handover" {...over} submit={`Send to ${them}`} onSubmit={save(true)} also={{ label: "Keep draft", onSubmit: save(false) }} onSaved={onSaved} error={error} onError={setError}>
      <div className="pf-form-wide pf-ho-letter">
        <TextArea label="Letter" maxLength={MAX_LETTER} value={letter} onChange={setLetter} />
      </div>
      <div className="pf-form-wide">
        <Field label="Link to the handover doc" inputMode="text" autoComplete="off" maxLength={MAX_URL} value={docUrl} onChange={setDocUrl} />
      </div>
      <QuoteFieldset value={quote} onChange={setQuote} />
    </FormDialog>
  );
}

/** The quote once the letter has gone: write it, or change it, which takes back a yes to the old words. */
export function QuoteForm({ projectId, them, contact, handover, onSaved, ...over }: Over & { projectId: string; them: string; contact: Contact; handover: Handover; onSaved: (done: { asked: boolean }) => void }) {
  const [rev] = useState(handover.rev);
  const [quote, setQuote] = useState(quoteFrom(handover, contact));
  const [error, setError] = useState<string | null>(null);
  const save = (ask: boolean) => async () => {
    const why = quoteProblem(quote);
    return why ? notSaved(why) : saveQuoteAction({ projectId, rev, fields: quote, ask });
  };
  return (
    <FormDialog title="Quote" {...over} submit={`Ask ${them}`} onSubmit={save(true)} also={{ label: "Keep draft", onSubmit: save(false) }} onSaved={onSaved} error={error} onError={setError}>
      <QuoteFieldset value={quote} onChange={setQuote} />
      {handover.quote.state === "approved" && <p className="pf-form-note">{them} approved the words as they are. Changing them takes that back.</p>}
    </FormDialog>
  );
}

/** Another link to the handover doc, after it was sent. */
export function DocForm({ projectId, them, handover, onSaved, ...over }: Over & { projectId: string; them: string; handover: Handover; onSaved: () => void }) {
  const [docUrl, setDocUrl] = useState(handover.docUrl ?? "");
  const [error, setError] = useState<string | null>(null);
  const [rev] = useState(handover.rev);
  const save = async () => (webAddress(docUrl) ? saveDocAction({ projectId, rev, docUrl }) : notSaved("Paste a link that starts with https://"));
  return (
    <FormDialog title="Handover doc" {...over} submit="Save" onSubmit={save} onSaved={onSaved} error={error} onError={setError} foot={`${them} sees it at once.`}>
      <div className="pf-form-wide">
        <Field label="Link" inputMode="text" autoComplete="off" maxLength={MAX_URL} value={docUrl} onChange={setDocUrl} />
      </div>
    </FormDialog>
  );
}

const WHOLE = "";

/** Something we delivered: its name, where it is, and the phase it belongs to. */
export function FileForm({ projectId, file, phases, onSaved, ...over }: Over & { projectId: string; /** the one to change; null for a new one */ file: FileLink | null; phases: { id: string; name: string }[]; onSaved: (label: string, done: FileChange) => void }) {
  const [label, setLabel] = useState(file?.label ?? "");
  const [url, setUrl] = useState(file?.url ?? "");
  const [phaseId, setPhaseId] = useState(file?.phaseId ?? WHOLE);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const why = fileProblem({ label, url });
    return why ? notSaved(why) : saveFileAction({ projectId, of: file?.id ?? null, fields: { label, url, phaseId: phaseId || null } });
  };
  const options = [{ value: WHOLE, label: "The whole project" }, ...phases.map((p) => ({ value: p.id, label: p.name }))];
  return (
    <FormDialog title={file ? "Change a file" : "New file"} {...over} submit={file ? "Save" : "Add file"} onSubmit={save} onSaved={(done) => onSaved(label.trim(), done)} error={error} onError={setError}>
      <Field label="Name" inputMode="text" autoComplete="off" maxLength={MAX_FILE_LABEL} value={label} onChange={setLabel} />
      {phases.length > 0 && (
        <div className="fd pf-ho-phase" data-pf="Field">
          <span className="fdl">Part of</span>
          <span>
            <Choice name="Part of" align="start" closeOnPick value={phaseId} label={options.find((o) => o.value === phaseId)?.label ?? "The whole project"} options={options} onChange={setPhaseId} />
          </span>
        </div>
      )}
      <div className="pf-form-wide">
        <Field label="Link" inputMode="text" autoComplete="off" maxLength={MAX_URL} value={url} onChange={setUrl} />
      </div>
    </FormDialog>
  );
}
