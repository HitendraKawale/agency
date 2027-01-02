// What someone sends with a message, or in answer to something we asked for (table `attachment`): photos, voice notes and
// files, kept in our own Postgres. Each is uploaded on its own first (app/files/route.ts), because a request to a function can
// carry 4.5 MB, and the message then names it. One that is never sent is deleted a day later.
import { and, count, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { attachment, project, projectLink } from "@/lib/db/schema";
import type { Piece } from "@/lib/platform/desk";
import type { Editor } from "@/lib/projects/edit";
import type { Tx } from "@/lib/requests/save";
import { MAX_FILE_BYTES, MAX_FILES, TOO_BIG } from "./file-limits";
import { personOn } from "./people";
import { refused, transact, type Outcome } from "./transact";

/** On one project, sent or not. */
const MAX_PROJECT = 500;
const WAITING_MS = 24 * 3_600_000;

const FULL = "This project has no room for more files. Send a link instead.";

/** Where a page finds one. Whoever opens it has to be signed in and on the project. */
export const filePath = (id: string) => `/files/${id}`;

/** A file as the pages have it. */
export const pieceOf = (a: Pick<typeof attachment.$inferSelect, "id" | "name" | "kind" | "seconds" | "peaks">): Piece => ({ id: a.id, name: a.name, kind: a.kind, src: filePath(a.id), ...(a.seconds !== null && { seconds: a.seconds }), ...(a.peaks && { peaks: a.peaks }) });

const pictures = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const sounds = new Set(["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/aac", "audio/wav"]);
const startsWith = (bytes: Uint8Array, text: string, from = 0) => Buffer.from(bytes.subarray(from, from + text.length)).toString("latin1") === text;

/** What a browser may show as what it says it is. Anything else is kept as a plain file, which only downloads. */
export function kindOf(type: string, bytes: Uint8Array): { kind: Piece["kind"]; type: string } {
  const plain = type.split(";")[0]?.trim().toLowerCase() ?? "";
  const real =
    (plain === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8) ||
    (plain === "image/png" && startsWith(bytes, "PNG", 1)) ||
    (plain === "image/webp" && startsWith(bytes, "WEBP", 8)) ||
    (plain === "image/gif" && startsWith(bytes, "GIF8"));
  if (pictures.has(plain) && real) return { kind: "image", type: plain };
  if (plain === "application/pdf" && startsWith(bytes, "%PDF")) return { kind: "pdf", type: plain };
  if (sounds.has(plain)) return { kind: "voice", type: plain };
  return { kind: "file", type: "application/octet-stream" };
}

/** Who is sending: one of the crew, or someone of the client's by the address they signed in with. */
export type Sender = { kind: "crew"; by: Editor } | { kind: "client"; email: string };
/** The same as a file's row keeps it. */
export type Author = { crewId: string } | { clientName: string };

export type NewFile = { name: string; type: string; bytes: Uint8Array; seconds: number | null; peaks: number[] | null };

/** Keep a file for project `projectId`, before the message it goes with. */
export const keepFile = Effect.fn("keepFile")(function* (input: { projectId: string; from: Sender; file: NewFile; now?: Date }) {
  const { projectId, from, file, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ id: string }>> => {
    if (file.bytes.length === 0) return refused("That file is empty.");
    if (file.bytes.length > MAX_FILE_BYTES) return refused(TOO_BIG);
    const [p] = await tx.select({ sharedAt: project.sharedAt, deletedAt: project.deletedAt }).from(project).where(eq(project.id, projectId));
    if (!p || p.deletedAt) return refused("That project is gone.");
    const person = from.kind === "client" ? (p.sharedAt ? await personOn(tx, projectId, from.email) : null) : null;
    if (from.kind === "client" && !person) return refused("That project isn't shared with you.");
    const [held] = await tx.select({ n: count() }).from(attachment).where(eq(attachment.projectId, projectId));
    if ((held?.n ?? 0) >= MAX_PROJECT) return refused(FULL);
    const id = crypto.randomUUID();
    const author = from.kind === "crew" ? { crewId: from.by.id } : { clientName: person?.name ?? "" };
    await tx.insert(attachment).values({
      id,
      projectId,
      ...kindOf(file.type, file.bytes),
      ...author,
      name: file.name.trim().slice(0, 120) || "File",
      bytes: Buffer.from(file.bytes),
      seconds: file.seconds === null ? null : Math.max(0, Math.round(file.seconds)),
      peaks: file.peaks?.slice(0, 120).map((n) => Math.min(1, Math.max(0, n))) ?? null,
      at: now,
    });
    return { kind: "done", id };
  });
});

/** Why `ids` can't go with what `author` is sending, or null: each has to be from their side, on this project and not sent yet. */
export async function cantSend(tx: Tx, projectId: string, ids: readonly string[], author: Author): Promise<string | null> {
  if (ids.length === 0) return null;
  if (ids.length > MAX_FILES || new Set(ids).size !== ids.length) return `a message has up to ${MAX_FILES} files`;
  // any of us may send what one of us kept as a resource
  const mine = "crewId" in author ? isNotNull(attachment.crewId) : eq(attachment.clientName, author.clientName);
  const found = await tx.select({ id: attachment.id }).from(attachment).where(and(inArray(attachment.id, [...ids]), eq(attachment.projectId, projectId), isNull(attachment.messageId), isNull(attachment.needId), mine));
  return found.length === ids.length ? null : "a file isn't there any more";
}

/** They went with a message, or with something the client owed us. Ask `cantSend` first. */
export const attach = async (tx: Tx, ids: readonly string[], to: { messageId: number } | { needId: string }) => {
  if (ids.length) await tx.update(attachment).set(to).where(inArray(attachment.id, [...ids]));
};

/** Delete what was uploaded more than a day ago and never sent, unless it was kept as a resource (./links.ts) or is in a document (./docs.ts). */
export const dropUnsent = (db: Pick<Database, "delete">, now: Date) =>
  db.delete(attachment).where(and(isNull(attachment.messageId), isNull(attachment.needId), isNull(attachment.docId), lt(attachment.at, new Date(now.getTime() - WAITING_MS)), sql`not exists (select 1 from ${projectLink} where ${projectLink.attachmentId} = ${attachment.id})`));

/** A file with its bytes, and the project whose people may open it. */
export const loadFile = Effect.fn("loadFile")(function* (id: string) {
  const { use } = yield* Db;
  const [row] = yield* use((db) =>
    db
      .select({ projectId: attachment.projectId, messageId: attachment.messageId, needId: attachment.needId, name: attachment.name, kind: attachment.kind, type: attachment.type, bytes: attachment.bytes, clientName: attachment.clientName, at: attachment.at, sharedAt: project.sharedAt, deletedAt: project.deletedAt })
      .from(attachment)
      .innerJoin(project, eq(project.id, attachment.projectId))
      .where(eq(attachment.id, id)),
  );
  return row ?? null;
});

/** Whether `email` may open a file of project `projectId`, which has to be shared with them. */
export const mayOpen = Effect.fn("mayOpen")(function* (projectId: string, email: string) {
  const { use } = yield* Db;
  return (yield* use((db) => personOn(db, projectId, email))) !== null;
});
