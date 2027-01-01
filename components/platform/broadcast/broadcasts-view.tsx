"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { newBroadcastAction } from "@/app/(platform)/admin/broadcasts/actions";
import { Button } from "@/components/platform/button";
import { Cursor } from "@/components/platform/cursor";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { Icon } from "@/components/platform/icon";
import { StateNotice } from "@/components/platform/primitives";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { audienceLabel, peopleIn, whenLabel, type Lists } from "@/lib/broadcasts/audience";
import type { BroadcastRecord, BroadcastState, Left } from "@/lib/broadcasts/load";
import type { Command } from "@/lib/platform/commands";
import { rowTime } from "@/lib/platform/inbox";
import { onInteractive } from "@/lib/platform/keys";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { notSaved } from "@/lib/server/saved";
import "./broadcast.css";

export const broadcastGlyph: Record<BroadcastState, GlyphState> = { draft: "draft", scheduled: "issued", sending: "active", sent: "done" };
const groups: { state: BroadcastState; label: string }[] = [
  { state: "sending", label: "Sending" },
  { state: "scheduled", label: "Scheduled" },
  { state: "draft", label: "Drafts" },
  { state: "sent", label: "Sent" },
];

/**
 * A10 Broadcasts: how many we can write to, every broadcast by where it stands with what became of its emails, and who has
 * left the lists. J and K move, Enter opens, C starts one. `data` is null without a database.
 */
