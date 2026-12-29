// What the icon picker (R9) and the client's sheet (R10) post: a `file`, a `domain` to fetch from, or `remove`. Both
// route handlers read it here and answer the same JSON: { icon, source } or { error } with a sentence to show.
import { Effect } from "effect";
import { run } from "@/lib/server/runtime";
import { MAX_ICON_BYTES } from "./store";
import { changeIcon, type IconBy, type IconChange } from "./write";

export async function readIconChange(request: Request): Promise<IconChange | string> {
  const form = await request.formData().catch(() => null);
  if (!form) return "Nothing was sent.";
  const file = form.get("file");
  if (file instanceof File) {
    if (file.size > MAX_ICON_BYTES) return "That image is over 1 MB. Try a smaller one.";
    return { kind: "upload", bytes: new Uint8Array(await file.arrayBuffer()) };
  }
  const domain = form.get("domain");
  if (typeof domain === "string" && domain.trim()) return { kind: "fetch", domain };
  if (form.get("remove") !== null) return { kind: "remove" };
  return "Choose an image, or a site to fetch one from.";
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** Make the change for `by` and answer the picker. */
export async function answerIconChange(request: Request, projectId: string, by: IconBy) {
  const change = await readIconChange(request);
  if (typeof change === "string") return json({ error: change }, 400);
  const program = changeIcon({ projectId, by, change }).pipe(
    Effect.map((done) => json({ icon: done.icon, source: done.source })),
    Effect.catchTag("EditRefused", (e) => Effect.succeed(json({ error: e.reason }, 400))),
    Effect.catchTag("StaleEdit", () => Effect.succeed(json({ error: "Someone changed it just now. Try again." }, 409))),
    Effect.catchTag("DbError", () => Effect.succeed(json({ error: "That didn't save. Try again in a minute." }, 503))),
  );
  return run(program);
}
