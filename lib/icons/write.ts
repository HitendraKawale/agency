// Changing a project's icon: the crew from the Client page's breadcrumb (R9, needs `projects`, writes an audit row), the
// client from their project in /c (R10, only the project's own contact while it is shared, and it leaves an activity line
// so the crew sees it). An upload is read and a site fetched before the transaction, so a slow site holds no lock.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { activity, audit, client } from "@/lib/db/schema";
import { firstName } from "@/lib/platform/format";
import { EditRefused, type Editor } from "@/lib/projects/edit";
import { lockProject, refused, transact, type Outcome } from "@/lib/projects/transact";
import { initials } from "@/lib/requests/save";
import { fetchedProblem, fetchIcon } from "./fetch";
import { clearIcon, IconUnreadable, iconPath, makeIcon, setIcon, type MadeIcon } from "./store";

export type IconChange = { kind: "upload"; bytes: Uint8Array } | { kind: "fetch"; domain: string } | { kind: "remove" };
export type IconBy = { kind: "crew"; editor: Editor } | { kind: "client"; email: string; name: string };

/** The picture a change asks for and the site it came from (null for an upload), or why it can't be had. */
const picture = Effect.fnUntraced(function* (change: IconChange) {
  if (change.kind === "remove") return null;
  if (change.kind === "upload") {
    const made = yield* Effect.tryPromise({
      try: () => makeIcon(change.bytes),
      catch: (e) => new EditRefused({ reason: e instanceof IconUnreadable ? e.message : "That image couldn't be read." }),
    });
    return { made, site: null };
  }
  const fetched = yield* Effect.promise(() => fetchIcon(change.domain));
  if (fetched.kind !== "found") return yield* new EditRefused({ reason: fetchedProblem(fetched) });
  return { made: fetched.made, site: fetched.host };
});

const uploader = (by: IconBy) => `uploaded by ${by.kind === "crew" ? by.editor.name : firstName(by.name)}`;

export const changeIcon = Effect.fn("changeIcon")(function* (input: { projectId: string; by: IconBy; change: IconChange; now?: Date }) {
  const { projectId, by, change } = input;
  const now = input.now ?? new Date();
  const got: { made: MadeIcon; site: string | null } | null = yield* picture(change);
  return yield* transact(async (tx): Promise<Outcome<{ icon: string | null; source: string | null }>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`There is no project ${projectId}.`);
    if (by.kind === "client") {
      const [c] = await tx.select({ email: client.contactEmail }).from(client).where(eq(client.id, p.clientId));
      if (!p.sharedAt || c?.email?.trim().toLowerCase() !== by.email.trim().toLowerCase()) return refused("Only this project's contact can change its icon.");
    }
    const source = got ? (got.site ?? uploader(by)) : null;
    if (got && source) await setIcon(tx, p.id, got.made, source);
    else await clearIcon(tx, p.id);
    if (by.kind === "crew") {
      await tx.insert(audit).values({ crewId: by.editor.id, projectId: p.id, action: "icon", before: { icon: p.icon, source: p.iconSource }, after: { icon: got?.made.hash ?? null, source }, at: now });
    } else {
      await tx.insert(activity).values({ projectId: p.id, initials: initials(by.name), text: `${firstName(by.name)} ${got ? "changed" : "removed"} the icon`, at: now });
    }
    return { kind: "done", icon: iconPath(got?.made.hash ?? null), source };
  });
});
