// What a client's or referrer's home in /c shows (Doop frame "W6 /c home"): their card, the projects shared with them,
// and, for a referrer, what they've earned, their link, the clients they sent us and who they've invited. The sums are
// the crew's own (lib/referrals/share.ts on `readLedgers`), so the two pages always agree.
import { eq, inArray } from "drizzle-orm";
import { Effect } from "effect";
import type { Viewer } from "@/lib/auth/server";
import type { GlyphState } from "@/components/platform/status-glyph";
import { Db, type Database } from "@/lib/db/db";
import { stepOf } from "@/lib/db/pipeline";
import { client, project, referrer } from "@/lib/db/schema";
import { readHandedOver } from "@/lib/handover/load";
import { iconPath } from "@/lib/icons/store";
import { yearOf } from "@/lib/invoices/number";
import { meOf, type Me } from "@/lib/people/person";
import { istDate, shortDate } from "@/lib/platform/format";
import { isOpen, stepGlyph, stepWord, type Step } from "@/lib/platform/pipeline";
import { loadFacts } from "@/lib/proposals/load";
import { readInvitesBy } from "@/lib/referrals/invite";
import type { SentInvite } from "@/lib/referrals/invite-rules";
import { readLedgers } from "@/lib/referrals/load";
import { earned, linkText, owedTo, paidOut, SHARE_PCT } from "@/lib/referrals/share";
import { hasDatabase, run } from "./runtime";

export type HomeProject = { id: string; name: string; icon: string | null; glyph: GlyphState; line: string };
export type SentClient = { clientId: string; name: string; icon: string | null; glyph: GlyphState; line: string; sharePaise: number; note: string | null };
export type HomeReferrals = {
  id: string;
  link: string;
  yearLabel: string;
  earnedYearPaise: number;
  owedPaise: number;
  paidPaise: number;
  share: number;
  /** they take it as credit on their own invoices */
  credit: boolean;
  sent: SentClient[];
  invites: SentInvite[];
};
export type Home = { me: Me; projects: HomeProject[]; referrals: HomeReferrals | null };

type Row = { p: typeof project.$inferSelect; clientName: string };

/** Each project's step, glyph and word, the way the crew's pages say them. */
async function stepsOf(db: Database, rows: Row[], todayIso: string) {
  const ids = rows.map((r) => r.p.id);
  const [facts, handed] = await Promise.all([loadFacts(db, ids, todayIso), readHandedOver(db, ids)]);
  return (r: Row) => {
    const { step } = stepOf(r.p, facts.get(r.p.id));
    const handedIso = handed.get(r.p.id);
    const done = step === "closed" && handedIso !== undefined;
    return { step, glyph: (done ? "done" : stepGlyph[step]) satisfies GlyphState as GlyphState, word: stepWord({ step, handedIso }) };
  };
}

/** Said when the next move is theirs; a request is ours to answer, whatever the project row says. */
const yours = (step: Step, ball: "us" | "client") => (isOpen(step) && step !== "request" && ball === "client" ? ", yours to look at" : "");

async function readHome(db: Database, viewer: Extract<Viewer, { kind: "client" }>, now: Date): Promise<Home> {
  const todayIso = istDate(now);
  const me = await meOf(db, viewer);
  const mine = viewer.projectIds.length ? await db.select({ p: project, clientName: client.name }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(inArray(project.id, viewer.projectIds)) : [];
  const order = new Map(viewer.projectIds.map((id, i) => [id, i]));
  mine.sort((a, b) => (order.get(a.p.id) ?? 0) - (order.get(b.p.id) ?? 0));
  const stepped = await stepsOf(db, mine, todayIso);
  const projects = mine.map((r): HomeProject => {
    const s = stepped(r);
    return { id: r.p.id, name: r.p.name, icon: iconPath(r.p.icon), glyph: s.glyph, line: `${s.word}${yours(s.step, r.p.ball)}` };
  });
  return { me, projects, referrals: viewer.referrerId ? await readReferrals(db, viewer.referrerId, now) : null };
}

async function readReferrals(db: Database, referrerId: string, now: Date): Promise<HomeReferrals | null> {
  const todayIso = istDate(now);
  const [r] = await db.select().from(referrer).where(eq(referrer.id, referrerId));
  if (!r) return null;
  const { projects, by, of } = await readLedgers(db, todayIso);
  const ledger = of(referrerId);
  const theirs = projects.filter(({ p }) => by.get(p.id) === referrerId && p.clientId !== r.clientId);
  const stepped = await stepsOf(db, theirs, todayIso);
  const clients = new Map<string, Row[]>();
  for (const row of theirs) clients.set(row.p.clientId, [...(clients.get(row.p.clientId) ?? []), row]);
  const sent = [...clients.entries()].map(([clientId, rows]): SentClient => {
    const first = rows[0]!;
    const newest = rows.at(-1)!;
    const s = stepped(newest);
    const ids = new Set(rows.map((x) => x.p.id));
    const sharePaise = ledger.workings.filter((w) => ids.has(w.projectId)).reduce((n, w) => n + w.sharePaise, 0);
    const started = rows.find((x) => x.p.startedAt)?.p.startedAt;
    return {
      clientId,
      name: first.clientName,
      icon: iconPath(newest.p.icon),
      glyph: s.glyph,
      line: started && s.step === "active" ? `Working with us since ${shortDate(istDate(started)).replace(/^\d+ /, "")}` : s.word,
      sharePaise,
      note: sharePaise === 0 ? `Came in on ${shortDate(istDate(first.p.createdAt))}. You earn once they start and pay.` : null,
    };
  });
  const year = yearOf(todayIso);
  return {
    id: r.id,
    link: linkText(r.id),
    yearLabel: `April ${year} to March ${year + 1}`,
    earnedYearPaise: earned(ledger, year),
    owedPaise: Math.max(0, owedTo(ledger)),
    paidPaise: paidOut(ledger),
    share: SHARE_PCT,
    credit: r.takes === "credit",
    sent,
    invites: await readInvitesBy(db, referrerId, now),
  };
}

/** The signed-in client's or referrer's home, or null without a database. */
export async function homeFor(viewer: Extract<Viewer, { kind: "client" }>, now = new Date()): Promise<Home | null> {
  if (!hasDatabase()) return null;
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) => readHome(db, viewer, now));
    }),
  );
}
