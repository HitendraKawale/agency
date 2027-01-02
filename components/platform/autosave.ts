"use client";

// Something being written that saves itself, as the proposal's draft does (proposal/draft.ts): 600 ms after the last edit, at
// least every 5 seconds, when the tab is hidden and before anything reads it. It is kept outside React, so a keystroke isn't
// lost to a page change. Each save names the rev it was made against; when someone else saved first the server refuses it, the
// local copy goes, the toast says so and the page reads theirs.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { toast } from "@/components/platform/toast";
import { notSaved, type Saved } from "@/lib/server/saved";

export type Held<C> = { content: C; rev: number; /** null before the first edit */ state: "waiting" | "saving" | "saved" | "failed" | null };
type Entry<C> = { held: Held<C>; timer?: ReturnType<typeof setTimeout>; /** when the oldest unsaved edit was made */ since?: number; saving: Promise<Saved> | null };

const DEBOUNCE_MS = 600;
const LONGEST_MS = 5000;

/** One store for each kind of thing, by its id. */
export function makeAutosave<C>(save: (input: { id: number; rev: number; content: C }) => Promise<Saved<{ rev: number }>>) {
  const entries = new Map<number, Entry<C>>();
  const listeners = new Set<() => void>();
  const behind = new Map<number, () => void>();
  const changed = () => {
    for (const l of listeners) l();
  };
  const subscribe = (cb: () => void) => {
    listeners.add(cb);
    return () => void listeners.delete(cb);
  };
  const put = (entry: Entry<C>, held: Partial<Held<C>>) => {
    entry.held = { ...entry.held, ...held };
    changed();
  };

  /** Save whatever isn't saved yet, and answer once it is, or with why it isn't. */
  async function flush(id: number): Promise<Saved> {
    const entry = entries.get(id);
    if (!entry) return { ok: true };
    clearTimeout(entry.timer);
    if (entry.saving) {
      const result = await entry.saving;
      return result.ok ? flush(id) : result;
    }
    if (entry.held.state === "saved") return { ok: true };
    const { content, rev } = entry.held;
    entry.since = undefined;
    put(entry, { state: "saving" });
    entry.saving = save({ id, rev, content })
      .catch(() => notSaved())
      .then((result): Saved => {
        entry.saving = null;
        if (result.ok) {
          const more = entry.held.content !== content;
          put(entry, { rev: result.rev, state: more ? "waiting" : "saved" });
          if (more) schedule(id, entry);
          return { ok: true };
        }
        if (result.stale) {
          drop(id);
          toast(result.message);
          behind.get(id)?.();
        } else put(entry, { state: "failed" });
        return result;
      });
    return entry.saving;
  }

  function schedule(id: number, entry: Entry<C>) {
    clearTimeout(entry.timer);
    const now = Date.now();
    entry.since ??= now;
    entry.timer = setTimeout(() => void flush(id), Math.min(DEBOUNCE_MS, Math.max(0, entry.since + LONGEST_MS - now)));
  }

  /** Forget the local copy: it was deleted, or someone else saved first. One that was sent or approved is a rev ahead on the server, so the page moves to that by itself. */
  function drop(id: number) {
    clearTimeout(entries.get(id)?.timer);
    entries.delete(id);
    changed();
  }

  /** The rev to act on: the last save's, or the page's own when nothing has been changed here. */
  const revOf = (id: number, served: number) => Math.max(served, entries.get(id)?.held.rev ?? 0);

  /** Whether what is being written here still stands. While its save is on the way the page can be read again with that save already in it, which is ours and not somebody's newer one. */
  const stands = (entry: Entry<C> | undefined, served: Held<C>): entry is Entry<C> => entry !== undefined && (entry.held.state === "saving" || entry.held.rev >= served.rev);

  /** `id` as it is being written, and how to change it. `served` is what the page was rendered with. */
  function useAutosaved(id: number, served: Held<C>, onBehind: () => void) {
    const read = () => {
      const entry = entries.get(id);
      return stands(entry, served) ? entry.held : served;
    };
    const held = useSyncExternalStore(subscribe, read, () => served);

    const edit = useCallback(
      (change: Partial<C>) => {
        const old = entries.get(id);
        // the server has moved past the local copy, so the edit starts from the server's
        const entry: Entry<C> = stands(old, served) ? old : { held: served, saving: null };
        if (entry !== old) {
          clearTimeout(old?.timer);
          entries.set(id, entry);
        }
        put(entry, { content: { ...entry.held.content, ...change }, state: entry.saving ? "saving" : "waiting" });
        schedule(id, entry);
      },
      [id, served],
    );

    useEffect(() => {
      behind.set(id, onBehind);
      return () => void behind.delete(id);
    }, [id, onBehind]);

    useEffect(() => {
      const onHide = () => {
        if (document.visibilityState === "hidden") void flush(id);
      };
      const onLeave = (e: BeforeUnloadEvent) => {
        const entry = entries.get(id);
        if (!entry || entry.held.state === "saved") return;
        void flush(id);
        e.preventDefault();
      };
      document.addEventListener("visibilitychange", onHide);
      window.addEventListener("beforeunload", onLeave);
      return () => {
        document.removeEventListener("visibilitychange", onHide);
        window.removeEventListener("beforeunload", onLeave);
        void flush(id);
      };
    }, [id]);

    return { held, edit };
  }

  return { useAutosaved, flush, drop, revOf };
}

/** What the header says about it; null until something has been typed. */
export const savedWord: Record<NonNullable<Held<unknown>["state"]>, string> = { waiting: "Saving", saving: "Saving", saved: "Saved", failed: "Not saved" };
