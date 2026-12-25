"use client";

import { useRef, useTransition } from "react";
import { handoverAction, undoFileAction } from "@/app/(platform)/admin/clients/[id]/handover";
import { toast } from "@/components/platform/toast";
import type { FileChange } from "@/lib/handover/write";

/** Less than the server's 10 seconds, so a press on Undo still gets there in time. */
const UNDO_FOR_MS = 8000;
const LOST = { ok: false as const, message: "Didn't send. Check your connection and try again." };

/** What the crew presses at the end of a project, one at a time, each saying what it did, with Undo until the client can see it. `about` is the client, `them` their first name. */
export function useHandover(projectId: string, about: string, them: string) {
  const [busy, start] = useTransition();
  const running = useRef(false);

  const undo = () =>
    start(async () => {
      const back = await handoverAction({ projectId, act: "undo" }).catch(() => LOST);
      toast(back.ok ? "Taken back" : back.message, { about });
    });
  /** Something is on its way to the client. */
  const going = (said: string) => toast(said, { about, undo, ms: UNDO_FOR_MS });

  const press = (act: "remind" | "resend") => {
    if (running.current) return;
    running.current = true;
    start(async () => {
      const result = await handoverAction({ projectId, act }).catch(() => LOST);
      running.current = false;
      if (!result.ok) toast(result.message, { about });
      else if (act === "resend") toast("Sending it again", { about });
      else going(`Reminding ${them}`);
    });
  };

  const fileSaved = (said: string, { added, removed }: FileChange) =>
    toast(said, {
      about,
      ms: UNDO_FOR_MS,
      undo: () =>
        start(async () => {
          const back = await undoFileAction({ projectId, added, removed }).catch(() => LOST);
          toast(back.ok ? "Taken back" : back.message, { about });
        }),
    });

  return { press, going, fileSaved, busy };
}
