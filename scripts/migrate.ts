// Runs before `next build` (package.json): migrate the database this build will use. On Vercel that's Neon,
// production's branch or a preview's own; Neon's direct URL (DATABASE_URL_UNPOOLED) is preferred, since the
// migrator holds one session for the whole run. Without a database URL (a local build) it does nothing.
import { migrateDatabase } from "../lib/db/migrate";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.log("migrate: no DATABASE_URL, skipped");
} else {
  migrateDatabase(url).then(
    () => console.log("migrate: up to date"),
    (error: unknown) => {
      console.error("migrate: failed", error);
      process.exit(1);
    },
  );
}
