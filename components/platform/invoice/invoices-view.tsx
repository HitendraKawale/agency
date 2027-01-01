"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/platform/button";
import { Choice } from "@/components/platform/choice";
import { Cursor } from "@/components/platform/cursor";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { Icon } from "@/components/platform/icon";
import { StateNotice } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { LinkTabs } from "@/components/platform/view-tabs";
import { stillToCome } from "@/lib/invoices/billable";
import { amountOf, buildInvoices, dateOf, factsLine, figuresOf, invoiceViews, stateGlyph, tdsOf, yearsOf, type InvoiceView } from "@/lib/invoices/list";
import type { ProjectToBill } from "@/lib/invoices/load";
import { yearLabel } from "@/lib/invoices/number";
import { nameOf, type InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid, stateLabel } from "@/lib/invoices/status";
import type { Command } from "@/lib/platform/commands";
import { formatRupees } from "@/lib/platform/format";
import { onInteractive } from "@/lib/platform/keys";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { NewInvoice } from "./new-invoice";
import { RecordPayment } from "./record-payment";

const href = (view: InvoiceView, year: number, now: number) => {
  const q = new URLSearchParams({ ...(view !== "all" && { view }), ...(year !== now && { year: String(year) }) }).toString();
  return `/admin/invoices${q && `?${q}`}`;
};

/**
 * A7 Invoices: what is owed across every client, then a financial year's invoices grouped by state. J and K move, Enter
 * opens one, P records a payment on the one under the cursor and C makes a new one. `initialNew` (?new=1, from Cmd K)
 * opens on that form.
 */