export function BroadcastsView({ data, starting, nowIso }: { data: { broadcasts: BroadcastRecord[]; lists: Lists; gone: Left[] } | null; starting: boolean; nowIso: string }) {
  const router = useRouter();
  const live = data !== null;
  const broadcasts = useMemo(() => data?.broadcasts ?? [], [data]);
  const shown = useMemo(() => groups.map((g) => ({ ...g, rows: broadcasts.filter((b) => b.state === g.state) })).filter((g) => g.rows.length > 0), [broadcasts]);
  const order = useMemo(() => shown.flatMap((g) => g.rows), [shown]);
  useRefresh(live);
  // coming back from the editor, the list may be the one from before the last words were saved
  useEffect(() => router.refresh(), [router]);

  const [busy, start] = useTransition();
  const begin = useCallback(
    () =>
      start(async () => {
        const result = await newBroadcastAction().catch(() => notSaved("Didn't start one. Try again."));
        // from Cmd K it takes the place of the page that asked, so Back doesn't start another
        if (result.ok) router[starting ? "replace" : "push"](`/admin/broadcasts/${result.id}`);
        else toast(result.message);
      }),
    [router, starting],
  );
  const asked = useRef(false);
  useEffect(() => {
    if (!starting || !live || asked.current) return;
    asked.current = true;
    begin();
  }, [starting, live, begin]);

  const [focusId, setFocusId] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useRowMotion(scroller, order, "all");
  useEffect(() => {
    if (focusId) scroller.current?.querySelector(`[data-row-id="${focusId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);
  const move = (delta: 1 | -1) => (e: KeyboardEvent) => {
    e.preventDefault();
    const at = order.findIndex((b) => b.id === focusId);
    const next = at === -1 ? (delta === 1 ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, at + delta));
    setFocusId(order[next]?.id ?? null);
  };
  useKey("j, down", move(1), [order, focusId]);
  useKey("k, up", move(-1), [order, focusId]);
  useKey("enter", () => {
    if (!onInteractive() && focusId) router.push(`/admin/broadcasts/${focusId}`);
  }, [focusId, router]);
  useKey("escape", () => setFocusId(null), []);
  useKey("c", (e) => {
    e.preventDefault();
    begin();
  }, [begin], live);

  const commands = useMemo(() => {
    if (!live) return null;
    const list: Command[] = [{ id: "page-new", group: "Broadcasts", label: "New broadcast", lead: { kind: "icon", name: "plus" }, keys: ["C"], run: { kind: "page", id: "new" } }];
    return { group: "Broadcasts", commands: list, hides: ["new-broadcast"] };
  }, [live]);
  useRegisterPageCommands(commands, begin);

  const add = (
    <Button tone="primary" hint="C" onClick={begin} disabled={busy} aria-keyshortcuts="C" aria-label="New broadcast" data-head-action>
      New<span className="pf-wide"> broadcast</span>
    </Button>
  );
  const count = (audience: "clients" | "referrers") => (data ? peopleIn(audience, data.lists).people.length : 0);

  return (
    <section className="pf-page" aria-label="Broadcasts">
      <header className="pf-head">
        <h1>Broadcasts</h1>
        <span className="pf-grow" />
        {live && add}
      </header>
      <div className="pf-scroll pf-casts" ref={scroller}>
        <Cursor at={focusId ? `[data-row-id="${focusId}"]` : null} shape="all" />
        {!data ? (
          <div className="pf-notice">
            <StateNotice lead={<Icon name="broadcast" />} title="Broadcasts need the database" body="They are written and sent from what is stored, and there is no database here." />
          </div>
        ) : broadcasts.length === 0 ? (
          <div className="pf-notice">
            <StateNotice lead={<Icon name="broadcast" />} title="No broadcasts yet" body="One email to every client, every referrer or both. An admin sends it, and nobody gets it twice." action={add} />
          </div>
        ) : (
          <>
            <dl className="pf-figs">
              <Figure label="Clients" n={count("clients")} />
              <Figure label="Referrers" n={count("referrers")} />
              <Figure label="Unsubscribed" n={data.gone.length} />
            </dl>
            <div className="pf-cast-cols" aria-hidden>
              <span className="pf-grow" />
              <span className="aud">Audience</span>
              <span className="num">Sent</span>
              <span className="num">Waiting</span>
              <span className="num">Failed</span>
              <span className="num wide">Unsubscribed</span>
              <span className="when">Date</span>
            </div>
            {shown.map((g) => (
              <div key={g.state} data-group-key={g.state} role="group" aria-label={g.label}>
                <div className="gh" data-pf="GroupHeader">
                  <span className="ghg">
                    <StatusGlyph state={broadcastGlyph[g.state]} />
                  </span>
                  <span>{g.label}</span>
                  <span className="ghc">{g.rows.length}</span>
                </div>
                {g.rows.map((b) => (
                  <Row key={b.id} b={b} focused={b.id === focusId} nowIso={nowIso} />
                ))}
              </div>
            ))}
          </>
        )}
        {data && data.gone.length > 0 && (
          <section className="pf-cast-gone" aria-labelledby="left-heading">
            <h2 className="pf-h" id="left-heading">
              Left the lists <span>{data.gone.length}</span>
            </h2>
            {data.gone.map((g) => (
              <div key={g.email} className="lr pf-cast-row" data-pf="ListRow" data-state="rest">
                <span className="lrl">
                  <StatusGlyph state="closed" />
                </span>
                <span className="lrt">{g.email}</span>
                <span className="lrsub">{g.from ? `Unsubscribed from ${g.from.subject}` : "Unsubscribed"}</span>
                <span className="lrsp" />
                <span className="when">{rowTime(g.atIso, nowIso)}</span>
              </div>
            ))}
          </section>
        )}
      </div>
    </section>
  );
}

function Figure({ label, n }: { label: string; n: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{n}</dd>
    </div>
  );
}

function Row({ b, focused, nowIso }: { b: BroadcastRecord; focused: boolean; nowIso: string }) {
  const draft = b.state === "draft";
  const { tally: t } = b;
  const num = (n: number, name: string, wide = false) => (
    <span className={`num ${wide ? "wide" : ""}`} data-none={n > 0 ? undefined : ""} aria-label={draft ? undefined : `${n} ${name}`}>
      {draft ? "" : n}
    </span>
  );
  const when = draft ? `Started ${rowTime(b.createdIso, nowIso)}` : b.state === "scheduled" && b.sendIso ? whenLabel(b.sendIso) : rowTime(b.sentIso ?? b.sendIso ?? b.createdIso, nowIso);
  return (
    <Link href={`/admin/broadcasts/${b.id}`} prefetch={false} className="lr pf-cast-row" data-pf="ListRow" data-row-id={b.id} data-state="rest" data-focused={focused ? "true" : "false"}>
      <span className="lrs" />
      <span className="lrl">
        <StatusGlyph state={broadcastGlyph[b.state]} />
      </span>
      <span className="lrt">{b.subject || "No subject yet"}</span>
      <span className="lrsub">{b.opening}</span>
      <span className="lrsp" />
      <span className="aud">{audienceLabel[b.audience]}</span>
      {num(t.sent, "sent")}
      {num(t.waiting, "waiting")}
      {num(t.failed, "failed")}
      {num(b.left, "unsubscribed", true)}
      <span className="when">{when}</span>
    </Link>
  );
}
