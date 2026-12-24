"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { askAction } from "@/app/(platform)/c/[project]/proposal/actions";
import { Button, IconButton } from "@/components/platform/button";
import { Choice } from "@/components/platform/choice";
import { pfPortal } from "@/components/platform/fonts";
import { Composer } from "@/components/platform/thread";

type Kind = "question" | "changes";

export type AskProps = {
  projectId: string;
  /** the button that opens it */
  label: string;
  primary?: boolean;
  kind: Kind;
  /** what the message can be about: the lines and the parts of the proposal */
  anchors: string[];
  /** what it is about to begin with; the whole proposal otherwise */
  about?: string;
  /** what happens after each kind is sent */
  then: Record<Kind, string>;
  /** the crew can look at the page, and can't ask as the client */
  disabled?: boolean;
};

const WHOLE = "The whole proposal";
const titles: Record<Kind, string> = { question: "Ask something", changes: "Ask for changes" };
const placeholders: Record<Kind, string> = { question: "What would you like to know?", changes: "What should be different?" };

/**
 * Asking about the proposal (C8): a sheet from the bottom with the message and the part it is about. What was
 * written stays when the sheet is closed, until it is sent.
 */
export function Ask({ projectId, label, primary, kind: from, anchors, about = WHOLE, then, disabled }: AskProps) {
  const router = useRouter();
  const field = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState(from);
  const [anchor, setAnchor] = useState(about);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();

  const send = () => {
    if (sending) return;
    setError(null);
    startSending(async () => {
      const result = await askAction({ projectId, kind, anchor: anchor === WHOLE ? null : anchor, body }).catch(() => ({ ok: false as const, message: "Didn't send. Try again." }));
      if (!result.ok) return setError(result.message);
      setBody("");
      setOpen(false);
      router.replace(`/c/${projectId}/proposal`);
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
        <Dialog.Backdrop className="pf-sheet-backdrop" />
        <div {...pfPortal}>
          <Dialog.Popup className="pf-sheet pf-ask" initialFocus={field}>
            <span className="pf-ask-grab" aria-hidden />
            <div className="pf-ask-head">
              <Dialog.Title>{titles[kind]}</Dialog.Title>
              <IconButton icon="close" label="Close" onClick={() => setOpen(false)} />
            </div>
            <div className="pf-tabs" role="tablist" aria-label="What to send">
              {(["question", "changes"] as const).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={k === kind} className="vt" data-pf="ViewTab" data-active={k === kind ? "true" : "false"} onClick={() => setKind(k)}>
                  {k === "question" ? "A question" : "Changes"}
                </button>
              ))}
            </div>
            <Composer
              ref={field}
              tone="client"
              label={titles[kind]}
              placeholder={placeholders[kind]}
              value={body}
              onChange={(text) => setBody(text.slice(0, 2000))}
              onSend={send}
              anchor={<Choice value={anchor} label={anchor} name="About" align="start" closeOnPick options={[WHOLE, ...anchors].map((a) => ({ value: a, label: a }))} onChange={setAnchor} />}
            />
            <p className="pf-ask-then" role={error ? "alert" : undefined} data-error={error ? "" : undefined}>
              {error ?? (sending ? "Sending" : then[kind])}
            </p>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
