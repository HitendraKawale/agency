// Who a sign-in email is for, so it can be dressed for them (lib/auth/emails/sign-in.tsx): a crew member gets their own card,
// a client the project they will land on, the one shared with them most recently, whether they are its contact or were added
// to it (`sharedWith`, the same lookup signing in uses). It decides nothing about signing in.
import { eq } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { sharedWith } from "@/lib/db/portal";
import { client, crew, project } from "@/lib/db/schema";
import { mailIconUrl } from "@/lib/icons/store";
import { cardUrl } from "@/lib/jobs/sign";
import type { SignInReader } from "./emails/sign-in";

export async function readerOf(db: Database, base: string, email: string): Promise<SignInReader> {
  const address = email.trim().toLowerCase();
  const [member] = await db.select({ name: crew.name, card: crew.card }).from(crew).where(eq(crew.email, address));
  if (member) return { kind: "crew", name: member.name, card: cardUrl(base, member.card) };
  const [newest] = await sharedWith(db, address);
  if (!newest) return null;
  const [p] = await db.select({ name: project.name, icon: project.icon, client: client.name }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(eq(project.id, newest.projectId));
  return p ? { kind: "client", email: address, project: p.name, client: p.client, icon: p.icon && mailIconUrl(base, p.icon) } : null;
}
