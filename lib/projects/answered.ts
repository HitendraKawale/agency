// Which of a client's messages nobody has answered yet. The Inbox (lib/inbox/load.ts) and the project's own pages
// (./desk-load.ts) both ask here, so a question can't be open in one and answered in the other. Pure.
import type { Change } from "@/lib/changes/change";
import { notRight, type Work } from "@/lib/work/plan";

/** A message as both loaders have it. `answers` is the client's message one of ours answers, null for everything before it, or its own id when it answers nothing. */
export type Exchanged = { id: number; crewId: string | null; anchor: string | null; at: Date; answers: number | null; fixedAt: Date | null };

/**
 * What answers a message besides a reply: when we last sent a version or said by hand that the move is theirs, the messages a
 * price was given for, and when what they sent back was ready again, by its title. A price answers the message it is for and
 * no other, so a question about something else stays open.
 */
export type Elsewhere = { sentAt: Date | null; priced: ReadonlySet<number>; readyAt: ReadonlyMap<string, Date> };

/** The same from what both loaders have read. `whole` is the moments that answered everything before them. A price that was withdrawn answers nothing. */
export function answersElsewhere(x: { whole: readonly Date[]; changes: readonly Change[]; work: Work | null | undefined; approvedAt: ReadonlyMap<string, Date> }): Elsewhere {
  const shown = x.changes.filter((c) => c.state !== "draft" && c.state !== "withdrawn");
  const ready = [
    ...(x.work?.phases ?? []).map((p) => [p.name, (p.approved && x.approvedAt.get(p.id)) || p.askedAtIso] as const),
    ...shown.map((c) => [c.title, c.doneAtIso ?? c.ready?.atIso] as const),
  ];
  return {
    sentAt: x.whole.toSorted((a, b) => a.getTime() - b.getTime()).at(-1) ?? null,
    priced: new Set(shown.flatMap((c) => (c.messageId === null ? [] : [c.messageId]))),
    readyAt: new Map(ready.flatMap(([title, at]) => (at ? [[title, new Date(at)] as const] : []))),
  };
}

/** An audit row that says by hand the move is theirs: whatever they had written is dealt with. */
export const handed = (a: { action: string; after: Record<string, unknown> }) => a.action === "ball" && a.after.ball === "client";

/** The client's messages with no answer, oldest first. `said` is in the order it was written. */
export function unansweredIn<M extends Exchanged>(said: readonly M[], { sentAt, priced, readyAt }: Elsewhere): M[] {
  const again = new Map([...readyAt].map(([title, at]) => [notRight(title), at]));
  return said.filter((m, i) => {
    // saying a problem is mended answers whoever told us about it
    if (m.crewId || m.fixedAt || priced.has(m.id)) return false;
    if (sentAt && sentAt >= m.at) return false;
    const ready = m.anchor === null ? undefined : again.get(m.anchor);
    if (ready && ready > m.at) return false;
    return !said.slice(i + 1).some((r) => r.crewId && (r.answers === null || r.answers === m.id));
  });
}
