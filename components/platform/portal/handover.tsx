"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useRef, useState, useTransition } from "react";
import { answerQuoteAction, openedAction } from "@/app/(platform)/c/[project]/handover/actions";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Field, TextArea } from "@/components/platform/primitives";
import { WaitingCard } from "@/components/platform/project";
import { MAX_NAME, MAX_QUOTE, quoteProblem, type Quote, type QuoteFields } from "@/lib/handover/handover";
import "@/components/platform/handover/handover.css";

/** Tells the crew the client has it, once the page is really on their screen: a link that was only fetched ahead doesn't count. */
export function Opened({ projectId }: { projectId: string }) {
  useEffect(() => {
    void openedAction(projectId).catch(() => {});
  }, [projectId]);
  return null;
}

type Props = { projectId: string; /** the words they are looking at, so an answer can't land on others */ rev: number; quote: Quote; /** the crew can look, and can't answer as the client */ disabled: boolean };

/** The quote among what waits on them on the project page. */
export function QuoteCard({ primary, ...props }: Props & { primary: boolean }) {
  const { quote } = props;
  return <WaitingCard tone="client" glyph="waiting" title="Can we quote you?" body={`"${quote.words}" ${[quote.name, quote.role].filter(Boolean).join(", ")}.`} action={<QuoteAnswer {...props} primary={primary} />} />;
}

/**
 * Their answer about the quote: approve it as it is, change the words, name or role and approve that, or say no. After a yes
 * they can still change it or take it back. It waits for the server, because only a stored yes counts.
 */
export function QuoteAnswer({ projectId, rev, quote, disabled, primary = true }: Props & { primary?: boolean }) {
  const approved = quote.state === "approved";
  const shown: QuoteFields = { quote: quote.words, quoteName: quote.name, quoteRole: quote.role };
  const [sending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"change" | "no" | null>(null);
  const [value, setValue] = useState(shown);
  const go = useRef<HTMLButtonElement>(null);
  const answer = (approve: QuoteFields | null) => {
    if (sending) return;
    const why = approve && quoteProblem(approve);
    setError(why);
    if (why) return;
    start(async () => {
      const result = await answerQuoteAction({ projectId, rev, approve }).catch(() => ({ ok: false as const, message: "Didn't send. Try again." }));
      if (!result.ok) return setError(result.message);
      setSheet(null);
    });
  };
  const show = (which: "change" | "no") => {
    setError(null);
    setValue(shown);
    setSheet(which);
  };
  const set = (change: Partial<QuoteFields>) => setValue((v) => ({ ...v, ...change }));
  const changing = sheet !== "no";
  return (
    <>
      {!approved && (
        <Button size="md" tone={primary ? "primary" : "quiet"} disabled={disabled || sending} onClick={() => answer(shown)}>
          {sending && !sheet ? "Sending" : "Approve"}
        </Button>
      )}
      <Button size="md" disabled={disabled || sending} onClick={() => show("change")}>
        Change the words
      </Button>
      <Button size="md" tone="ghost" disabled={disabled || sending} onClick={() => show("no")}>
        {approved ? "Take it back" : "No"}
      </Button>
      {error && !sheet && (
        <p className="pf-c-text" role="alert">
          {error}
        </p>
      )}
      <Dialog.Root open={sheet !== null} onOpenChange={(open) => !open && setSheet(null)}>
        <Dialog.Portal>
          <div {...pfPortal}>
            <Dialog.Backdrop className="pf-scrim pf-ask-scrim" />
            <Dialog.Popup className="pf-ask" initialFocus={changing ? undefined : go}>
              <span className="pf-ask-grab" aria-hidden />
              <div className="pf-ask-head">
                <Dialog.Title>{changing ? "Your words" : approved ? "Take it back?" : "Say no?"}</Dialog.Title>
                <IconButton icon="close" label="Close" onClick={() => setSheet(null)} />
              </div>
              {changing && (
                <div className="pf-ho-fields">
                  <TextArea label="What we'd quote" maxLength={MAX_QUOTE} value={value.quote} onChange={(quote) => set({ quote })} />
                  <Field tone="client" label="Name" inputMode="text" autoComplete="name" maxLength={MAX_NAME} value={value.quoteName} onChange={(quoteName) => set({ quoteName })} />
                  <Field tone="client" label="Role" inputMode="text" autoComplete="organization-title" maxLength={MAX_NAME} value={value.quoteRole} onChange={(quoteRole) => set({ quoteRole })} />
                </div>
              )}
              <p className="pf-ask-then" role={error ? "alert" : undefined} data-error={error ? "" : undefined}>
                {error ?? (changing ? "We use the words exactly as you approve them." : "We delete the words and don't use them.")}
              </p>
              <div className="pf-ho-answer">
                <Button ref={go} size="md" tone="primary" disabled={sending} onClick={() => answer(changing ? value : null)}>
                  {sending ? "Sending" : changing ? "Approve these words" : approved ? "Take it back" : "Say no"}
                </Button>
              </div>
            </Dialog.Popup>
          </div>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
