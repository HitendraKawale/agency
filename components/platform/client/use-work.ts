"use client";

import { useRef, useTransition } from "react";
import { postUpdateAction, undoWorkAction, workAction } from "@/app/(platform)/admin/clients/[id]/work";
import { toast } from "@/components/platform/toast";
import type { WorkAct } from "@/lib/platform/client";
import { firstName } from "@/lib/platform/format";
import type { PipelineRow } from "@/lib/platform/pipeline";
import { saidOf } from "@/lib/work/acts";
import type { Health, Work } from "@/lib/work/plan";

export type NewUpdate = { phaseId: string; health: Health; body: string; movedTo: string | null };

/** Less than the server's 10 seconds, so a press on Undo still gets there in time. */
const UNDO_FOR_MS = 8000;
const LOST = { ok: false as const, message: "Didn't save. Check your connection and try again." };

/**
 * The crew's changes to a project's work. One at a time: approving and asking wait for the server, because a client is told.
 * Each says what it did in a toast with Undo, which works until the client can see it. `row` carries the `rev` it was made on.
 */
export function useWork(row: Pick<PipelineRow, "id" | "name" | "rev" | "contact" | "sharedIso">, work: Work | null | undefined) {
  const [busy, start] = useTransition();
  const running = useRef(false);
  const { id: projectId, name: about, rev } = row;
  const them = firstName(row.contact.name);

  const undo = (made: number) => () =>
    start(async () => {
      const result = await undoWorkAction({ projectId, rev: made }).catch(() => LOST);
      toast(result.ok ? "Taken back" : result.message, { about });
    });

  /** `work` can be left out for Start, from a list that hasn't loaded it. */
  const act = (what: WorkAct) => {
    if (running.current || rev === undefined) return;
    running.current = true;
    start(async () => {
      const result = await workAction({ projectId, rev, act: what }).catch(() => LOST);
      running.current = false;
      if (!result.ok) return toast(result.message, { about });
      toast(work ? saidOf(what, work, them) : "Work started", { about, ...(result.rev !== null && { undo: undo(result.rev), ms: UNDO_FOR_MS }) });
    });
  };

  /** Post `update`; `false` when it didn't go, so the page can give the words back. */
  const post = async (update: NewUpdate): Promise<boolean> => {
    if (rev === undefined) return false;
    const result = await postUpdateAction({ projectId, rev, ...update }).catch(() => LOST);
    if (!result.ok) {
      toast(result.message, { about });
      return false;
    }
    toast(update.health === "ontrack" || !row.sharedIso ? "Update posted" : `Update posted. We're emailing ${them}`, { about, undo: undo(result.rev), ms: UNDO_FOR_MS });
    return true;
  };
  return { act, post, busy };
}
