// The command menu's global groups, built on the server from the fixtures until the database exists (M1): every
// page in the sidebar, every client, and every invoice.
import { allNav } from "@/components/platform/admin/nav";
import type { StaticCommand } from "@/lib/platform/commands";
import { clientFixture } from "@/lib/platform/fixtures/client";
import { issuer } from "@/lib/platform/fixtures/invoices";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { formatRupees, daysBetween } from "@/lib/platform/format";
import { invoiceSlug, invoiceStatus, invoiceTotals } from "@/lib/platform/invoice";
import { stepLabel } from "@/lib/platform/pipeline";

/** The pages that exist first (Inbox, Pipeline), then the rest of the sidebar in its order. */
const goOrder = ["inbox", "pipeline"];

export function globalCommands(todayIso: string): StaticCommand[] {
  const data = pipelineFixture(todayIso);
  const go: StaticCommand[] = [...allNav]
    .sort((a, b) => {
      const ia = goOrder.indexOf(a.slug);
      const ib = goOrder.indexOf(b.slug);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map((n) => ({
      id: `go-${n.slug}`,
      group: "Go to",
      label: n.label,
      lead: { kind: "icon", name: n.icon },
      keys: ["G", n.key.toUpperCase()],
      run: { kind: "go", href: `/admin/${n.slug}` },
    }));

  // clients with a proposal out come first: they are waiting on a move; then everyone else, by name
  const waiting = (step: string) => step === "proposal" || step === "revision";
  const clients: StaticCommand[] = [...data.rows]
    .sort((a, b) => Number(waiting(b.step)) - Number(waiting(a.step)) || a.name.localeCompare(b.name))
    .map((r) => ({
      id: `client-${r.id}`,
      group: "Clients",
      label: r.name,
      sub: stepLabel[r.step],
      keywords: `${r.contact.name} ${r.description ?? r.summary}`,
      lead: { kind: "favicon", src: r.favicon },
      run: { kind: "go", href: `/admin/clients/${r.id}` },
    }));

  const invoices: StaticCommand[] = data.rows.flatMap((r) => {
    const money = clientFixture(r, data.todayIso).money;
    if (!money) return [];
    return money.invoices.map((inv): StaticCommand => {
      const status = invoiceStatus(inv, data.todayIso);
      const total = formatRupees(invoiceTotals(inv, money.profile, issuer).totalPaise);
      const late = daysBetween(inv.dueIso, data.todayIso);
      return {
        id: `invoice-${inv.number}`,
        group: "Invoices",
        label: inv.number,
        sub: `${r.name}, ${total}${status === "paid" ? ", paid" : status === "overdue" ? `, overdue ${late} ${late === 1 ? "day" : "days"}` : ""}`,
        keywords: `invoice ${inv.title}`,
        lead: { kind: "glyph", state: status },
        run: { kind: "open", href: `/admin/clients/${r.id}/invoices/${invoiceSlug(inv.number)}` },
      };
    });
  });

  return [...go, ...clients, ...invoices];
}
