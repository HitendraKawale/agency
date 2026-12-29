// `icon:<project>`: fetch a new project's icon from its client's own domain (lib/requests/save.ts enqueues it for an email
// that isn't Gmail or the like). It keeps one that someone set while it waited, and a site with no icon, or one it can't
// reach, ends the job: the crew or the client can still fetch or upload one (R9, R10). It never emails anyone.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { project } from "@/lib/db/schema";
import { fetchIcon } from "@/lib/icons/fetch";
import { setIcon } from "@/lib/icons/store";
import { JobFailed, type Job } from "./outbox";

export const runIcon = Effect.fn("icon")(function* (job: Job) {
  const { use } = yield* Db;
  const projectId = String(job.payload.projectId ?? "");
  const domain = String(job.payload.domain ?? "");
  if (!projectId || !domain) return yield* new JobFailed({ message: "no projectId or domain in the payload", retryable: false });
  const fetched = yield* Effect.promise(() => fetchIcon(domain));
  if (fetched.kind !== "found") return;
  yield* use(async (db) => {
    const [p] = await db.select({ icon: project.icon }).from(project).where(eq(project.id, projectId));
    if (!p || p.icon) return;
    await setIcon(db, projectId, fetched.made, fetched.host);
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
});
