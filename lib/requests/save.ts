// Saving a /contact request (M1): one transaction writes the request as it was sent, the client it comes
// from (an earlier client with the same email, or a new one), a Pipeline project at step Request, and the
// project's first activity line. Nobody owns the project yet; it is due the next day in India.
//
// The idempotency key is the visit id plus a hash of the answers, so a double tap or a retried send saves
// one request, while a different request from the same tab is still saved. Requests without a visit id
// (imports, the CLI) pass their own key or none.
import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { companyDomain } from "@/content/contact";
import { isOn } from "@/lib/automations";
import { Db } from "@/lib/db/db";
import { activity, client, project, projectPerson, request } from "@/lib/db/schema";
import { iconFetchOn } from "@/lib/icons/fetch";
import { enqueue } from "@/lib/jobs/outbox";
import { addDays, istDate } from "@/lib/platform/format";
import { broughtBy } from "@/lib/referrals/link";
import { VISIT, type ContactBody } from "./body";
import { answerBy } from "./promise";

type Answers = Pick<ContactBody, "name" | "email" | "company" | "details">;

/** Where the request came from, as the site saw it. */
export type Sender = { origin: string; country: string; lines: Record<string, string> };

export type SaveOptions = {
  /** when it was sent; defaults to now (imports pass the original time) */
  at?: Date;
  /** an idempotency key to use instead of the visit's */
  idem?: string | null;
  /** already included in a digest (imports) */
  mailedAt?: Date | null;
  /** the id a referrer's link left in the visitor's browser (lib/referrals/link.ts) */
  referrerId?: string | null;
  /** tell them we have it and the day they hear back (lib/jobs/received.ts); only the live form does */
  acknowledge?: boolean;
};

export const idemKey = (visit: string, a: Answers): string | null =>
  VISIT.test(visit)
    ? `${visit}:${createHash("sha256").update(JSON.stringify([a.name, a.email, a.company, a.details])).digest("hex")}`
    : null;

/** "Saanvi Textiles" → "saanvi-textiles"; "" when nothing usable is left. */
export const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");

/** "Meera Iyer" → "MI", "kiran" → "K", "Dr. Ravi Menon" → "RM". */
export const initials = (name: string) =>
  name
    .replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => ([...w][0] ?? "").toUpperCase())
    .join("") || "?";

/** The details' first line, cut at a word to about 60 characters: the Pipeline row's summary. */
export const summaryOf = (details: string) => {
  const line = details.split("\n")[0]?.trim() ?? "";
  if (line.length <= 60) return line;
  const cut = line.slice(0, 60);
  const space = cut.lastIndexOf(" ");
  return `${space > 30 ? cut.slice(0, space) : cut}…`;
};

export type Tx = Parameters<Parameters<Db["Service"]["drizzle"]["transaction"]>[0]>[0];

/** `base`, or the first of `base-2`, `base-3`… that `table` doesn't use as an id yet. */
const freeId = async (tx: Tx, table: typeof client | typeof project, base: string) => {
  const rows = await tx
    .select({ id: table.id })
    .from(table)
    .where(or(eq(table.id, base), like(table.id, `${base}-%`)));
  const taken = new Set(rows.map((r) => r.id));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
};

/**
 * A new piece of work in the Pipeline at step Request, due the next day in India, under the client with that
 * email or a new one. /contact and New request (lib/requests/add.ts) both file through here. `known` says the client
 * was there already (lib/requests/choose.ts asks them which project it is for).
 *
 * Its icon: a known client's newest one, else the outbox job `icon:<project>` fetches one from the email's own domain
 * (lib/jobs/icon.ts), unless that is Gmail or the like.
 */
