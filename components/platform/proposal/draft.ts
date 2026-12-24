"use client";

// The draft being written, kept outside React so a keystroke is never lost to a page change: it saves itself
// 600 ms after the last edit (and every 5 s of typing without a pause), when the tab is hidden and before anything reads it (the preview, sending). One
// entry a project, made by its first edit; until then, and once the server has something newer, the page shows
// what the server sent.
//
// Each save names the rev it was made against. When someone else saved first the server refuses it: the local
// copy goes, the toast says who, and the page reads theirs.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { saveDraftAction } from "@/app/(platform)/admin/clients/[id]/actions";
import { toast } from "@/components/platform/toast";
import type { Content } from "@/lib/proposals/content";
import { notSaved, type Saved } from "@/lib/server/saved";

export type Draft = { content: Content; rev: number; /** null before the first edit */ state: "waiting" | "saving" | "saved" | "failed" | null };

type Entry = { draft: Draft; timer?: ReturnType<typeof setTimeout>; /** when the oldest unsaved edit was made */ since?: number; saving: Promise<Saved> | null };

const DEBOUNCE_MS = 600;
/** someone who never stops typing is still saved this often */
const LONGEST_MS = 5000;
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
/** what the page on screen does when its draft turns out to be behind: read the server's again */
const behind = new Map<string, () => void>();

const changed = () => {
  for (const l of listeners) l();
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};

const unsaved = (e: Entry) => e.draft.state !== "saved";

function put(entry: Entry, draft: Partial<Draft>) {
  entry.draft = { ...entry.draft, ...draft };
  changed();
}

/** Save whatever isn't saved yet, and answer once it is, or with why it isn't. */
export async function flushDraft(projectId: string): Promise<Saved> {
  const entry = entries.get(projectId);
  if (!entry) return { ok: true };
  clearTimeout(entry.timer);
  if (entry.saving) {
    const result = await entry.saving;
    return result.ok ? flushDraft(projectId) : result;
  }
  if (!unsaved(entry)) return { ok: true };
  const { content, rev } = entry.draft;
  entry.since = undefined;
  put(entry, { state: "saving" });
  entry.saving = saveDraftAction({ projectId, draftRev: rev, content })
    .catch(() => notSaved())
    .then((result): Saved => {
      entry.saving = null;
      if (result.ok) {
        const more = entry.draft.content !== content;
        put(entry, { rev: result.draftRev, state: more ? "waiting" : "saved" });
        if (more) schedule(projectId, entry);
        return { ok: true };
      }
      if (result.stale) {
        clearTimeout(entry.timer);
        entries.delete(projectId);
        changed();
        toast(result.message);
        behind.get(projectId)?.();
      } else {
        put(entry, { state: "failed" });
      }
      return result;
    });
  return entry.saving;
}

function schedule(projectId: string, entry: Entry) {
  clearTimeout(entry.timer);
  const now = Date.now();
  entry.since ??= now;
  entry.timer = setTimeout(() => void flushDraft(projectId), Math.min(DEBOUNCE_MS, Math.max(0, entry.since + LONGEST_MS - now)));
}

/** The rev to send: the last save's, or the page's own when nothing has been changed here. */
export const currentRev = (projectId: string, served: Draft) => Math.max(served.rev, entries.get(projectId)?.draft.rev ?? 0);

/** Forget the local copy: it was sent, so the server's is the one that counts. */
export function dropDraft(projectId: string) {
  clearTimeout(entries.get(projectId)?.timer);
  entries.delete(projectId);
  changed();
}

/** Project `projectId`'s draft and how to change it. `served` is what the page was rendered with. */
export function useDraft(projectId: string, served: Draft, onBehind: () => void) {
  const read = () => {
    const entry = entries.get(projectId);
    return entry && entry.draft.rev >= served.rev ? entry.draft : served;
  };
  const draft = useSyncExternalStore(subscribe, read, () => served);

  const edit = useCallback(
    (f: (content: Content) => Content) => {
      const held = entries.get(projectId);
      // the server has moved past the local copy, so the edit starts from the server's
      const entry: Entry = held && held.draft.rev >= served.rev ? held : { draft: served, saving: null };
      const content = f(entry.draft.content);
      if (content === entry.draft.content) return;
      if (entry !== held) {
        clearTimeout(held?.timer);
        entries.set(projectId, entry);
      }
      put(entry, { content, state: entry.saving ? "saving" : "waiting" });
      schedule(projectId, entry);
    },
    [projectId, served],
  );

  useEffect(() => {
    behind.set(projectId, onBehind);
    return () => void behind.delete(projectId);
  }, [projectId, onBehind]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flushDraft(projectId);
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      const entry = entries.get(projectId);
      if (!entry || !unsaved(entry)) return;
      void flushDraft(projectId);
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onLeave);
      void flushDraft(projectId);
    };
  }, [projectId]);

  return { draft, edit };
}
