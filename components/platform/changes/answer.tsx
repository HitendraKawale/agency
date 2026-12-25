"use client";

import { useState, useTransition } from "react";
import { answerChangeAction } from "@/app/(platform)/c/[project]/changes/actions";
import { Button } from "@/components/platform/button";

/** The client's answer to a price: accept it, or not now. It waits for the server, because it is money. The crew can only look. */
export function AnswerChange({ projectId, id, toIso, disabled }: { projectId: string; id: number; /** the end date the page shows */ toIso: string | null; disabled: boolean }) {
  const [sending, start] = useTransition();
  const [pressed, setPressed] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answer = (accept: boolean) => {
    if (sending) return;
    setPressed(accept ? "accept" : "decline");
    setError(null);
    start(async () => {
      const result = await answerChangeAction({ projectId, id, accept, toIso }).catch(() => ({ ok: false as const, message: "Didn't send. Try again." }));
      if (!result.ok) setError(result.message);
    });
  };
  return (
    <div className="pf-ch-answer">
      <div className="pf-c-buttons">
        <Button size="md" tone="primary" disabled={disabled || sending} onClick={() => answer(true)}>
          {sending && pressed === "accept" ? "Sending" : "Accept the change"}
        </Button>
        <Button size="md" disabled={disabled || sending} onClick={() => answer(false)}>
          {sending && pressed === "decline" ? "Sending" : "Not now"}
        </Button>
      </div>
      {error && (
        <p className="pf-c-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
