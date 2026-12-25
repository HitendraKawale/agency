"use client";

import { useRef, useTransition } from "react";
import { changeAction, undoSendChangeAction } from "@/app/(platform)/admin/clients/[id]/changes";
import { toast } from "@/components/platform/toast";
import type { Change, ChangeAct } from "@/lib/changes/change";
import type { SavedChange } from "./change-form";

/** Less than the server's 10 seconds, so a press on Undo still gets there in time. */
const UNDO_FOR_MS = 8000;
const LOST = { ok: false as const, message: "Didn't save. Check your connection and try again." };

/** The crew's presses on a change, one at a time, each saying what it did. `about` is the client, `them` their first name. */
export function useChanges(about: string, them: string) {
  const [busy, start] = useTransition();
  const running = useRef(false);

  /** After the form: what became of it, and Undo for a price that has been sent. */
  const saved = ({ id, rev, sent }: SavedChange) => {
    if (!sent) return toast("Draft kept", { about });
    const undo = () =>
      start(async () => {
        const result = await undoSendChangeAction({ id, rev }).catch(() => LOST);
        toast(result.ok ? "Taken back. It's a draft again" : result.message, { about });
      });
    toast(`Sending ${them} the price`, { about, undo, ms: UNDO_FOR_MS });
  };

  const act = (c: Change, what: ChangeAct) => {
    if (running.current) return;
    running.current = true;
    const said: Record<ChangeAct, string> = { withdraw: c.state === "draft" ? "Draft deleted" : `${c.title} withdrawn`, done: `${c.title} is done`, undone: `${c.title} isn't done`, resend: "Sending it again" };
    start(async () => {
      const result = await changeAction({ id: c.id, rev: c.rev, act: what }).catch(() => LOST);
      running.current = false;
      if (!result.ok) return toast(result.message, { about });
      const { rev } = result;
      const back = () =>
        start(async () => {
          const undone = await changeAction({ id: c.id, rev, act: "undone" }).catch(() => LOST);
          toast(undone.ok ? "Taken back" : undone.message, { about });
        });
      toast(said[what], { about, ...(what === "done" && rev !== null && { undo: back }) });
    });
  };
  return { saved, act, busy };
}
