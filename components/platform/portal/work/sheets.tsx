"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { approveAction, notRightAction, sentAction } from "@/app/(platform)/c/[project]/work";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import type { Saved } from "@/lib/server/saved";
import { MAX_MESSAGE, MAX_NEED_NOTE } from "@/lib/work/plan";
import "@/components/platform/client/work.css";

/**
 * A client's answer to something waiting on them: the button opens a sheet from the bottom (the proposal's ask sheet,
 * components/platform/portal/proposal/ask.tsx) that says what it means, and one button sends it. `write` asks for words with it; what was
 * written stays when the sheet is closed, until it is sent. It waits for the server, because we are told at once.
 */
function Answer({
  label,
  primary,
  title,
  submit,
  then,
  write,
  disabled,
  send,
  children,
}: {
  label: string;
  primary?: boolean;
  title: string;
  submit: string;
  /** what happens after */
  then: string;
  write?: { label: string; placeholder: string; max: number; required: boolean };
  /** the crew can look, and can't answer as the client */
  disabled: boolean;
  send: (words: string) => Promise<Saved>;
  children?: ReactNode;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();
  const missing = Boolean(write?.required) && words.trim() === "";
  const submitIt = () => {
    if (sending || missing) return;
    setError(null);
    startSending(async () => {
      const result = await send(words).catch(() => ({ ok: false as const, message: "Didn't send. Try again." }));
      if (!result.ok) return setError(result.message);
      setWords("");
      setOpen(false);
    });
  };
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        disabled={disabled}
        render={
          <Button size="md" tone={primary ? "primary" : "quiet"}>
            {label}
          </Button>
        }
      />
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="pf-scrim pf-ask-scrim" />
          <Dialog.Popup className="pf-ask" initialFocus={write ? field : go}>
            <span className="pf-ask-grab" aria-hidden />
            <div className="pf-ask-head">
              <Dialog.Title>{title}</Dialog.Title>
              <IconButton icon="close" label="Close" onClick={() => setOpen(false)} />
            </div>
            {children}
            {write && (
              <div className="cmp" data-pf="Composer" data-tone="client">
                <div className="cmpf">
                  <textarea
                    ref={field}
                    className="cmpp pf-ta pf-answer-ta"
                    rows={3}
                    maxLength={write.max}
                    placeholder={write.placeholder}
                    aria-label={write.label}
                    value={words}
                    onChange={(e) => setWords(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
                      e.preventDefault();
                      submitIt();
                    }}
                  />
                </div>
              </div>
            )}
            <p className="pf-ask-then" role={error ? "alert" : undefined} data-error={error ? "" : undefined}>
              {error ?? then}
            </p>
            <div className="pf-answer-go">
              <Button ref={go} size="md" tone="primary" disabled={sending || missing} onClick={submitIt}>
                {sending ? "Sending" : submit}
              </Button>
            </div>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The two answers to "is this phase right?". */
export function ApprovePhase({ projectId, phase, next, crew, disabled }: { projectId: string; phase: { id: string; name: string; lines: string[] }; /** the phase that starts then */ next: string | null; /** who has the project, "Mayank" */ crew: string | null; disabled: boolean }) {
  return (
    <>
      <Answer
        primary
        label={`Approve ${phase.name}`}
        title={`Approve ${phase.name}`}
        submit={`Approve ${phase.name}`}
        then={next ? `${next} starts once you approve.` : "It is the last phase."}
        disabled={disabled}
        send={() => approveAction({ projectId, phaseId: phase.id })}
      >
        {phase.lines.length > 0 && (
          <ul className="pf-answer-list" aria-label={`What ${phase.name} covers`}>
            {phase.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
      </Answer>
      <Answer
        label="Something isn't right"
        title={`What isn't right with ${phase.name}?`}
        submit="Send"
        then={crew ? `${crew} answers here and by email, and asks you again when it's fixed.` : "We answer here and by email, and ask you again when it's fixed."}
        write={{ label: `What isn't right with ${phase.name}`, placeholder: "What should be different?", max: MAX_MESSAGE, required: true }}
        disabled={disabled}
        send={(body) => notRightAction({ projectId, phaseId: phase.id, body })}
      />
    </>
  );
}

/** Something we asked for is on its way: a link to it, or a word about how they sent it. */
export function NeedSent({ projectId, need, primary, disabled }: { projectId: string; need: { id: string; label: string }; primary: boolean; disabled: boolean }) {
  return (
    <Answer
      primary={primary}
      label="It's sent"
      title={need.label}
      submit="Tell the crew"
      then="We check it and mark it here. If we can't find it, we email you."
      write={{ label: "Where it is", placeholder: "A link to it, or how you sent it", max: MAX_NEED_NOTE, required: false }}
      disabled={disabled}
      send={(note) => sentAction({ projectId, needId: need.id, note })}
    />
  );
}