export function InvoicesView({ invoices, toBill, view, year, todayIso, live, initialNew = false }: { invoices: InvoiceRecord[]; toBill: ProjectToBill[]; view: InvoiceView; year: number; todayIso: string; live: boolean; initialNew?: boolean }) {
  const router = useRouter();
  const years = useMemo(() => yearsOf(invoices, todayIso), [invoices, todayIso]);
  const thisYear = yearsOf([], todayIso)[0] ?? year;
  const groups = useMemo(() => buildInvoices(invoices, view, year, todayIso), [invoices, view, year, todayIso]);
  const order = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  const figures = figuresOf(invoices, year);
  useRefresh(live);

  const [focusId, setFocusId] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const focused = order.find((i) => i.id === focusId);
  useRowMotion(scroller, order, `${view} ${year}`);
  useEffect(() => {
    if (focusId) scroller.current?.querySelector(`[data-row-id="${focusId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);
  const move = (delta: 1 | -1) => (e: KeyboardEvent) => {
    e.preventDefault();
    const at = order.findIndex((i) => i.id === focusId);
    const next = at === -1 ? (delta === 1 ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, at + delta));
    setFocusId(order[next]?.id ?? null);
  };
  const open = useCallback((id: number) => router.push(`/admin/invoices/${id}`), [router]);

  const [adding, setAdding] = useState(initialNew && live);
  // Cmd K can ask for the form while this page is already open
  const [asked, setAsked] = useState(initialNew);
  if (asked !== initialNew) {
    setAsked(initialNew);
    if (initialNew && live) setAdding(true);
  }
  const setNew = (o: boolean) => {
    setAdding(o);
    if (!o && initialNew) router.replace(href(view, year, thisYear), { scroll: false });
  };
  const [paying, setPaying] = useState<{ invoice: InvoiceRecord; open: boolean; key: number } | null>(null);
  const canPay = live && focused !== undefined && isUnpaid(focused.state);
  const pay = () => {
    if (focused && canPay) setPaying((p) => ({ invoice: focused, open: true, key: (p?.key ?? 0) + 1 }));
  };

  useKey("j, down", move(1), [order, focusId]);
  useKey("k, up", move(-1), [order, focusId]);
  useKey("enter", () => {
    if (!onInteractive() && focused) open(focused.id);
  }, [focused, open]);
  useKey("escape", () => setFocusId(null), []);
  useKey("c", (e) => {
    e.preventDefault();
    setAdding(true);
  }, [], live);
  useKey("p", (e) => {
    e.preventDefault();
    pay();
  }, [focused, canPay], canPay);

  const commands = useMemo(() => {
    if (!live) return null;
    const list: Command[] = [];
    if (canPay && focused) list.push({ id: "page-payment", group: "Invoices", label: "Record payment", sub: nameOf(focused), lead: { kind: "icon", name: "check" }, keys: ["P"], run: { kind: "page", id: "payment" } });
    list.push({ id: "page-new", group: "Invoices", label: "New invoice", lead: { kind: "icon", name: "plus" }, keys: ["C"], run: { kind: "page", id: "new" } });
    return { group: "Invoices", commands: list, hides: ["new-invoice"] };
  }, [live, canPay, focused]);
  useRegisterPageCommands(commands, (id) => {
    if (id === "new") setAdding(true);
    else if (id === "payment") pay();
  });

  const add = (
    <Button tone="primary" hint="C" onClick={() => setAdding(true)} aria-keyshortcuts="C" aria-label="New invoice" data-head-action>
      New<span className="pf-wide"> invoice</span>
    </Button>
  );

  return (
    <section className="pf-page" aria-label="Invoices">
      <header className="pf-head">
        <h1>Invoices</h1>
        <LinkTabs label="Views" active={view} tabs={invoiceViews.map((v) => ({ id: v.id, label: v.label, href: href(v.id, year, thisYear) }))} />
        <span className="pf-grow" />
        {years.length > 1 && view !== "unpaid" && (
          <Choice name="Financial year" closeOnPick value={String(year)} label={yearLabel(year)} options={years.map((y) => ({ value: String(y), label: yearLabel(y) }))} onChange={(y) => router.push(href(view, Number(y), thisYear), { scroll: false })} />
        )}
        {live && add}
      </header>

      <div className="pf-scroll pf-invoices" ref={scroller}>
        <Cursor at={focusId ? `[data-row-id="${focusId}"]` : null} shape={`${view} ${year}`} />
        {invoices.length === 0 ? (
          <div className="pf-notice">
            <StateNotice lead={<Icon name="invoice" />} title="No invoices yet" body="A client who signs a proposal gets a draft here for their first payment. You check it and issue it." action={live && add} />
          </div>
        ) : (
          <>
            <dl className="pf-figs">
              <Figure label="Unpaid" paise={figures.unpaidPaise} />
              <Figure label="Overdue" paise={figures.overduePaise} />
              <Figure label={`TDS held back in ${yearLabel(year)}`} paise={figures.tdsPaise} />
            </dl>
            <div className="pf-inv-cols" aria-hidden>
              <span className="pf-grow" />
              <span className="po">PO</span>
              <span className="tds">{view === "credit" ? "" : "TDS expected"}</span>
              <span className="due">{view === "credit" ? "Issued" : "Due"}</span>
              <span className="amt">Amount</span>
            </div>
            {groups.length === 0 && <p className="pf-empty">{view === "unpaid" ? "Nothing is unpaid." : view === "credit" ? `No credit notes in ${yearLabel(year)}.` : `Nothing in ${yearLabel(year)}.`}</p>}
            {groups.map((g) => (
              <div key={g.state} data-group-key={g.state} role="group" aria-label={view === "credit" ? "Credit notes" : stateLabel[g.state]}>
                {view !== "credit" && (
                  <div className="gh" data-pf="GroupHeader">
                    <span className="ghg">
                      <StatusGlyph state={stateGlyph[g.state]} />
                    </span>
                    <span className="ghl">{stateLabel[g.state]}</span>
                    <span className="ghc">{g.rows.length}</span>
                    <span className="ghs" />
                    <span className="ght">{formatRupees(g.totalPaise)}</span>
                  </div>
                )}
                {g.rows.map((i) => (
                  <Row key={i.id} invoice={i} todayIso={todayIso} focused={i.id === focusId} />
                ))}
              </div>
            ))}
          </>
        )}
      </div>

      {live && <NewInvoice projects={toBill} open={adding} onOpenChange={setNew} onMade={open} />}
      {paying && <RecordPayment key={paying.key} invoice={paying.invoice} todayIso={todayIso} later={stillToCome(toBill.find((p) => p.id === paying.invoice.project.id)?.billables ?? [])} open={paying.open} onOpenChange={(o) => setPaying({ ...paying, open: o })} />}
    </section>
  );
}

function Figure({ label, paise }: { label: string; paise: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{formatRupees(paise)}</dd>
    </div>
  );
}

function Row({ invoice: i, todayIso, focused }: { invoice: InvoiceRecord; todayIso: string; focused: boolean }) {
  const tds = tdsOf(i);
  const po = i.facts.to.poNumber;
  return (
    <Link href={`/admin/invoices/${i.id}`} prefetch={false} className="lr pf-inv-row" data-pf="ListRow" data-row-id={i.id} data-state="rest" data-focused={focused ? "true" : "false"}>
      <span className="lrs" />
      <span className="lrl">
        <StatusGlyph state={stateGlyph[i.state]} />
      </span>
      <span className="lrt">{nameOf(i)}</span>
      <span className="lrsub">{factsLine(i, todayIso)}</span>
      <span className="lrsp" />
      <span className="po mono" data-none={po ? undefined : ""}>
        {po || "No PO"}
      </span>
      <span className="tds mono" data-none={tds ? undefined : ""}>
        {i.kind === "credit" ? "" : tds === null ? "Not set" : tds === 0 ? "None" : formatRupees(tds)}
      </span>
      <span className="due">{dateOf(i)}</span>
      <span className="amt mono">{formatRupees(amountOf(i))}</span>
    </Link>
  );
}
