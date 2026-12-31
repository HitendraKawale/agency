"use client";

import { useState } from "react";
import { addCostAction, removeCostAction } from "@/app/(platform)/admin/referrals/actions";
import { AmountField } from "@/components/platform/amount-field";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { formatRupees } from "@/lib/platform/format";
import { shareOf, type Working } from "@/lib/referrals/share";
import { notSaved } from "@/lib/server/saved";

/** Add an outside cost to an issued invoice. `referrer` is whose share it comes off, if anyone's. */
export function CostForm({ working: w, referrer, open, onOpenChange }: { working: Working; referrer: string | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [label, setLabel] = useState("");
  const [paise, setPaise] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const undo = (costId: number) =>
    void removeCostAction({ costId })
      .catch(() => notSaved())
      .then((result) => toast(result.ok ? "Cost taken off" : result.message, { about: result.ok ? w.number : undefined }));
  return (
    <FormDialog
      title="Outside cost"
      subtitle={`${w.clientName}, ${w.number}`}
      open={open}
      onOpenChange={onOpenChange}
      submit="Add cost"
      onSubmit={async () => (label.trim() && paise ? addCostAction({ invoiceId: w.invoiceId, label, paise }) : notSaved("It needs a name and an amount."))}
      onSaved={({ costId }) => toast("Cost added", { about: `${formatRupees(paise ?? 0)} on ${w.number}`, undo: () => undo(costId) })}
      error={error}
      onError={setError}
      foot={referrer && w.paidIso ? `${referrer} gets ${formatRupees(shareOf(w.cameInPaise, w.costsPaise + (paise ?? 0), w.pct))}` : undefined}
    >
      <Field label="Hosting, a licence, a contractor" inputMode="text" required maxLength={80} autoComplete="off" value={label} onChange={setLabel} />
      <AmountField label="Amount" exact required paise={paise} onChange={setPaise} />
    </FormDialog>
  );
}
