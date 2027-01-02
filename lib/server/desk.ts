// The client's side of a project: what the crew's side reads (app/(platform)/admin/projects), less what is the crew's own.
// Postgres when there is one, the fixtures in development without. Everything here is sent to their browser, so a row, an
// invoice and a proposal are put together field by field: something added for the crew has to be let through here first.
import type { ClientShellProps } from "@/components/platform/portal/desk/client-shell";
import { takesAnswers, type PortalProject } from "@/lib/db/portal";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { UNDO_MS } from "@/lib/jobs/outbox";
import { forTheirEyes } from "@/lib/platform/desk";
import { clientFixture } from "@/lib/platform/fixtures/client";
import { contractFixture } from "@/lib/platform/fixtures/contract";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { projectFixture } from "@/lib/platform/fixtures/project";
import { istDate } from "@/lib/platform/format";
import { portalFixtures } from "@/lib/platform/gate";
import { emptyScope } from "@/lib/platform/scope";
import type { ClientOverview } from "@/lib/platform/client";
import { storedMoney } from "@/lib/platform/money";
import type { PipelineRow } from "@/lib/platform/pipeline";
import { loadDesk } from "@/lib/projects/desk-load";
import { timeline } from "@/lib/work/plan";
import { clientBooks } from "./invoices";
import { openProject } from "./portal";
import { run } from "./runtime";

/** Whether the fixtures are what a client's pages show. */
export const deskOpen = () => portalFixtures(undefined);

const theirRow = (r: Pick<PipelineRow, "id" | "clientId" | "name" | "step" | "ball" | "favicon" | "contact"> & Pick<PipelineRow, "proposal">): PipelineRow => ({
  ...r,
  summary: "",
  source: { label: "" },
  valuePaise: null,
  ownerId: null,
  dueIso: "",
  activityIso: "",
  createdIso: "",
  activity: [],
});
const plain = { onClient: [], onUs: [], lifecycle: [], issues: [], activity: [] };

export function fixtureDesk(id: string) {
  if (!deskOpen()) return null;
  const todayIso = istDate(new Date());
  const row = pipelineFixture(todayIso).rows.find((r) => r.id === id);
  if (!row) return null;
  const whole = clientFixture(row, todayIso);
  const facts = forTheirEyes(projectFixture(row, todayIso));
  const { clientId, name, step, ball, favicon } = row;
  const record = contractFixture(id, todayIso);
  const overview: ClientOverview = { ...plain, headline: record?.versions.at(-1)?.content.title ?? row.description ?? row.name, shortName: whole.shortName, scope: emptyScope(), phases: whole.phases, money: whole.money, forClient: whole.forClient };
  const me = facts.people.find((p) => p.role === row.name)?.id ?? "client";
  return { row: theirRow({ id, clientId, name, step, ball, favicon, contact: { name: row.contact.name, role: row.contact.role } }), facts, overview, record: record && { ...record, draft: null }, todayIso, me, delivered: [], stored: null } satisfies ClientShellProps;
}

/** An invoice as it was issued to them, and what it has come to: not who of ours did what, nor which emails went. */
const theirInvoice = (i: InvoiceRecord): InvoiceRecord => ({
  id: i.id,
  kind: i.kind,
  project: { id: i.project.id, clientId: "", clientName: i.project.clientName, contactName: "", contactEmail: "" },
  number: i.number,
  title: i.title,
  paymentId: null,
  dueDays: i.dueDays,
  rev: 0,
  facts: i.facts,
  createdIso: i.issuedIso ?? "",
  createdBy: null,
  issuedIso: i.issuedIso,
  issuedBy: i.issuedBy,
  dueIso: i.dueIso,
  totalPaise: i.totalPaise,
  creditedPaise: i.creditedPaise,
  receivedPaise: i.receivedPaise,
  tdsPaise: i.tdsPaise,
  state: i.state,
  tdsPct: i.tdsPct,
  against: i.against,
  credits: i.credits,
  payments: i.payments.map((p) => ({ id: p.id, receivedPaise: p.receivedPaise, tdsPaise: p.tdsPaise, onIso: p.onIso, method: p.method, reference: p.reference, by: null, atIso: p.atIso, receipt: null })),
  email: null,
});

/** The proposal as they have it: the versions sent, and no draft. */
const theirRecord = (p: PortalProject["proposal"]): ClientShellProps["record"] => p && { number: p.number, draft: null, draftRev: 0, versions: p.versions.map((v) => ({ ...v, email: "sent" as const })), signed: p.signed };

/** Project `id` for whoever is signed in; one that isn't theirs is not found. The crew see it as the contact does, and can press nothing. */
export async function clientDesk(id: string): Promise<ClientShellProps | null> {
  if (deskOpen()) return fixtureDesk(id);
  const { project: p, viewer } = await openProject(id);
  const now = new Date();
  const looking = viewer.kind === "crew";
  const [desk, books] = await Promise.all([run(loadDesk(id, { kind: "client", settled: looking ? now : new Date(now.getTime() - UNDO_MS), ...(!looking && { email: viewer.email }) }, now)), clientBooks(id)]);
  if (!desk) return null;
  const money = books && storedMoney(books.invoices.map(theirInvoice), books.toCome);
  const named = (name: string) => `/c/${id}/${name}`;
  const more = [
    ...(p.handover?.sentIso ? [{ label: "Handover", href: named("handover") }] : []),
    ...(p.sharedIso ? [{ label: "People", href: named("people") }] : []),
    ...(p.costs.lines.length ? [{ label: "Monthly costs", href: named("costs") }] : []),
  ];
  return {
    row: theirRow({ id, clientId: "", name: p.name, step: p.step, ball: p.ball, favicon: p.icon, contact: { name: p.contactName }, ...(p.proposal && { proposal: { label: "", validUntilIso: p.proposal.untilIso } }) }),
    // one we paused because they went quiet can still be answered, and that opens it again
    facts: { ...desk.facts, stopped: !takesAnswers(p), cared: p.cared },
    overview: { ...plain, headline: p.work?.title || p.proposal?.latest.content.title || p.name, shortName: p.clientName, scope: emptyScope(), phases: p.work ? timeline(p.work, null) : [], money: money ?? undefined },
    record: theirRecord(p.proposal),
    todayIso: p.todayIso,
    me: desk.me,
    company: p.clientName,
    delivered: p.files,
    handover: p.handover?.sentIso ? { iso: p.handover.sentIso, asks: p.handover.quote.state === "asked" } : undefined,
    stored: { deeds: desk.deeds, changes: desk.changes, lastReply: null, rev: 0 },
    looking,
    iconDomain: p.iconDomain,
    more,
  };
}

/** Every section asks who is looking itself, since the layout around them doesn't run again between pages. */
export async function openDesk(id: string, path = "") {
  if (!deskOpen()) await openProject(id, path);
}
