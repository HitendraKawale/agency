// Where a client's answer to our email goes: whoever wrote it, or an admin once the writer has left the crew. Without this
// their waiting emails would never go, and sending one again wouldn't help.
import { and, asc, eq, isNotNull } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { crew } from "@/lib/db/schema";

export async function answersTo(db: Database, writer: string | null): Promise<string | null> {
  if (writer) return writer;
  const [admin] = await db.select({ email: crew.email }).from(crew).where(and(eq(crew.role, "admin"), isNotNull(crew.email))).orderBy(asc(crew.id)).limit(1);
  return admin?.email ?? null;
}
