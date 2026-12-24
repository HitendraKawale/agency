// A proposal as the client reads it (the Doop frame "C4 Proposal, reworked"): the same words on their page, in the
// crew's preview and beside a version already sent. The page around it gives the title and the actions.
import type { ReactNode } from "react";
import { LinkRow } from "@/components/platform/portal/parts";
import { MilestoneRow, PhaseRow } from "@/components/platform/project";
import { projectBySlug } from "@/content/showcase";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { gstShort } from "@/lib/platform/tax";
import { notIncludedItems, paymentAmounts, paymentLabel, rangeLabel, type Content, type Monthly, type Plan } from "@/lib/proposals/content";

/** A thing with a price: its name, one line about it, and the amount (the Doop AmountRow). */
export function AmountRow({ name, sub, amount }: { name: string; sub?: string; amount: string }) {
  return (
    <div className="amr" data-pf="AmountRow">
      <div className="amrt">
        <p className="amrn">{name}</p>
        {sub && <p className="amrs">{sub}</p>}
      </div>
      <span className="amra" data-words={/\d/.test(amount) ? undefined : ""}>
        {amount}
      </span>
    </div>
  );
}

/** Tidy words for a scope line's price: not priced yet, included, or the amount. */
export const priceWord = (paise: number | null) => (paise === null ? "Not priced" : paise === 0 ? "Included" : formatRupees(paise));

export const monthlyTerms = (m: Monthly) => `${m.days} ${m.days === 1 ? "day" : "days"} of our time a month, for at least ${m.months} ${m.months === 1 ? "month" : "months"}`;

export function PaymentRows({ content }: { content: Content }) {
  const amounts = paymentAmounts(content);
  return content.payments.map((p, i) => (
    <AmountRow key={p.id} name={paymentLabel(p)} sub={i === 0 ? "Invoiced when you accept" : p.aboutIso ? `About ${shortDate(p.aboutIso)}` : undefined} amount={formatRupees(amounts[i] ?? 0)} />
  ));
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pf-read-section">
      <h2 className="pf-c-h">{title}</h2>
      {children}
    </section>
  );
}

/** `agreed` is how they chose to pay, once it is signed: only that way is shown. */
export function ProposalRead({ content: c, agreed }: { content: Content; agreed?: Plan }) {
  const lines = c.phases.flatMap((p) => p.lines);
  const left = notIncludedItems(c);
  const projects = c.projects.flatMap((slug) => projectBySlug(slug) ?? []);
  return (
    <div className="pf-read">
      {c.intro.trim() && <p className="pf-read-intro">{c.intro.trim()}</p>}
      {lines.length > 0 && (
        <Section title="What you get">
          {lines.map((l) => (
            <AmountRow key={l.id} name={l.title.trim() || "Untitled"} sub={l.note.trim()} amount={priceWord(l.pricePaise)} />
          ))}
        </Section>
      )}
      {c.phases.length > 0 && (
        <Section title="Dates">
          <div className="pf-read-phases">
            {c.phases.map((p) => (
              <PhaseRow key={p.id} phase={{ name: p.name, state: "next", note: p.note.trim() || undefined, milestones: [] }} dates={rangeLabel(p.startIso, p.endIso) || "Dates to be set"} />
            ))}
          </div>
        </Section>
      )}
      {c.needs.length > 0 && (
        <Section title="What we need from you">
          {c.needs.map((n) => (
            <MilestoneRow key={n.id} label={n.label} dateIso={n.dateIso} who="ours" />
          ))}
          {c.needsNote.trim() && <p className="pf-read-note">{c.needsNote.trim()}</p>}
        </Section>
      )}
      {left.length > 0 && (
        <Section title="Not included">
          <ul className="pf-read-list">
            {left.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
          <p className="pf-read-note">If you want any of these from us, we price it first.</p>
        </Section>
      )}
      {c.payments.length > 0 && (
        <Section title="When you pay">
          {agreed !== "monthly" && <PaymentRows content={c} />}
          {c.monthly && agreed !== "fixed" && (
            <AmountRow
              name={agreed ? "Each month" : "Or by the month"}
              sub={agreed ? monthlyTerms(c.monthly) : `${monthlyTerms(c.monthly)}. You pick one when you accept.`}
              amount={formatRupees(c.monthly.pricePaise)}
            />
          )}
          <p className="pf-read-note">UPI or NEFT. If you deduct TDS, pay the rest and we match it against Form 26AS. {gstShort}</p>
        </Section>
      )}
      {c.revisions.trim() && (
        <Section title="Revisions">
          <p className="pf-read-text">{c.revisions.trim()}</p>
        </Section>
      )}
      {c.afterLaunch.trim() && (
        <Section title="After launch">
          <p className="pf-read-text">{c.afterLaunch.trim()}</p>
        </Section>
      )}
      {projects.length > 0 && (
        <Section title="Recent projects">
          {projects.map((p) => (
            <LinkRow key={p.slug} href={`/showcase/${p.slug}`} icon="file" label={p.name} meta={String(p.year)} external />
          ))}
        </Section>
      )}
    </div>
  );
}
