"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { editProjectAction } from "@/app/(platform)/admin/pipeline/actions";
import type { PipelineRow } from "@/lib/platform/pipeline";
import type { ProjectChange } from "@/lib/projects/change";
import type { Saved } from "@/lib/server/saved";

export type Edit = { row: PipelineRow; change: ProjectChange };

/**
 * Sends edits one after another per project. Each edit names the `rev` it was made on, and the server refuses an
 * older one; two quick keys (I, then B) are both made on the rev on screen, so the second waits for the first and
 * carries the rev it returned. Someone else's change is still refused. `isMine` tells a change of ours, coming back
 * in the served rows, from a colleague's.
 */
export function useEdits(served: readonly PipelineRow[]) {
  const queue = useRef(new Map<string, Promise<void>>());
  // the newest rev known per project, from the served rows or an edit's answer: an Undo runs from an old toast,
  // so it must not go by the row it was made with
  const known = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    for (const r of served) if (r.rev !== undefined) known.current.set(r.id, Math.max(r.rev, known.current.get(r.id) ?? 0));
  }, [served]);
  const mine = useRef(new Set<string>());
  const waiting = useRef(new Map<string, number>());

  const send = useCallback(
    async ({ row, change }: Edit): Promise<Saved<{ rev: number }>> => {
      waiting.current.set(row.id, (waiting.current.get(row.id) ?? 0) + 1);
      const before = queue.current.get(row.id);
      const sent = (async () => {
        await before;
        const rev = known.current.get(row.id) ?? row.rev ?? 0;
        const result = await editProjectAction({ projectId: row.id, rev, change });
        if (result.ok) {
          known.current.set(row.id, result.rev);
          mine.current.add(`${row.id}:${result.rev}`);
        }
        return result;
      })();
      const next = sent.then(
        () => {},
        () => {},
      );
      queue.current.set(row.id, next);
      try {
        return await sent;
      } catch {
        return { ok: false, message: "Didn't save. Check your connection and try again." };
      } finally {
        waiting.current.set(row.id, (waiting.current.get(row.id) ?? 1) - 1);
        if (queue.current.get(row.id) === next) queue.current.delete(row.id);
      }
    },
    [],
  );

  const isMine = useCallback((row: PipelineRow) => (waiting.current.get(row.id) ?? 0) > 0 || mine.current.has(`${row.id}:${row.rev}`), []);
  return { send, isMine };
}
