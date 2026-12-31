// Someone outside the crew, as they are on their card: a client, someone added to a project, or a referrer, once they
// have signed in (table `person`, keyed by their lowercase address). Their first visit (components/platform/sign-in/
// first-visit.tsx) writes the name, the photo and the card; the handshake at its end writes `welcomed_at`, so it plays
// once per person. Only the person themselves writes their own row: every caller passes the signed-in viewer's address.
import { eq, sql } from "drizzle-orm";
import { isStyle, styleOf, type PassStyle } from "@/lib/crew/pass";
import type { Database } from "@/lib/db/db";
import { client, person, project } from "@/lib/db/schema";
import { keepPhoto, photoPath, type MadePhoto } from "./photo";

/** What someone outside the crew is to us, as their card prints it. */
export type Role = { kind: "client"; client: string } | { kind: "referrer" } | { kind: "both" };
export const roleLine = (r: Role) => (r.kind === "client" ? `Client, ${r.client}` : r.kind === "referrer" ? "Referrer" : "Client and referrer");

/** A card outside the crew: the same pictures (lib/crew/pass.ts), their photo and what they are to us. */
export type PersonCard = { name: string; style: PassStyle; photo: string | null; role: string };

export type Me = PersonCard & {
  email: string;
  /** the name as they gave it, which the card shortens to the first word */
  fullName: string;
  /** null until they have shaken hands, the end of their first visit */
  welcomedIso: string | null;
  /** they have chosen a card, which the first visit asks for once */
  picked: boolean;
};

const tidyName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, 60);
const firstWord = (name: string) => name.split(" ")[0] ?? name;

/** The row for `email`, or undefined before their first visit. */
export async function readPerson(db: Database, email: string) {
  const [row] = await db.select().from(person).where(eq(person.email, email.toLowerCase()));
  return row;
}

/** Their role from what signing in found: the client of their newest shared project, a referrer, or both. */
export async function roleOf(db: Database, who: { projectIds: readonly string[]; referrerId: string | null }): Promise<Role> {
  const [newest] = who.projectIds;
  if (!newest) return { kind: "referrer" };
  if (who.referrerId) return { kind: "both" };
  const [c] = await db.select({ name: client.name }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(eq(project.id, newest));
  return { kind: "client", client: c?.name ?? "" };
}

/** Who `viewer` is on their card; `name` is what signing in knows them by, until they give their own. */
export async function meOf(db: Database, viewer: { email: string; name: string; projectIds: readonly string[]; referrerId: string | null }): Promise<Me> {
  const [row, role] = await Promise.all([readPerson(db, viewer.email), roleOf(db, viewer)]);
  const fullName = row?.name ?? viewer.name;
  return {
    email: viewer.email.toLowerCase(),
    fullName,
    name: firstWord(fullName),
    style: styleOf(row?.pass, fullName),
    photo: photoPath(row?.photo),
    role: roleLine(role),
    welcomedIso: row?.welcomedAt?.toISOString() ?? null,
    picked: isStyle(row?.pass),
  };
}

export type PersonChange = { name?: string; pass?: string; photo?: MadePhoto | null };

/** Save what `email` changed on their card. A name must have something in it, and a card must be one of ours. */
export async function savePerson(db: Database, email: string, change: PersonChange, fallbackName: string, now = new Date()): Promise<{ ok: true } | { ok: false; message: string }> {
  const name = change.name === undefined ? undefined : tidyName(change.name);
  if (name === "") return { ok: false, message: "Your name can't be empty." };
  if (change.pass !== undefined && !isStyle(change.pass)) return { ok: false, message: "That isn't one of our cards." };
  if (change.photo) await keepPhoto(db, change.photo);
  const set = {
    ...(name !== undefined && { name }),
    ...(change.pass !== undefined && { pass: change.pass }),
    ...(change.photo !== undefined && { photo: change.photo?.hash ?? null }),
    updatedAt: now,
  };
  await db
    .insert(person)
    .values({ email: email.toLowerCase(), name: name ?? tidyName(fallbackName), pass: change.pass ?? null, photo: change.photo?.hash ?? null, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: person.email, set });
  return { ok: true };
}

/** They shook hands, or left half way: the first visit is over for good. The first time counts. */
export async function welcome(db: Database, email: string, fallbackName: string, now = new Date()) {
  await db
    .insert(person)
    .values({ email: email.toLowerCase(), name: tidyName(fallbackName), welcomedAt: now, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: person.email, set: { welcomedAt: sql`coalesce(${person.welcomedAt}, ${now.toISOString()}::timestamptz)` } });
}
