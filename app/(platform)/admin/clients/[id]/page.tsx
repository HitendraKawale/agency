import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClientView } from "@/components/platform/client/client-view";
import { ProposalTab } from "@/components/platform/proposal/proposal-tab";
import { parseClientTab } from "@/lib/platform/client";
import { clientFixture } from "@/lib/platform/fixtures/client";
import { moneySummary, storedMoney } from "@/lib/platform/money";
import { waitingOn } from "@/lib/platform/waiting";
import { currentCrew, requireCrew } from "@/lib/auth/server";
import { may, withoutMoney } from "@/lib/crew/access";
import { sections } from "@/lib/proposals/content";
import { loadProposal } from "@/lib/proposals/load";
import { inboxData } from "@/lib/server/inbox";
import { projectBooks } from "@/lib/server/invoices";
import { pipelineData } from "@/lib/server/pipeline";
import { run } from "@/lib/server/runtime";
import { projectWork } from "@/lib/server/work";
import { withChanges } from "@/lib/changes/change";
import { firstName } from "@/lib/platform/format";
import { projectChanges } from "@/lib/server/changes";
import { projectCosts } from "@/lib/server/costs";
import { projectHandover } from "@/lib/server/handover";
import { withHandover } from "@/lib/handover/handover";
import { allApproved, asUpdate, statusLine, timeline } from "@/lib/work/plan";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[]; today?: string; section?: string | string[] }>;
};

async function load(id: string, today: string | undefined) {
  // development only: ?today=2026-12-02 renders the fixtures on the day the Doop frame "A3 Client" was drawn on
  const data = await pipelineData(today);
  const row = data.rows.find((r) => r.id === id);
  return row ? { row, data } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // the title is worked out apart from the page, so it has to check who is asking too, or it tells anyone a client's name
  const [me, { id }] = await Promise.all([currentCrew(), params]);
  return { title: (me && (await load(id, undefined))?.row.name) ?? "Client" };
}

// The Client page (A3). The tab lives in the URL (?tab=proposal), so a tab can be linked and reloaded. On Postgres the
// Proposal tab is the builder (A5), with its section in the URL too; the fixtures keep the frame's scope and estimate.
export default async function Client({ params, searchParams }: Props) {
  const [me, { id }, { tab: tabParam, today, section }] = await Promise.all([requireCrew(), params, searchParams]);
  const found = await load(id, typeof today === "string" ? today : undefined);
  if (!found) notFound();
  const { row, data } = found;
  const priced = may(me, "money");
  // the Proposal and Money tabs are prices from end to end
  const asked = parseClientTab(tabParam);
  const tab = !priced && (asked === "proposal" || asked === "money") ? "overview" : asked;
  const owner = data.crew.find((c) => c.id === row.ownerId);
  if (data.live && tab === "proposal") {
    const record = await run(loadProposal(row.id));
    return <ProposalTab row={row} record={record} owner={owner} todayIso={data.todayIso} section={sections.find((s) => s.id === section)?.id ?? "intro"} />;
  }
  const whole = clientFixture(row, data.todayIso);
  const drawn = priced ? whole : { ...withoutMoney(whole), money: undefined, estimate: undefined, paid: undefined };
  // the fixtures' cards, phases and money are drawn; a stored project's come from its Inbox item, whose move it is, its work and its invoices
  const [inbox, stored, work, changes, costs, handover] = data.live ? await Promise.all([inboxData(), projectBooks(row.id), projectWork(row.id), projectChanges(row.id), projectCosts(row.id), projectHandover(row.id)]) : [null, null, null, null, null, null];
  const books = priced ? stored : null;
  const money = books && storedMoney(books.invoices, books.toBill.billables);
  const totals = money?.invoices.length ? moneySummary(money, data.todayIso) : null;
  const overview = data.live
    ? {
        ...drawn,
        ...waitingOn(row, inbox?.items.find((i) => i.id === row.id), books?.invoices ?? [], data.todayIso, priced, work, changes?.changes, handover),
        lifecycle: withHandover(
          withChanges(drawn.lifecycle, changes?.changes ?? [], firstName(row.contact.name)),
          { sentIso: handover?.handover?.sentIso ?? null, openedIso: handover?.handover?.openedIso ?? null, finished: work !== null && allApproved(work), paused: row.step === "paused" },
          firstName(row.contact.name),
        ),
        ...(work && {
          work,
          headline: work.title || drawn.headline,
          statusLine: row.step === "active" ? (statusLine(work) ?? undefined) : undefined,
          phases: timeline(work, firstName(row.contact.name)),
          update: work.updates[0] && asUpdate(work.updates[0]),
        }),
        money: money ?? undefined,
        paid: totals ? { paidPaise: totals.paidPaise, totalPaise: totals.totalPaise } : undefined,
      }
    : drawn;
  return (
    <ClientView
      row={row}
      overview={overview}
      owner={owner}
      me={data.crew.find((c) => c.id === me.id)}
      changes={changes}
      costs={costs}
      handover={handover}
      bill={books && { toBill: books.toBill, billing: books.billing }}
      // their page is built around the proposal and the invoices, so without prices there is none to show (lib/server/portal.ts)
      theirPage={priced || (!row.proposal && !stored?.invoices.length && !costs?.any)}
      tab={tab}
      todayIso={data.todayIso}
      live={data.live}
    />
  );
}
