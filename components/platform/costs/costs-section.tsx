"use client";

import { useRef, useState, useTransition } from "react";
import { saveCostAction, setLaunchedAction, undoCostAction } from "@/app/(platform)/admin/clients/[id]/costs";
import { useMay } from "@/components/platform/access";
import { AmountField, DateField } from "@/components/platform/amount-field";
import { Button } from "@/components/platform/button";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { costProblem, MAX_COST_NOTE, MAX_LABEL, monthlyTotal, type CostLine } from "@/lib/costs/costs";
import type { CostChange } from "@/lib/costs/write";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { notSaved } from "@/lib/server/saved";
import "./costs.css";

/** Less than the server's 10 seconds, so a press on Undo still gets there in time. */
const UNDO_FOR_MS = 8000;

/** What a saved change did, with Undo until the client can see it. */
function useSaid(projectId: string, about: string) {
  const [, start] = useTransition();
  return (said: string, { added, ended }: CostChange) =>
    toast(said, {
      about,
      ms: UNDO_FOR_MS,
      undo: () =>
        start(async () => {
          const back = await undoCostAction({ projectId, added, ended }).catch(() => notSaved());
          toast(back.ok ? "Taken back" : back.message, { about });
        }),
    });
}

type Props = {
  projectId: string;
  clientName: string;
  /** the client's first name, who reads these in /c */
  them: string;
  shared: boolean;
  lines: CostLine[];
  launchedIso: string | null;
};

/** What the client pays each month to keep it running (A3 Money, C6): a line can be added, changed or ended. */
export function CostsSection({ projectId, clientName, them, shared, lines, launchedIso }: Props) {
  const mayEdit = useMay("clients");
  const said = useSaid(projectId, clientName);
  const [form, setForm] = useState<{ line: CostLine | null; open: boolean; key: number }>({ line: null, open: false, key: 0 });
  const edit = (line: CostLine | null) => setForm((f) => ({ line, open: true, key: f.key + 1 }));
  const [ending, start] = useTransition();
  const running = useRef(false);
  const end = (line: CostLine) => {
    if (running.current) return;
    running.current = true;
    start(async () => {
      const result = await saveCostAction({ projectId, of: line.id, fields: null }).catch(() => notSaved());
      running.current = false;
      if (result.ok) said(`${line.label} ended`, result);
      else toast(result.message, { about: clientName });
    });
  };

  return (
    <section className="pf-client-section" aria-label="Monthly costs">
      <div className="pf-money-head">
        <h3 className="pf-h">
          Monthly costs{" "}
          {lines.length > 0 && (
            <span>
              {formatRupees(monthlyTotal(lines))} a month{launchedIso && ` from ${shortDate(launchedIso)}`}
            </span>
          )}
        </h3>
        {mayEdit && <Button onClick={() => edit(null)}>Add cost</Button>}
      </div>
      {lines.length === 0 ? (
        <p className="pf-none">None yet.</p>
      ) : (
        <ul className="pf-cost-list">
          {lines.map((l) => (
            <li key={l.id}>
              <span>{l.label}</span>
              <span className="mono">{formatRupees(l.monthlyPaise)}</span>
              <span className="pf-cost-note">{l.note}</span>
              {mayEdit && (
                <span className="pf-cost-do">
                  <Button tone="ghost" onClick={() => edit(l)} aria-label={`Change ${l.label}`}>
                    Change
                  </Button>
                  <Button tone="ghost" onClick={() => end(l)} disabled={ending} aria-label={`End ${l.label}`}>
                    End
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {form.key > 0 && (
        <CostForm
          key={form.key}
          projectId={projectId}
          line={form.line}
          foot={shared ? `${them} sees it on their project page.` : undefined}
          open={form.open}
          onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
          onSaved={(done) => said(form.line ? `${form.line.label} changed` : "Cost added", done)}
        />
      )}
    </section>
  );
}

function CostForm({ projectId, line, foot, open, onOpenChange, onSaved }: { projectId: string; /** the one to change; null for a new one */ line: CostLine | null; foot?: string; open: boolean; onOpenChange: (open: boolean) => void; onSaved: (done: CostChange) => void }) {
  const [label, setLabel] = useState(line?.label ?? "");
  const [note, setNote] = useState(line?.note ?? "");
  const [monthlyPaise, setMonthly] = useState<number | null>(line?.monthlyPaise ?? null);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const why = costProblem({ label, note, monthlyPaise });
    if (why || monthlyPaise === null) return notSaved(why ?? undefined);
    return saveCostAction({ projectId, of: line?.id ?? null, fields: { label, note, monthlyPaise } });
  };
  return (
    <FormDialog title={line ? "Change a monthly cost" : "New monthly cost"} open={open} onOpenChange={onOpenChange} submit={line ? "Save" : "Add cost"} onSubmit={save} onSaved={onSaved} error={error} onError={setError} foot={foot}>
      <Field label="Name" inputMode="text" autoComplete="off" maxLength={MAX_LABEL} value={label} onChange={setLabel} />
      <AmountField label="For a month" paise={monthlyPaise} exact onChange={setMonthly} />
      <div className="pf-form-wide">
        <Field label="What it is for" inputMode="text" autoComplete="off" maxLength={MAX_COST_NOTE} value={note} onChange={setNote} />
      </div>
    </FormDialog>
  );
}

/** The day the project went live, or will. Empty takes it off. */
export function LiveForm({ projectId, rev, clientName, launchedIso, open, onOpenChange }: { projectId: string; rev: number; clientName: string; launchedIso: string | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [iso, setIso] = useState(launchedIso);
  const [error, setError] = useState<string | null>(null);
  return (
    <FormDialog
      title="Live date"
      subtitle={clientName}
      open={open}
      onOpenChange={onOpenChange}
      submit="Save"
      onSubmit={() => setLaunchedAction({ projectId, rev, onIso: iso })}
      onSaved={() => toast(iso ? `Live on ${shortDate(iso)}` : "No live date", { about: clientName })}
      error={error}
      onError={setError}
    >
      <DateField label="The day it goes live" iso={iso} onChange={setIso} />
    </FormDialog>
  );
}
