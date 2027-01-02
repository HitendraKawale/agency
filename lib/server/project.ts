// A stored project for its own pages in /admin (/admin/projects/<id>): what both sides did (lib/projects/desk-load.ts), and
// around it what the Client page reads too, so the two never say different things.
import { Effect } from "effect";
import type { Given } from "@/components/platform/projects/project-provider";
import { isOn } from "@/lib/automations";
import type { Change } from "@/lib/changes/change";
import { Db } from "@/lib/db/db";
import type { ClientOverview, WaitingItem } from "@/lib/platform/client";
import { plainOverview } from "@/lib/platform/fixtures/client";
import { firstName } from "@/lib/platform/format";
import type { InboxItem } from "@/lib/platform/inbox";
import { storedMoney } from "@/lib/platform/money";
import type { PipelineRow } from "@/lib/platform/pipeline";
import { sectionHref } from "@/lib/platform/project";
import { waitingOn } from "@/lib/platform/waiting";
import { changeStrand, loadDesk, phaseStrand } from "@/lib/projects/desk-load";
import { timeline } from "@/lib/work/plan";
import { projectChanges } from "./changes";
import { projectContract } from "./contract";
import { projectHandover } from "./handover";
import { inboxData } from "./inbox";
import { projectBooks } from "./invoices";
import { run } from "./runtime";

/** Whether the digest of updates is on. */
const updatesGo = Effect.gen(function* () {
  const { use } = yield* Db;
  return yield* use((db) => isOn(db, "updates"));
});

type Stored = Pick<Given, "digest" | "facts" | "overview" | "record" | "delivered" | "stored">;

/** Null when the project isn't there. `row` has its prices out already for someone who may not see them (`pipelineData`). */
export async function storedProject(row: PipelineRow, todayIso: string, priced: boolean): Promise<Stored | null> {
  const [desk, contract, books, inbox, changes, handover, digest] = await Promise.all([run(loadDesk(row.id, { kind: "crew", priced })), projectContract(row.id), priced ? projectBooks(row.id) : null, inboxData(), projectChanges(row.id), projectHandover(row.id), run(updatesGo)]);
  if (!desk) return null;
  const { work } = desk;
  const item = inbox.items.find((i) => i.id === row.id);
  const sides = waitingOn(row, item, books?.invoices ?? [], todayIso, priced, work, changes?.changes, handover);
  const card = (w: WaitingItem) => cardHere(w, row.id, item, changes?.changes ?? []);
  const overview: ClientOverview = {
    ...plainOverview(row),
    headline: work?.title || contract?.record.versions.at(-1)?.content.title || row.description || row.summary,
    onUs: sides.onUs.flatMap(card),
    onClient: sides.onClient.flatMap(card),
    phases: work ? timeline(work, firstName(row.contact.name)) : [],
    money: (books && storedMoney(books.invoices, books.toBill.billables)) ?? undefined,
  };
  return { digest, facts: desk.facts, overview, record: contract?.record ?? null, delivered: handover?.files ?? [], stored: { deeds: desk.deeds, changes: desk.changes, lastReply: desk.lastReply, rev: row.rev ?? 0 } };
}

/**
 * A card of the Client page's as the project's own Overview has it: a link to where it is done, since these pages have their
 * own buttons. None for what the Overview works out from the two sides itself (project-provider.tsx): what they wrote or
 * say they paid, and work that is being built or tried.
 */
function cardHere(w: WaitingItem, id: string, item: InboxItem | undefined, changes: readonly Change[]): WaitingItem[] {
  const { action, id: wid, glyph, title, body } = w;
  const card = { id: wid, glyph, title, body };
  const to = (label: string, href: string): WaitingItem[] => [{ ...card, action: { label, href } }];
  if (action && "href" in action) return item && item.kind !== "request" && !item.unsent && action.href.startsWith("/admin/inbox") ? [] : w.id.startsWith("claim-") ? [] : to(action.label, action.href);
  if (w.id.startsWith("approve-")) return [];
  const phase = /^phase-(.+)$/.exec(w.id)?.[1];
  if (phase) return to("Open it", `${sectionHref(id, "activity")}?line=${phaseStrand(phase)}`);
  const change = changes.find((c) => w.id === `change-${c.id}`);
  if (change?.state === "accepted") return [];
  if (change?.state === "sent") return to("Open it", `${sectionHref(id, "activity")}?line=${changeStrand(change.id)}`);
  return action ? to("Open", `/admin/clients/${id}`) : [card];
}
