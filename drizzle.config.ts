// drizzle-kit: `pnpm db:generate` writes a migration from lib/db/schema.ts into lib/db/migrations.
// Migrations run with `pnpm db:migrate` (scripts/db.ts), and on every Vercel build before `next build`.
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  out: "./lib/db/migrations",
  casing: "snake_case",
});
