// Apply lib/db/migrations to the database at `url`, skipping the ones already applied (Drizzle keeps the
// list in drizzle.__drizzle_migrations). Used by `pnpm blank db migrate`, the tests, and every Vercel
// build (scripts/migrate.ts). Migrations follow expand then contract, so a build that migrates before its
// deploy goes live never breaks the deploy still serving.
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { pgUrl } from "./db";

export const MIGRATIONS = join(process.cwd(), "lib/db/migrations");

/** `folder` is for a test that stops partway, to see what the next one does to rows already there. */
export async function migrateDatabase(url: string, folder = MIGRATIONS) {
  const pool = new Pool({ connectionString: pgUrl(url), max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: folder });
  } finally {
    await pool.end();
  }
}
