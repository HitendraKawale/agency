"use client";

import { useRef, useTransition } from "react";
import { quietAction } from "@/app/(platform)/admin/clients/[id]/quiet";
import { toast } from "@/components/platform/toast";
import { firstName } from "@/lib/platform/format";
import type { PipelineRow } from "@/lib/platform/pipeline";

/** Less than the server's 10 seconds, so a press on Undo still gets there in time. */
const UNDO_FOR_MS = 8000;
const LOST = { ok: false as const, message: "Didn't send. Check your connection and try again." };

type Row = Pick<PipelineRow, "id" | "name" | "contact">;

/** Writing to a client who has gone quiet, from the peek, the Client page and Cmd K: one press at a time, with Undo until the email goes. */
export function useQuiet() {
  const [busy, start] = useTransition();
  const running = useRef(false);
  const send = ({ id: projectId, name: about, contact }: Row, act: "nudge" | "resend") => {
    if (running.current) return;
    running.current = true;
    start(async () => {
      const result = await quietAction({ projectId, act }).catch(() => LOST);
      running.current = false;
      if (!result.ok) return toast(result.message, { about });
      if (act === "resend") return toast("Sending it again", { about });
      const undo = () =>
        start(async () => {
          const back = await quietAction({ projectId, act: "undo" }).catch(() => LOST);
          toast(back.ok ? "Taken back" : back.message, { about });
        });
      toast(`Nudging ${firstName(contact.name)}`, { about, undo, ms: UNDO_FOR_MS });
    });
  };
  return { nudge: (row: Row) => send(row, "nudge"), resend: (row: Row) => send(row, "resend"), busy };
}

/** The clock's two edits, as the menus and Cmd K name them. */
export const clockAction = (row: Pick<PipelineRow, "held">) => (row.held ? { kind: "release" as const, label: "Start the 90-day clock again" } : { kind: "hold" as const, label: "Stop the 90-day clock" });
