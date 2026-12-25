"use client";

import Link from "next/link";
import { useMemo, useTransition } from "react";
import { retryBroadcastAction } from "@/app/(platform)/admin/broadcasts/actions";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { Icon } from "@/components/platform/icon";
import { PropRow } from "@/components/platform/primitives";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useRefresh } from "@/components/platform/use-refresh";
import { audienceLabel, peopleCount, takes, whenLabel } from "@/lib/broadcasts/audience";
import { subjectFor } from "@/lib/broadcasts/body";
import type { BroadcastState, OneBroadcast, Recipient } from "@/lib/broadcasts/load";
import { plainError } from "@/lib/jobs/kinds";
import type { Command } from "@/lib/platform/commands";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { notSaved } from "@/lib/server/saved";
import { broadcastGlyph } from "./broadcasts-view";
import { Letter } from "./letter";
import { takeBack } from "./send-form";
import "./broadcast.css";

const stateWord: Record<BroadcastState, string> = { draft: "Draft", scheduled: "Scheduled", sending: "Sending", sent: "Sent" };
const went: Record<Recipient["state"], { word: string; glyph: GlyphState }> = {
  failed: { word: "Failed", glyph: "failed" },
  waiting: { word: "Waiting", glyph: "draft" },
  sent: { word: "Sent", glyph: "done" },
  skipped: { word: "Unsubscribed first", glyph: "closed" },
};
const order: Recipient["state"][] = ["failed", "waiting", "sent", "skipped"];

/** A broadcast on its way or gone: the email as it went, and what became of each person's. An admin can cancel it until the first one goes. */
export function SentBroadcast({ broadcast: b, nowIso }: { broadcast: OneBroadcast; nowIso: string }) {
  const admin = useMay("people");
  const { tally: t, state } = b;
  useRefresh(state !== "sent");
  const [busy, start] = useTransition();
  const cancel = () => start(() => takeBack(b.id));
  const again = () =>
    start(async () => {
      const result = await retryBroadcastAction({ id: b.id }).catch(() => notSaved("Didn't send. Try again."));
      toast(result.ok ? `Sending ${peopleCount(result.people)} theirs again` : result.message);
    });
  const canCancel = admin && state === "scheduled";
  const canRetry = admin && t.failed > 0;
  const people = useMemo(() => [...b.recipients].sort((x, y) => order.indexOf(x.state) - order.indexOf(y.state)), [b.recipients]);

  const commands = useMemo(() => {
    const group = "This broadcast";
    const list: Command[] = [];
    if (canCancel) list.push({ id: "page-cancel", group, label: "Cancel sending", lead: { kind: "icon", name: "close" }, run: { kind: "page", id: "cancel" } });
    if (canRetry) list.push({ id: "page-again", group, label: "Send the failed ones again", lead: { kind: "icon", name: "mail" }, run: { kind: "page", id: "again" } });
    return list.length ? { group, commands: list, hides: [] } : null;
  }, [canCancel, canRetry]);
  useRegisterPageCommands(commands, (what) => (what === "cancel" ? cancel() : again()));

  const wait = takes(t.waiting);
  return (
    <div className="pf-client pf-cast">
      <section className="pf-page" aria-label="Broadcast">
        <header className="pf-head">
          <Link href="/admin/broadcasts" className="pf-crumb">
            Broadcasts
          </Link>
          <span className="pf-crumb-sep">
            <Icon name="chevron" />
          </span>
          <h1 className="pf-client-name">
            <span>{b.subject}</span>
          </h1>
        </header>
        <div className="pf-client-body pf-cast-body">
          <Letter id={b.id} rev={b.rev} from={b.sentBy ?? "Someone"} subject={subjectFor(b.subject, b.recipients[0]?.name ?? "")} />
        </div>
      </section>

      <aside className="pf-peek-col pf-client-side" aria-label="What became of it">
        <div className="pf-peek-top">
          <StatusGlyph state={broadcastGlyph[state]} />
          {stateWord[state]}
          <span className="pf-grow" />
          {canCancel && (
            <Button onClick={cancel} disabled={busy}>
              Cancel sending
            </Button>
          )}
        </div>
        <div className="pf-peek-props">
          <PropRow label="Audience">{audienceLabel[b.audience]}</PropRow>
          {b.sentIso ? <PropRow label="Started">{whenLabel(b.sentIso)}</PropRow> : b.sendIso && <PropRow label="Goes">{b.sendIso > nowIso ? whenLabel(b.sendIso) : "In the next minute or so"}</PropRow>}
          <PropRow label={state === "scheduled" ? "Set by" : "Sent by"}>{b.sentBy}</PropRow>
          {state !== "scheduled" && (
            <PropRow label="Sent">
              {t.sent} <span className="dim">of {b.people}</span>
            </PropRow>
          )}
          {state === "sending" && <PropRow label="Waiting">{t.waiting}</PropRow>}
          {t.failed > 0 && (
            <PropRow label="Failed">
              {t.failed}
              {canRetry && (
                <button type="button" className="pf-prop-edit" onClick={again} disabled={busy}>
                  Try again
                </button>
              )}
            </PropRow>
          )}
          {state !== "scheduled" && <PropRow label="Unsubscribed">{b.left}</PropRow>}
          {wait && <p className="pf-side-text dim">{wait}</p>}
        </div>
        <section className="pf-side-section pf-side-rows">
          <h3 className="pf-h">
            People <span>{b.people}</span>
          </h3>
          {people.map((p) => (
            <div key={p.email} className="pf-cast-went">
              <StatusGlyph state={went[p.state].glyph} />
              <span>
                <strong>{p.name}</strong>
                <small>
                  {p.email}
                  {p.state === "failed" && p.error && `. ${plainError(p.error)}`}
                </small>
              </span>
              <span className="dim">{went[p.state].word}</span>
            </div>
          ))}
        </section>
      </aside>
    </div>
  );
}
