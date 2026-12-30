// Where a client's answer to our email goes: whoever wrote it, or an admin once the writer has left the crew. Without this
// their waiting emails would never go, and sending one again wouldn't help.
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { crew } from "@/lib/db/schema";

export async function answersTo(db: Database, writer: string | null): Promise<string | null> {
  if (writer) return writer;
  const [admin] = await db.select({ email: crew.email }).from(crew).where(and(eq(crew.role, "admin"), isNotNull(crew.email))).orderBy(asc(crew.id)).limit(1);
  return admin?.email ?? null;
}

/** Who an email that no one pressed for is from: the first of `ids` still in the crew, or else an admin. Null when there is nobody who could be answered. */
export async function signerOf(db: Database, ids: readonly (string | null | undefined)[]): Promise<{ id: string; from: string; replyTo: string } | null> {
  const people = await db.select({ id: crew.id, name: crew.name, email: crew.email, role: crew.role }).from(crew).where(isNull(crew.removedAt)).orderBy(asc(crew.id));
  const by = ids.map((id) => people.find((c) => c.id === id)).find((c) => c !== undefined) ?? people.find((c) => c.role === "admin" && c.email);
  const replyTo = await answersTo(db, by?.email ?? null);
  return by && replyTo ? { id: by.id, from: by.name, replyTo } : null;
}
