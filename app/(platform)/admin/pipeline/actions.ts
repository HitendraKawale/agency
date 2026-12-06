"use server";

// The Pipeline's one write: a crew member's change to a project (lib/projects/edit.ts). Signed out, it goes
// to /sign-in like any /admin request. It answers with a result the Pipeline can act on, never a throw:
// `stale` and `failed` carry the toast's words, and the Pipeline rolls its instant change back.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireCrew } from "@/lib/auth/server";
import { ProjectChange } from "@/lib/projects/change";
import { editProject } from "@/lib/projects/edit";
import { hasDatabase, run } from "@/lib/server/runtime";

const Input = Schema.Struct({ projectId: Schema.String, rev: Schema.Number, change: ProjectChange });

export type EditResult = { ok: true; rev: number } | { ok: false; message: string };

const FAILED = "Didn't save. Try again.";

export async function editProjectAction(input: unknown): Promise<EditResult> {
  const me = await requireCrew();
  if (!hasDatabase()) return { ok: false, message: FAILED };
  const decoded = Schema.decodeUnknownExit(Input)(input);
  if (decoded._tag === "Failure") return { ok: false, message: FAILED };
  const { projectId, rev, change } = decoded.value;

  const result = await run(
    editProject({ projectId, rev, change, by: me }).pipe(
      Effect.map((r): EditResult => ({ ok: true, rev: r.rev })),
      Effect.catchTags({
        StaleEdit: (e) =>
          Effect.succeed<EditResult>({
            ok: false,
            message: e.by && e.secondsAgo !== null ? `${e.by} changed this ${ago(e.secondsAgo)}. It's up to date now.` : "Someone changed this. It's up to date now.",
          }),
        EditRefused: (e) => Effect.logWarning(`pipeline edit refused: ${e.reason}`).pipe(Effect.as<EditResult>({ ok: false, message: FAILED })),
        DbError: (e) => Effect.logError("pipeline edit failed", e.cause).pipe(Effect.as<EditResult>({ ok: false, message: FAILED })),
      }),
    ),
  );
  // the new rows, activity and revs come back with this answer, on every page that shows them
  revalidatePath("/admin", "layout");
  return result;
}

function ago(seconds: number): string {
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}
