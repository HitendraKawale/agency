// /c shows the fixtures (Priya at Lumen, drawn to match the Doop frames) only in development: on a pinned
// ?today=, or when there is no database. Everywhere else /c reads Postgres behind client sign-in
// (lib/db/portal.ts), and the sub-pages that only fixtures fill yet (proposal, invoices, costs, changes) are not
// found. `clientProject` (lib/platform/fixtures/portal.ts) checks this, so every /c page and route does.
import { hasDatabase } from "@/lib/server/runtime";

export function portalFixtures(today: string | string[] | undefined | null): boolean {
  const pinned = typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today);
  return process.env.NODE_ENV !== "production" && (pinned || !hasDatabase());
}
