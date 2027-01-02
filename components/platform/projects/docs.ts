"use client";

// A project's documents from any of its pages: a new one, and taking one off. What is being written saves itself
// (components/platform/autosave.ts), to the database or, on a sample, to this browser.
import { useRouter } from "next/navigation";
import { createDocAction, removeDocAction, saveDocAction } from "@/app/(platform)/admin/projects/[id]/docs/actions";
import { makeAutosave } from "@/components/platform/autosave";
import { toast } from "@/components/platform/toast";
import { keepDocDeed } from "@/lib/platform/desk-store";
import { istDate } from "@/lib/platform/format";
import { UNTITLED } from "@/lib/projects/doc-text";
import { useProject } from "./project-provider";

export type Writing = { title: string; body: string; /** where a sample's is kept; null for a stored one */ sample: { projectId: string; who: string } | null };

const keepSample = (id: number, rev: number, { title, body, sample }: Writing & { sample: NonNullable<Writing["sample"]> }) =>
  keepDocDeed(sample.projectId, { id: `doc-${id}`, by: "crew", who: sample.who, iso: istDate(new Date()), time: "", kind: "doc", doc: id, title: title.trim(), body, rev });

export const docs = makeAutosave<Writing>(async ({ id, rev, content }) => {
  const { sample, title, body } = content;
  if (!sample) return saveDocAction({ id, rev, content: { title, body } });
  return keepSample(id, rev + 1, { title, body, sample }) ? { ok: true, rev: rev + 1 } : { ok: false, message: "This browser has no room left for it." };
});

export function useDocs() {
  const { row, live, me, act } = useProject();
  const router = useRouter();
  const href = (id: number) => `/admin/projects/${row.id}/docs/${id}`;
  /** makes one and opens it, ready to write in */
  const create = async (from: { title: string; body: string } = { title: "", body: "" }) => {
    if (!live) {
      const id = Date.now();
      keepSample(id, 0, { ...from, sample: { projectId: row.id, who: me } });
      return router.push(href(id));
    }
    const made = await createDocAction({ projectId: row.id, ...from }).catch(() => ({ ok: false as const, message: "Didn't save. Try again." }));
    if (!made.ok) return toast(made.message);
    router.push(href(made.id));
  };
  const remove = async (id: number, title: string) => {
    const name = title || UNTITLED;
    if (!live) return void act({ kind: "unkeep", resource: `doc:${id}` }, `${name} is off Resources`);
    const set = (removed: boolean) => removeDocAction({ id, removed }).catch(() => ({ ok: false as const, message: "Didn't save. Try again." }));
    await docs.flush(id);
    const gone = await set(true);
    if (!gone.ok) return toast(gone.message);
    docs.drop(id);
    toast(`${name} is off Resources`, { undo: () => void set(false).then((r) => !r.ok && toast(r.message)) });
  };
  return { create, remove, href };
}
