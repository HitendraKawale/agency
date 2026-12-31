"use client";

// Someone a referrer invited, beside the list (Doop frame "W8 Crew, /admin/referrals"): who asked, what they said, whether the
// address is already someone we know, and Say yes or No thanks. A yes makes them a referrer and emails them 10 s later.
import { useRef } from "react";
import { Button, IconButton } from "@/components/platform/button";
import { useSwap } from "@/components/platform/cursor";
import { PropRow } from "@/components/platform/primitives";
import { MorphGlyph } from "@/components/platform/status-glyph";
import { firstName, shortDate } from "@/lib/platform/format";
import type { WaitingInvite } from "@/lib/referrals/invite";

export function InvitePeek({ invite: i, position, busy, onAnswer, onClose }: { invite: WaitingInvite; position: number; busy: boolean; onAnswer: (answer: "yes" | "no") => void; onClose: () => void }) {
  const body = useRef<HTMLDivElement>(null);
  useSwap(body, `invite-${i.id}`, position);
  const by = firstName(i.by.name);
  const them = firstName(i.name);
  return (
    <aside className="pf-peek-col" aria-label={`${i.name}, invited by ${i.by.name}`}>
      <div className="pf-peek-top" data-sheet-grab>
        <MorphGlyph state="waiting" />
        <span>Invited, waiting for you</span>
        <span className="pf-grow" />
        <IconButton icon="close" label="Close" keys={["Esc"]} onClick={onClose} />
      </div>
      <div className="pf-peek-body pf-ref-body" ref={body}>
        <div className="pf-peek-title">
          <h2>{i.name}</h2>
          <p>
            {i.by.name} wants {them} to refer people to us too.{i.note && ` ${by} says: "${i.note}"`}
          </p>
        </div>
        <div className="pf-peek-props">
          <PropRow label="Email">{i.email}</PropRow>
          <PropRow label="Invited by">
            {i.by.name}
            {i.by.clientName && <span className="dim">{i.by.clientName}</span>}
          </PropRow>
          <PropRow label="Asked on">{shortDate(i.atIso)}</PropRow>
          <PropRow label="Takes it as">
            UPI or bank<span className="dim">change it once they&apos;re a referrer</span>
          </PropRow>
        </div>
        {i.known && <p className="pf-ref-known">{i.known}</p>}
        <p className="pf-ref-then">
          Saying yes makes {them} a referrer with their own link and emails them to sign in. No thanks tells {by} on their home, not {them}.
        </p>
      </div>
      <div className="pf-peek-foot">
        <Button size="md" tone="quiet" disabled={busy} onClick={() => onAnswer("no")}>
          No thanks
        </Button>
        <Button size="md" tone="primary" disabled={busy} onClick={() => onAnswer("yes")}>
          Say yes
        </Button>
      </div>
    </aside>
  );
}
