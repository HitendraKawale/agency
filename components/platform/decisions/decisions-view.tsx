"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/platform/button";
import { Cursor } from "@/components/platform/cursor";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { Icon } from "@/components/platform/icon";
import { Avatar, StateNotice } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { LinkTabs } from "@/components/platform/view-tabs";
import { groupsOf, lineOf, stateGlyph, stateLabel, views, type Decision, type DecisionsData, type View } from "@/lib/decisions/decision";
import type { Command } from "@/lib/platform/commands";
import { rowTime } from "@/lib/platform/inbox";
import { onInteractive } from "@/lib/platform/keys";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { NewDecision } from "./new-decision";
import "./decisions.css";

const NEW: { group: string; commands: Command[]; hides: string[] } = {
  group: "Decisions",
  commands: [{ id: "page-new", group: "Decisions", label: "New decision", lead: { kind: "icon", name: "plus" }, keys: ["C"], run: { kind: "page", id: "new" } }],
  hides: [],
};

/** A14 Decisions: what the crew has decided and why, by what it is about, open ones first. J and K move, Enter opens, C writes a new one. */
export function DecisionsView({ data, view }: { data: DecisionsData; view: View }) {
  const { decisions, projects, nowIso, live } = data;
  const router = useRouter();
  const groups = useMemo(() => groupsOf(decisions, view), [decisions, view]);
  const order = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  useRefresh(live);

  const [focusId, setFocusId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  useRowMotion(scroller, order, view);
  useEffect(() => {
    if (focusId) scroller.current?.querySelector(`[data-row-id="${focusId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);
  const move = (delta: 1 | -1) => (e: KeyboardEvent) => {
    e.preventDefault();
    const at = order.findIndex((d) => d.id === focusId);
    const next = at === -1 ? (delta === 1 ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, at + delta));
    setFocusId(order[next]?.id ?? null);
  };
  const open = useCallback((id: number) => router.push(`/admin/decisions/${id}`), [router]);

  useKey("j, down", move(1), [order, focusId]);
  useKey("k, up", move(-1), [order, focusId]);
  useKey("enter", () => {
    if (!onInteractive() && focusId !== null) open(focusId);
  }, [focusId, open]);
  useKey("escape", () => setFocusId(null), []);
  useKey("c", (e) => {
    e.preventDefault();
    setAdding(true);
  }, [], live);
  useRegisterPageCommands(live ? NEW : null, () => setAdding(true));

  const add = live && (
    <Button tone="primary" hint="C" onClick={() => setAdding(true)} aria-keyshortcuts="C" aria-label="New decision" data-head-action>
      New<span className="pf-wide"> decision</span>
    </Button>
  );
  return (
    <section className="pf-page" aria-label="Decisions">
      <header className="pf-head">
        <h1>Decisions</h1>
        <LinkTabs label="Views" active={view} tabs={views.map((v) => ({ id: v.id, label: v.label, href: v.id === "all" ? "/admin/decisions" : `/admin/decisions?view=${v.id}` }))} />
        <span className="pf-grow" />
        {add}
      </header>
      <div className="pf-scroll pf-decisions" ref={scroller}>
        <Cursor at={focusId ? `[data-row-id="${focusId}"]` : null} shape={view} />
        {decisions.length === 0 ? (
          <div className="pf-notice">
            <StateNotice lead={<Icon name="decision" />} title="No decisions yet" body="Write down what you decided and why, so nobody has to ask twice." action={add} />
          </div>
        ) : order.length === 0 ? (
          <p className="pf-empty">Nothing is open.</p>
        ) : (
          <>
            <div className="pf-dec-cols" aria-hidden>
              <span className="pf-grow" />
              <span className="state">Status</span>
              <span className="said">Comments</span>
              <span className="crew">Crew</span>
              <span className="when">Updated</span>
            </div>
            {groups.map((g) => (
              <div key={g.id} data-group-key={g.id} role="group" aria-label={g.label}>
                <div className="gh" data-pf="GroupHeader">
                  <span className="ghg" />
                  <span className="ghl">{g.label}</span>
                  <span className="ghc">{g.rows.length}</span>
                  <span className="ghs" />
                </div>
                {g.rows.map((d) => (
                  <Row key={d.id} decision={d} nowIso={nowIso} focused={d.id === focusId} />
                ))}
              </div>
            ))}
          </>
        )}
      </div>
      {live && <NewDecision projects={projects} open={adding} onOpenChange={setAdding} onAdded={open} />}
    </section>
  );
}

function Row({ decision: d, nowIso, focused }: { decision: Decision; nowIso: string; focused: boolean }) {
  const said = d.comments.length;
  // whoever wrote it, then whoever spoke
  const crew = [d.author, ...d.comments.map((c) => c.author)].filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i);
  return (
    <Link href={`/admin/decisions/${d.id}`} prefetch={false} className="lr pf-dec-row" data-pf="ListRow" data-row-id={d.id} data-state="rest" data-focused={focused ? "true" : "false"}>
      <span className="lrs" />
      <span className="lrl">
        <StatusGlyph state={stateGlyph[d.state]} />
      </span>
      <span className="lrt">{d.title}</span>
      <span className="lrsub">{lineOf(d)}</span>
      <span className="lrsp" />
      <span className="state">{stateLabel[d.state]}</span>
      <span className="said" data-none={said ? undefined : ""}>
        {said === 0 ? "None" : said}
      </span>
      <span className="crew">
        {crew.slice(0, 3).map((c) => (
          <Avatar key={c.id} initials={c.initials} title={c.name} />
        ))}
      </span>
      <span className="lrm">{rowTime(d.updatedIso, nowIso)}</span>
    </Link>
  );
}