export async function fileProject(
  tx: Tx,
  work: { name: string; company: string; email: string | null; details: string; source: { label: string; referrer?: string; /** the referrer they came through (lib/referrals) */ referrerId?: string }; ownerId: string | null; at: Date },
) {
  const [byContact] = work.email
    ? await tx
        .select({ id: client.id, name: client.name })
        .from(client)
        .where(sql`lower(${client.contactEmail}) = lower(${work.email})`)
        .orderBy(desc(client.createdAt))
        .limit(1)
    : [];
  // someone the contact added to a project (lib/projects/people.ts) is that client's too
  const [byPerson] =
    !byContact && work.email
      ? await tx
          .select({ id: client.id, name: client.name })
          .from(projectPerson)
          .innerJoin(project, eq(project.id, projectPerson.projectId))
          .innerJoin(client, eq(client.id, project.clientId))
          .where(and(sql`${projectPerson.email} = lower(${work.email})`, isNull(projectPerson.removedAt)))
          .orderBy(desc(projectPerson.addedAt))
          .limit(1)
      : [];
  const known = byContact ?? byPerson;
  const clientId = known?.id ?? (await freeId(tx, client, slug(work.company || work.name) || "client"));
  const name = known?.name ?? (work.company || work.name);
  if (!known) await tx.insert(client).values({ id: clientId, name, contactName: work.name, contactEmail: work.email, createdAt: work.at });

  const projectId = await freeId(tx, project, clientId);
  const [theirs] = known
    ? await tx
        .select({ icon: project.icon, iconSource: project.iconSource })
        .from(project)
        .where(and(eq(project.clientId, clientId), isNotNull(project.icon)))
        .orderBy(desc(project.createdAt))
        .limit(1)
    : [];
  await tx.insert(project).values({
    id: projectId,
    clientId,
    name,
    summary: summaryOf(work.details),
    description: work.details,
    ownerId: work.ownerId,
    ball: "us",
    sourceLabel: work.source.label,
    referrer: work.source.referrer,
    referrerId: work.source.referrerId,
    dueOn: addDays(istDate(work.at), 1),
    createdAt: work.at,
    icon: theirs?.icon ?? null,
    iconSource: theirs?.iconSource ?? null,
  });
  const domain = work.email ? companyDomain(work.email) : null;
  if (!theirs && domain && iconFetchOn()) await enqueue(tx, { kind: "icon", key: `icon:${projectId}`, payload: { projectId, domain }, runAfter: work.at });
  return { projectId, clientId, known: Boolean(known) };
}

/**
 * Save `answers` from `sender`. Resolves `{ saved: false }` with the first request's ids when the same
 * request was saved before.
 */
export const saveRequest = Effect.fn("saveRequest")(function* (
  visit: string,
  answers: Answers,
  sender: Sender,
  options: SaveOptions = {},
) {
  const { use } = yield* Db;
  const at = options.at ?? new Date();
  const idem = options.idem !== undefined ? options.idem : idemKey(visit, answers);

  return yield* use((db) =>
    db.transaction(async (tx) => {
      if (idem) {
        // two sends of the same request at once wait here for each other, so only one gets past the check
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${idem}))`);
        const [first] = await tx.select({ id: request.id, projectId: request.projectId, answerBy: request.answerBy }).from(request).where(eq(request.idem, idem));
        if (first) return { ...first, saved: false };
      }

      const by = await broughtBy(tx, options.referrerId, answers.email);
      const { projectId, known } = await fileProject(tx, {
        name: answers.name,
        company: answers.company,
        email: answers.email,
        details: answers.details,
        source: by ? { label: "Referral", referrer: by.name, referrerId: by.id } : { label: "Contact form" },
        ownerId: null,
        at,
      });
      const first = answers.name.split(/\s+/)[0] ?? answers.name;
      await tx.insert(activity).values({ projectId, initials: initials(answers.name), text: by ? `${first} sent a request through ${by.name}'s link` : `${first} sent a request from the contact form`, at });

      const [saved] = await tx
        .insert(request)
        // field by field: a caller's object can carry more (the Worker's stored requests have their own id)
        .values({
          idem,
          name: answers.name,
          email: answers.email,
          company: answers.company,
          details: answers.details,
          origin: sender.origin,
          country: sender.country,
          lines: sender.lines,
          at,
          mailedAt: options.mailedAt ?? null,
          answerBy: options.acknowledge ? answerBy(at) : null,
          projectId,
        })
        .returning({ id: request.id, projectId: request.projectId, answerBy: request.answerBy });
      if (!saved) throw new Error("the request insert returned nothing");
      // a client we know is asked which of their projects this is for, or what to call it (lib/jobs/choose.ts)
      const asked = known && (await isOn(tx, "returning"));
      if (asked) await enqueue(tx, { kind: "choose", key: `choose:${saved.id}`, payload: { requestId: saved.id }, runAfter: at });
      // and everyone else is told we have it; one email or the other, never both
      if (options.acknowledge && !asked) await enqueue(tx, { kind: "received", key: `received:${saved.id}`, payload: { requestId: saved.id }, runAfter: at });
      return { ...saved, saved: true };
    }),
  );
});

/** The newest requests, newest first, with the project each one became. */
export const listRequests = Effect.fn("listRequests")(function* (limit = 200) {
  const { use } = yield* Db;
  return yield* use((db) => db.select().from(request).orderBy(desc(request.id)).limit(limit));
});

