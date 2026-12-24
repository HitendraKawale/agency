// The stored project behind a /c page. Every page under /c/<project> asks through here, so each checks who is
// signed in, and the page and its title share one database read.
import { notFound } from "next/navigation";
import { cache } from "react";
import { currentViewer, requireViewer, type Viewer } from "@/lib/auth/server";
import { loadPortalProject, type PortalProject } from "@/lib/db/portal";
import { hasDatabase, run } from "./runtime";

/** Project `id` as `viewer` may see it, or null. */
const stored = cache((id: string, viewer: Viewer) => run(loadPortalProject(id, viewer.kind === "crew" ? { kind: "crew" } : { kind: "client", email: viewer.email })));

/** The project and who is looking; signed out goes to /sign-in and comes back to `path`, and one that isn't theirs is not found. */
export async function openProject(id: string, path = ""): Promise<{ project: PortalProject; viewer: Viewer }> {
  const viewer = await requireViewer(`/c/${id}${path}`);
  const project = hasDatabase() ? await stored(id, viewer) : null;
  if (!project) notFound();
  return { project, viewer };
}

/** For a page's title: the same project, or null when there is nothing to name. */
export async function peekProject(id: string): Promise<PortalProject | null> {
  const viewer = await currentViewer();
  return viewer && hasDatabase() ? stored(id, viewer) : null;
}
