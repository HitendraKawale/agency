"use client";

import Link from "next/link";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink } from "@/components/platform/button";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import { useViewer } from "@/components/platform/viewer";
import { isUnpaid, owed, stateLabel, type InvoiceState } from "@/lib/invoices/status";
import { daysBetween, formatRupees, shortDate } from "@/lib/platform/format";
import { Pay, Referral } from "@/components/platform/portal/desk/pay";
import { cn } from "@/lib/utils";
import { BudgetDonut } from "./budget-donut";
import { Body, None, Panel } from "./panel";
import { usePapers } from "./papers";
import { useProject } from "./project-provider";

const glyph: Record<InvoiceState, GlyphState> = { draft: "draft", issued: "issued", part: "issued", overdue: "overdue", paid: "paid", credited: "closed" };

export function Money() {
  const { side, row, overview, money: books, claims, received, act, live, lead, todayIso } = useProject();
  const client = side === "client";
  const papers = usePapers();
  const show = useViewer();
  const due = client ? books?.all.invoices.find((i) => isUnpaid(i.state) && !claims.has(i.id)) : undefined;
  if (!useMay("money")) return <Body><None>Prices aren&apos;t open to you.</None></Body>;
  if (!books) return <Body><None>The price shows here once the contract is signed.</None></Body>;
  const { all: money, sum } = books;
  return (
    <Body className="grid gap-2.5">
      {!client && (
      <div className="grid gap-2.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Price" note={money.tax.word === "No GST" ? undefined : `with ${money.tax.word}`} className="lg:p-6">
          <BudgetDonut paidPaise={sum.paidPaise} leftPaise={sum.totalPaise - sum.paidPaise} falls />
        </Panel>
        <Panel title="What remains" className="lg:p-6">
          <dl className="grid gap-4">
            {[
              ["Owed now", sum.owedPaise, sum.overdueDays ? `${sum.overdueDays} ${sum.overdueDays === 1 ? "day" : "days"} late` : null],
              ["Still to invoice", sum.toComePaise, null],
              ["Held back as TDS", sum.tdsPaise, "Counted as paid"],
            ].map(([name, paise, note]) => (
              <div key={String(name)}>
                <dt className="text-[13px] text-faint">{name}</dt>
                <dd className="mt-0.5 text-[22px] font-semibold tracking-[-0.03em] tabular-nums text-ink">{formatRupees(Number(paise))}</dd>
                {note && <dd className="text-[13px] text-faint">{note}</dd>}
              </div>
            ))}
          </dl>
        </Panel>
      </div>
      )}
      {due && (
        <Panel title={`Pay for ${due.title}`} className="lg:p-6">
          <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
            <div>
              <p className="text-[44px] font-semibold leading-none tracking-[-0.05em] tabular-nums text-ink">{formatRupees(owed(due))}</p>
              {due.dueIso && <p className={due.state === "overdue" ? "mt-2 text-[13px] text-state-attention" : "mt-2 text-[13px] text-faint"}>{due.state === "overdue" ? `It was due on ${shortDate(due.dueIso)}` : `Due on ${shortDate(due.dueIso)}`}</p>}
            </div>
            <Pay invoice={due} />
          </div>
        </Panel>
      )}
      <div className={cn("grid gap-2.5", client && "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}>
      <Panel title={due ? "Other payments" : "Payments"} note={money.tax.word === "No GST" ? undefined : `with ${money.tax.word}`}>
        <ul className="-mx-2">
          {money.toInvoice.map((t) => (
            <li key={`${t.title}${t.label}`} className="flex h-11 items-center gap-3 px-2 text-[13px]">
              <StatusGlyph state="draft" />
              <span className="font-medium text-ink-1">{t.title}</span>
              <span className="truncate text-faint">{client ? `Later, ${t.label}` : `Not invoiced, ${t.label}`}</span>
              <span className="ml-auto tabular-nums text-ink-1">{formatRupees(t.amountPaise)}</span>
              {/* made where the client's billing details are */}
              {live && !client && <ButtonLink href={`/admin/clients/${row.id}?tab=money`}>Draft it</ButtonLink>}
            </li>
          ))}
          {/* what there is to pay is over this, with how */}
          {money.invoices.filter((i) => i !== due).map((i) => {
            const doc = papers.invoice(i);
            const cls = "flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors duration-150 hover:bg-raised hover:duration-0";
            const inside = (
              <>
                {/* they say it is paid, so it isn't late while we look */}
                <StatusGlyph state={client && claims.has(i.id) ? "issued" : glyph[i.state]} />
                <span className="flex min-w-0 gap-x-3 max-sm:flex-col">
                  <span className="font-medium text-ink-1">{i.title}</span>
                  <span className="text-faint max-sm:break-words sm:truncate">
                    {claims.has(i.id) ? (client ? `${lead?.name ?? "We"} ${lead ? "is" : "are"} checking that it arrived` : `Said to be paid${claims.get(i.id) ? `, reference ${claims.get(i.id)}` : ""}`) : i.state === "overdue" && i.dueIso ? `${daysBetween(i.dueIso, todayIso)} days late` : stateLabel[i.state]}
                    {client && i.payments.some((p) => p.tdsPaise > 0) && `, ${formatRupees(i.payments.reduce((n, p) => n + p.tdsPaise, 0))} of it as TDS`}
                    {i.issuedIso && `, sent ${shortDate(i.issuedIso)}`}
                  </span>
                </span>
                <span className="ml-auto tabular-nums text-ink-1">{formatRupees(i.state === "part" ? owed(i) : i.totalPaise)}</span>
              </>
            );
            return (
            <li key={i.id} className="relative flex items-center">
              {/* the crew's row opens the invoice's own page, where it is worked on */}
              {client && doc ? <button type="button" className={cls} onClick={() => show([doc])}>{inside}</button> : <Link href={`/admin/invoices/${i.id}`} className={cls}>{inside}</Link>}
              {/* a stored invoice is paid on its own page, with the date and the bank's reference */}
              {isUnpaid(i.state) && live && !client && (
                <span className="flex gap-1.5 px-2">
                  {claims.has(i.id) && <Button onClick={() => void act({ kind: "unpaid", invoice: i.id }, "It is waiting on them again")}>Not here yet</Button>}
                  <ButtonLink tone={claims.has(i.id) ? "primary" : "quiet"} href={`/admin/invoices/${i.id}`}>Record payment</ButtonLink>
                </span>
              )}
              {isUnpaid(i.state) && !live && !client && (
                <span className="px-2">
                  <Button tone={claims.has(i.id) ? "primary" : "quiet"} onClick={(e) => {
                    // the button goes once it is paid
                    e.currentTarget.closest("li")?.querySelector("a")?.focus({ preventScroll: true });
                    received(i);
                  }}>Record payment</Button>
                </span>
              )}
            </li>
            );
          })}
        </ul>
      </Panel>
      {client && (
        <Panel title="The whole price">
          <BudgetDonut paidPaise={sum.paidPaise} leftPaise={sum.totalPaise - sum.paidPaise} />
        </Panel>
      )}
      </div>
      {money.maintenance && (
        <Panel title={`${formatRupees(money.maintenance.lines.reduce((n, l) => n + l.monthlyPaise, 0))} each month once it is live`} note={`from ${shortDate(money.maintenance.startsIso)}`}>
          <ul>
            {money.maintenance.lines.map((l) => (
              <li key={l.name} className="flex h-9 items-center gap-3 text-[13px]">
                <span className="font-medium text-ink-1">{l.name}</span>
                <span className="truncate text-faint">{l.what}</span>
                <span className="ml-auto tabular-nums text-ink-1">{formatRupees(l.monthlyPaise)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {client && overview.forClient?.referral && <Referral of={overview.forClient.referral} />}
    </Body>
  );
}
