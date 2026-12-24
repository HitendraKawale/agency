"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { acceptAction } from "@/app/(platform)/c/[project]/proposal/actions";
import { Button } from "@/components/platform/button";
import { Icon } from "@/components/platform/icon";
import { AmountRow, monthlyTerms, PaymentRows } from "@/components/platform/proposal/read";
import { SignaturePad } from "@/components/platform/proposal/signature";
import { Field } from "@/components/platform/primitives";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { gstLine } from "@/lib/platform/tax";
import { notIncludedItems, phaseTotal, planTotal, rangeLabel, total, type Content, type Plan } from "@/lib/proposals/content";

type Props = {
  projectId: string;
  number: string;
  version: number;
  content: Content;
  untilIso: string;
  contactName: string;
  clientName: string;
  /** set when it is the crew looking: they can read every step, and can't sign */
  onlyFor: string | null;
};

/**
 * Accepting (C9): the price and terms once more, then a signature. The third step is the proposal page itself, once
 * it is signed. The step and the way they pay are in the URL, so the phone's Back goes back a step, and a reload in
 * the middle can't change which price they are signing.
 */
export function AcceptFlow(props: Props) {
  const params = useSearchParams();
  const plan: Plan = props.content.monthly && params.get("plan") === "monthly" ? "monthly" : "fixed";
  const to = (step: "terms" | "sign", nextPlan: Plan) => {
    const next = new URLSearchParams();
    if (step === "sign") next.set("step", "sign");
    if (nextPlan === "monthly") next.set("plan", "monthly");
    return `/c/${props.projectId}/proposal/accept${next.size ? `?${next}` : ""}`;
  };
  if (params.get("step") === "sign") return <Sign {...props} plan={plan} back={to("terms", plan)} />;
  return (
    <Terms
      {...props}
      plan={plan}
      onPlan={(p) => window.history.replaceState(null, "", to("terms", p))}
      onContinue={() => {
        window.history.pushState(null, "", to("sign", plan));
        window.scrollTo({ top: 0 });
      }}
    />
  );
}

function StepHeader({ back, href, step }: { back: string; href: string; step: number }) {
  return (
    <header className="pf-c-back">
      <Link href={href}>
        <span className="pf-c-chev">
          <Icon name="chevron" />
        </span>
        {back}
      </Link>
      <span className="pf-c-step">{step} of 3</span>
    </header>
  );
}

const Num = ({ children }: { children: ReactNode }) => <span className="pf-c-num">{children}</span>;

function Terms({ projectId, number, content: c, untilIso, plan, onPlan, onContinue }: Props & { plan: Plan; onPlan: (plan: Plan) => void; onContinue: () => void }) {
  const { monthly } = c;
  const left = notIncludedItems(c);
  return (
    <main className="pf-c-page">
      <StepHeader back="Proposal" href={`/c/${projectId}/proposal`} step={1} />
      <p className="pf-c-client">
        <span>
          Accept <Num>{number}</Num>
        </span>
      </p>
      <h1 className="pf-c-title">Price and terms</h1>
      <p className="pf-c-status">
        <Icon name="clock" />
        Valid until {shortDate(untilIso)}
      </p>

      {monthly && (
        <fieldset className="pf-c-section pf-accept-first pf-plans">
          <legend className="pf-c-h">How you&apos;d like to pay</legend>
          {(["fixed", "monthly"] as const).map((p) => (
            <label key={p} className="pf-plan">
              <input type="radio" name="plan" checked={plan === p} onChange={() => onPlan(p)} />
              <span className="pf-plan-t">
                {p === "fixed" ? "One price" : "By the month"}
                <span>{p === "fixed" ? `Paid in ${c.payments.length} ${c.payments.length === 1 ? "part" : "parts"}` : monthlyTerms(monthly)}</span>
              </span>
              <Num>{formatRupees(p === "fixed" ? total(c) : monthly.pricePaise)}</Num>
            </label>
          ))}
        </fieldset>
      )}

      <section className={monthly ? "pf-c-section pf-c-sub" : "pf-c-section pf-accept-first"}>
        <h2 className="pf-c-h">{plan === "monthly" ? "What we work on" : "Price"}</h2>
        <div className="pf-accept-rows">
          {c.phases.map((p) => (
            <AmountRow key={p.id} name={p.name} sub={rangeLabel(p.startIso, p.endIso)} amount={plan === "monthly" ? "" : formatRupees(phaseTotal(p))} />
          ))}
        </div>
        <p className="pf-total">
          {plan === "monthly" ? "A month" : "Total"}
          <strong>{formatRupees(plan === "monthly" && monthly ? monthly.pricePaise : total(c))}</strong>
        </p>
        <p className="pf-read-note">{gstLine}</p>
      </section>

      <section className="pf-c-section pf-accept-next">
        <h2 className="pf-c-h">When you pay</h2>
        <div className="pf-accept-rows">
          {plan === "monthly" && monthly ? (
            <AmountRow name="Each month" sub={`${monthlyTerms(monthly)}, ${formatRupees(planTotal(c, "monthly"))} in all`} amount={formatRupees(monthly.pricePaise)} />
          ) : (
            <PaymentRows content={c} />
          )}
        </div>
        <p className="pf-read-note">UPI or NEFT. If you deduct TDS, pay the rest and we match it against Form 26AS.</p>
      </section>

      <section className="pf-c-section pf-accept-next">
        <h2 className="pf-c-h">Terms</h2>
        <div className="pf-accept-rows">
          {c.revisions.trim() && <TermRow label="Revisions">{c.revisions.trim()}</TermRow>}
          {left.length > 0 && <TermRow label="Not included">{left.join("\n")}</TermRow>}
          {c.needsNote.trim() && <TermRow label="What we need from you">{c.needsNote.trim()}</TermRow>}
          {c.afterLaunch.trim() && <TermRow label="After launch">{c.afterLaunch.trim()}</TermRow>}
        </div>
      </section>

      <div className="pf-accept-go">
        <Button size="md" tone="primary" onClick={onContinue}>
          Continue
        </Button>
      </div>
    </main>
  );
}

