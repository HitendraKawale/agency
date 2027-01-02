"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/platform/button";
import { None, Panel } from "@/components/platform/projects/panel";
import { usePapers } from "@/components/platform/projects/papers";
import { useProject } from "@/components/platform/projects/project-provider";
import { useViewer } from "@/components/platform/viewer";
import type { InvoiceRecord } from "@/lib/invoices/record";
import type { ClientSide } from "@/lib/platform/client";
import { formatRupees } from "@/lib/platform/format";

/** One detail a transfer needs. Press it and it is copied. */
function Copy({ label, value, copy = value }: { label: string; value: string; copy?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button type="button" onClick={() => void navigator.clipboard.writeText(copy).then(() => setCopied(true), () => {})} aria-label={`Copy ${label}, ${value}`} className="group/copy flex min-h-9 w-full items-baseline gap-4 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors duration-150 hover:bg-raised hover:duration-0">
      <span className="w-20 shrink-0 text-faint">{label}</span>
      <span className="min-w-0 truncate tabular-nums text-ink">{value}</span>
      <span aria-live="polite" className={`ml-auto shrink-0 ${copied ? "text-state-good" : "text-faint md:opacity-0 md:group-hover/copy:opacity-100"}`}>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

/** How to pay an invoice, and the way to say it is done. Saying so doesn't make it paid: we look, and record it. */
export function Pay({ invoice: i }: { invoice: InvoiceRecord }) {
  const { lead, act } = useProject();
  const show = useViewer();
  const doc = usePapers().invoice(i);
  const [telling, setTelling] = useState(false);
  const [reference, setReference] = useState("");
  const { payTo } = i.facts;
  const details = [
    ["Name", payTo.accountName],
    ["Account", payTo.account],
    ["IFSC", payTo.ifsc],
    ["UPI", payTo.upi],
    ["Reference", i.number ?? ""],
  ].filter(([, v]) => v) as [string, string][];
  return (
    <div>
      <div className="-mx-2">{details.map(([label, value]) => <Copy key={label} label={label} value={value} />)}</div>
      {telling ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void act({ kind: "paid", invoice: i.id, reference: reference.trim() }, `Thanks. ${lead?.name ?? "We"} will check it.`);
          }}
        >
          <input autoFocus value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} placeholder="The bank's reference, if you have it" aria-label="The bank's reference, if you have it" className="h-8 min-w-0 flex-1 rounded-lg bg-raised px-3 text-[13px] text-ink outline-none placeholder:text-faint focus:bg-raised-hover max-md:text-[16px]" />
          <Button size="md" tone="primary" type="submit">Tell us</Button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="md" tone="primary" onClick={() => setTelling(true)}>I&apos;ve paid it</Button>
          {doc && <Button size="md" onClick={() => show([doc])}>See the invoice</Button>}
        </div>
      )}
      <p className="mt-3 text-pretty text-[13px] leading-[18px] text-faint">If you hold back TDS, pay the rest and send us the certificate.</p>
    </div>
  );
}

/** What they earn by sending us people. */
export function Referral({ of: r }: { of: NonNullable<ClientSide["referral"]> }) {
  const earned = r.people.reduce((n, p) => n + p.earnedPaise, 0);
  return (
    <Panel title="Send us someone" note={`${r.cutPct}% of what they pay us, after outside costs`} className="lg:p-6">
      <div className="grid gap-x-10 gap-y-5 md:grid-cols-2">
        <div>
          <p className="text-[34px] font-semibold leading-none tracking-[-0.045em] tabular-nums text-ink">{formatRupees(earned)}</p>
          <p className="mb-4 mt-1.5 text-[13px] text-faint">earned so far</p>
          <div className="-mx-2">
            <Copy label="Your link" value={r.link} copy={`https://${r.link}`} />
          </div>
        </div>
        {r.people.length === 0 && <None>Nobody yet.</None>}
        <ul className="grid content-start gap-3 text-[13px]">
          {r.people.map((p) => (
            <li key={p.name} className="flex items-baseline justify-between gap-4">
              <span className="min-w-0">
                <span className="block font-medium text-ink">{p.name}</span>
                <span className="block text-faint">{p.line}</span>
              </span>
              <span className={`tabular-nums ${p.earnedPaise ? "text-ink-1" : "text-faint"}`}>{p.earnedPaise ? formatRupees(p.earnedPaise) : "Not yet"}</span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
