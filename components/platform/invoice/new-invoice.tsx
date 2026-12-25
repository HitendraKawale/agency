"use client";

import { useState } from "react";
import { createInvoiceAction } from "@/app/(platform)/admin/invoices/actions";
import { AmountField } from "@/components/platform/amount-field";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field } from "@/components/platform/primitives";
import type { ProjectToBill } from "@/lib/invoices/load";
import { formatRupees } from "@/lib/platform/format";
import { notSaved } from "@/lib/server/saved";

/** Work agreed outside a proposal, typed as one line; more can be added on the draft. */
const OTHER = "other";

const nameOf = (p: ProjectToBill) => (p.summary && p.summary.length <= 48 ? `${p.name}, ${p.summary}` : p.name);

/**
 * New invoice: a payment from the signed proposal, or a line typed for something else. It makes a draft and `onMade`
 * opens it. `projects` is one on a client's page, and every open one on the Invoices page.
 */
export function NewInvoice({ projects, open, onOpenChange, onMade }: { projects: ProjectToBill[]; open: boolean; onOpenChange: (open: boolean) => void; onMade: (invoiceId: number) => void }) {
  const [projectId, setProjectId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [line, setLine] = useState<{ description: string; amountPaise: number | null }>({ description: "", amountPaise: null });
  const [error, setError] = useState<string | null>(null);

  const project = projects.find((p) => p.id === projectId) ?? projects.find((p) => p.billables.length > 0) ?? projects[0];
  if (!project) return null;
  const { billables, proposal } = project;
  // the payment picked, or the next one; what was picked for another project doesn't count
  const bill = picked === OTHER ? undefined : (billables.find((b) => b.paymentId === picked) ?? billables[0]);

  const make = async () => {
    if (!bill && !(line.description.trim() && line.amountPaise)) return notSaved("It needs a line and an amount.");
    const bills = bill ? { paymentId: bill.paymentId } : { lines: [line] };
    return createInvoiceAction({ projectId: project.id, bills, poNumber: project.poNumber });
  };

  return (
    <FormDialog
      title="New invoice"
      subtitle={projects.length === 1 ? nameOf(project) : undefined}
      open={open}
      onOpenChange={onOpenChange}
      submit="Make draft"
      onSubmit={make}
      onSaved={({ invoiceId }) => {
        setPicked(null);
        setLine({ description: "", amountPaise: null });
        onMade(invoiceId);
      }}
      error={error}
      onError={setError}
    >
      {projects.length > 1 && (
        <div className="fd pf-form-wide" data-pf="Field">
          <span className="fdl">Project</span>
          <span>
            <Choice
              name="Project"
              align="start"
              closeOnPick
              value={project.id}
              label={nameOf(project)}
              options={projects.map((p) => ({ value: p.id, label: nameOf(p) }))}
              onChange={(id) => {
                setProjectId(id);
                setPicked(null);
              }}
            />
          </span>
        </div>
      )}
      {billables.length > 0 && (
        <fieldset className="pf-bills">
          <legend>What it bills, from proposal {proposal}</legend>
          {billables.map((b) => (
            <label key={b.paymentId}>
              <input type="radio" name="bills" checked={bill?.paymentId === b.paymentId} onChange={() => setPicked(b.paymentId)} />
              <span>{b.label}</span>
              <span className="mono">{formatRupees(b.amountPaise)}</span>
            </label>
          ))}
          <label>
            <input type="radio" name="bills" checked={!bill} onChange={() => setPicked(OTHER)} />
            <span>Something else</span>
          </label>
        </fieldset>
      )}
      {billables.length === 0 && proposal && <p className="pf-form-note">Every payment in {proposal} has an invoice. This one is for something else.</p>}
      {!bill && (
        <>
          <div className="pf-form-wide">
            <Field label="What it is for" inputMode="text" maxLength={200} autoComplete="off" value={line.description} onChange={(description) => setLine((l) => ({ ...l, description }))} />
          </div>
          <AmountField label="Amount" exact paise={line.amountPaise} onChange={(amountPaise) => setLine((l) => ({ ...l, amountPaise }))} />
        </>
      )}
    </FormDialog>
  );
}
