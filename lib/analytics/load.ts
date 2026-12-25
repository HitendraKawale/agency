// Every request that isn't spam and how far it got, for /admin/analytics (lib/analytics/numbers.ts does the counting).
// Invoices come from lib/invoices/load.ts, so the money here is the money on Invoices.
import { asc, desc, eq, isNotNull, notInArray } from "drizzle-orm";
import { Effect } from "effect";
import { readAccepted } from "@/lib/changes/load";
import { Db } from "@/lib/db/db";
import { acceptance, project, proposalVersion, request } from "@/lib/db/schema";
import { istDate } from "@/lib/platform/format";
import { planTotal } from "@/lib/proposals/content";
import type { Deal } from "./numbers";

export const loadDeals = Effect.fn("loadDeals")(function* () {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<Deal[]> => {
    const [projects, first, newest, signed, accepted] = await Promise.all([
      db
        .select({ id: project.id, source: project.sourceLabel, referrerId: project.referrerId, at: project.createdAt })
        .from(project)
        .where(notInArray(project.id, db.select({ id: request.projectId }).from(request).where(isNotNull(request.spamAt))))
        .orderBy(asc(project.createdAt)),
      db.selectDistinctOn([proposalVersion.projectId], { projectId: proposalVersion.projectId, at: proposalVersion.sentAt }).from(proposalVersion).orderBy(proposalVersion.projectId, asc(proposalVersion.version)),
      db.selectDistinctOn([proposalVersion.projectId], { projectId: proposalVersion.projectId, paise: proposalVersion.totalPaise }).from(proposalVersion).orderBy(proposalVersion.projectId, desc(proposalVersion.version)),
      db.select({ projectId: acceptance.projectId, at: acceptance.at, plan: acceptance.plan, content: proposalVersion.content }).from(acceptance).innerJoin(proposalVersion, eq(proposalVersion.id, acceptance.versionId)),
      readAccepted(db),
    ]);
    const sentAt = new Map(first.map((v) => [v.projectId, v.at]));
    const priced = new Map(newest.map((v) => [v.projectId, v.paise]));
    const agreed = new Map(signed.map((s) => [s.projectId, s]));
    // changes accepted after signing are signed money as well, and can be invoiced
    const added = new Map<string, number>();
    for (const c of accepted) added.set(c.projectId, (added.get(c.projectId) ?? 0) + c.pricePaise);
    return projects.map((p): Deal => {
      const sent = sentAt.get(p.id);
      const signature = agreed.get(p.id);
      return {
        projectId: p.id,
        // a referrer's link brings people to the contact form, and it was still a referral
        source: p.referrerId ? "Referral" : p.source,
        askedIso: istDate(p.at),
        proposedIso: sent ? istDate(sent) : null,
        proposedPaise: priced.get(p.id) ?? 0,
        signedIso: signature ? istDate(signature.at) : null,
        signedPaise: signature ? planTotal(signature.content, signature.plan) + (added.get(p.id) ?? 0) : 0,
      };
    });
  });
});
