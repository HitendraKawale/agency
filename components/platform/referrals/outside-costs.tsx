"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { addCostAction, removeCostAction } from "@/app/(platform)/admin/referrals/actions";
import { Button } from "@/components/platform/button";
import { toast } from "@/components/platform/toast";
import { formatRupees } from "@/lib/platform/format";
import type { InvoiceReferral } from "@/lib/referrals/load";
import type { Cost } from "@/lib/referrals/share";
import { notSaved } from "@/lib/server/saved";
import { CostForm } from "./cost-form";
import "./referrals.css";

/** On an issued invoice's page: what it cost us outside, and the referrer's cut of the rest. */
export function OutsideCosts({ costs, referrer, working, before }: InvoiceReferral) {
  const [form, setForm] = useState({ open: false, key: 0 });
  return (
    <section className="pf-side-section pf-side-rows">
      <div className="pf-ref-head">
        <h3 className="pf-h">Outside costs</h3>
        <Button tone="ghost" onClick={() => setForm((f) => ({ open: true, key: f.key + 1 }))}>
          Add cost
        </Button>
      </div>
      {costs.map((c) => (
        <CostRow key={c.id} cost={c} working={working} />
      ))}
      {costs.length === 0 && <p className="dim pf-ref-none">None on this invoice</p>}
      {referrer && (
        <Link href={`/admin/referrals?peek=${referrer.id}`} className="pf-invoice-row">
          <span>{referrer.name}</span>
          <span className="dim">{before ? "referred them, paid before it counted" : working.paidIso ? `referred them, ${working.pct}%` : "referred them, counts once it is paid"}</span>
          <span className="mono">{formatRupees(working.sharePaise)}</span>
        </Link>
      )}
      <CostForm key={form.key} working={working} referrer={referrer?.name ?? null} open={form.open} onOpenChange={(open) => setForm((f) => ({ ...f, open }))} />
    </section>
  );
}

function CostRow({ cost: c, working }: { cost: Cost; working: InvoiceReferral["working"] }) {
  const [removing, start] = useTransition();
  const back = () =>
    void addCostAction({ invoiceId: working.invoiceId, label: c.label, paise: c.paise })
      .catch(() => notSaved())
      .then((result) => toast(result.ok ? "Put back" : result.message, { about: result.ok ? c.label : undefined }));
  const remove = () =>
    start(async () => {
      const result = await removeCostAction({ costId: c.id }).catch(() => notSaved("Didn't remove it. Try again."));
      toast(result.ok ? "Cost taken off" : result.message, { about: result.ok ? c.label : undefined, undo: result.ok ? back : undefined });
    });
  return (
    <div className="pf-invoice-row">
      <span>{c.label}</span>
      <span className="mono">{formatRupees(c.paise)}</span>
      <Button tone="ghost" onClick={remove} disabled={removing} aria-label={`Remove ${c.label}, ${formatRupees(c.paise)}`}>
        Remove
      </Button>
    </div>
  );
}