function TermRow({ label, children }: { label: string; children: string }) {
  return (
    <div className="tmr" data-pf="TermRow">
      <p className="tmrl">{label}</p>
      <p className="tmrb">{children}</p>
    </div>
  );
}

function Sign({ projectId, number, version, content: c, plan, contactName, clientName, onlyFor, back }: Props & { plan: Plan; back: string }) {
  const router = useRouter();
  const [form, setForm] = useState({ signerName: contactName, company: clientName, poNumber: "" });
  const [signature, setSignature] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [signing, startSigning] = useTransition();
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const price = plan === "monthly" && c.monthly ? `${formatRupees(c.monthly.pricePaise)} a month` : formatRupees(total(c));

  const sign = () => {
    if (signing) return;
    if (!form.signerName.trim() || !form.company.trim()) return setError("We need your full legal name and the company's.");
    if (!signature) return setError("Draw your signature in the box first.");
    setError(null);
    startSigning(async () => {
      const result = await acceptAction({ projectId, version, plan, ...form, signature }).catch(() => ({ ok: false as const, message: "That didn't go through. Try again.", stale: undefined }));
      if (result.ok) return router.replace(`/c/${projectId}/proposal`);
      setError(result.message);
      // a newer version came while this one was open: its price and terms first
      if (result.stale) router.replace(`/c/${projectId}/proposal`);
    });
  };

  return (
    <main className="pf-c-page">
      <StepHeader back="Price and terms" href={back} step={2} />
      <p className="pf-c-client">
        <span>
          Accept <Num>{number}</Num>, {price}
        </span>
      </p>
      <h1 className="pf-c-title">Sign</h1>
      <form
        className="pf-sign"
        onSubmit={(e) => {
          e.preventDefault();
          sign();
        }}
      >
        <Field tone="client" label="Your full legal name" inputMode="text" autoComplete="name" maxLength={120} value={form.signerName} onChange={(signerName) => set({ signerName })} />
        <Field tone="client" label="Company" inputMode="text" autoComplete="organization" maxLength={120} value={form.company} onChange={(company) => set({ company })} />
        <div>
          <div className="pf-sign-head">
            <span>Signature</span>
            {signature && (
              <Button tone="ghost" onClick={() => setSignature("")}>
                Clear
              </Button>
            )}
          </div>
          <SignaturePad
            path={signature}
            onDraw={(path) => {
              setSignature(path);
              setError(null);
            }}
          />
          <p className="pf-read-note">Draw with your finger, or the mouse.</p>
        </div>
        <Field tone="client" label="PO number" unit="Optional" inputMode="text" autoComplete="off" maxLength={60} value={form.poNumber} onChange={(poNumber) => set({ poNumber })} />
        <p className="pf-read-note pf-sign-note">
          Signing accepts version {version} of <Num>{number}</Num> on the price and terms on the last screen. We put the PO number on every invoice.
        </p>
        <div className="pf-sign-go">
          <Button size="md" tone="primary" type="submit" disabled={signing || onlyFor !== null}>
            {signing ? "Signing" : "Sign and accept"}
          </Button>
          <p role="alert">{error ?? (onlyFor && `Only ${onlyFor} can sign.`)}</p>
        </div>
      </form>
    </main>
  );
}
