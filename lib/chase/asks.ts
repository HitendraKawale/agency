// What a client has in front of them on a project, as the emails about a quiet one list it: the same things their page in /c
// says are waiting on them, but for invoices, which have reminders of their own.
import { readProjectChanges } from "@/lib/changes/load";
import { isWaiting } from "@/lib/changes/change";
import type { Database } from "@/lib/db/db";
import { UNDO_MS } from "@/lib/jobs/outbox";
import { formatRupees, istDate, shortDate } from "@/lib/platform/format";
import { total } from "@/lib/proposals/content";
import { readProposal, readSaid } from "@/lib/proposals/load";
import { turnsSince, validUntil } from "@/lib/proposals/moment";
import { readProjectWork } from "@/lib/work/load";
import { askedPhase, needDue, needsNow, nextPhase } from "@/lib/work/plan";

export type Ask = { title: string; sub: string; body: string };

const cut = (s: string) => (s.length > 280 ? `${s.slice(0, 279).trimEnd()}…` : s);

/** `title` is what the project is called to them; null before a proposal has given it a name. */
export async function readAsks(db: Database, projectId: string, now: Date): Promise<{ title: string | null; asks: Ask[] }> {
  const settled = new Date(now.getTime() - UNDO_MS);
  const todayIso = istDate(now);
  const [work, changes, record, messages] = await Promise.all([readProjectWork(db, projectId, settled), readProjectChanges(db, projectId, settled), readProposal(db, projectId), readSaid(db, projectId)]);
  const said = messages.filter((m) => m.from === "client" || m.atIso <= settled.toISOString());
  const version = record?.versions.findLast((v) => v.sentAtIso <= settled.toISOString());
  const day = (iso: string) => shortDate(istDate(new Date(iso)));
  const asks: Ask[] = [];

  const asked = work && askedPhase(work);
  if (work && asked?.askedAtIso) {
    const next = nextPhase(work);
    asks.push({ title: `${asked.name}, to approve`, sub: `Asked on ${day(asked.askedAtIso)}`, body: `Look through it and approve it, or tell us what isn't right.${next ? ` ${next.name} starts once you approve.` : ""}` });
  }
  for (const c of changes.filter(isWaiting)) {
    asks.push({ title: c.title, sub: `A change we priced at ${formatRupees(c.pricePaise ?? 0)}${c.sentAtIso ? ` on ${day(c.sentAtIso)}` : ""}`, body: "Accept it or say not now. If you say not now, the scope and price stay as they are." });
  }
  for (const n of work ? needsNow(work, todayIso) : []) asks.push({ title: n.label, sub: needDue(n, todayIso), body: "Send it to us, then say so on the project page with where it is." });

  if (record && version && !record.signed) {
    const until = validUntil(version.validUntilIso, turnsSince(said, new Date(version.sentAtIso)), todayIso);
    asks.push({
      title: version.content.title.trim(),
      sub: `Proposal ${record.number}, version ${version.version}, ${formatRupees(total(version.content))}`,
      body: until < todayIso ? `The last day to accept it was ${shortDate(until)}. Ask us for new dates if you still want it.` : `Accept it, ask us about it or ask for changes. You can accept it until ${shortDate(until)}.`,
    });
  }
  if (asks.length === 0) {
    const last = said.at(-1);
    asks.push(last?.from === "crew" ? { title: "Your answer to our last message", sub: `From ${last.name} on ${day(last.atIso)}`, body: cut(last.body) } : { title: "Your answer", sub: "", body: "We can't go further until we hear from you." });
  }
  return { title: work?.title || version?.content.title.trim() || null, asks };
}
