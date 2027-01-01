"use client";

import "./system.css";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { dismissAction, restoreAction, sendAgainAction } from "@/app/(platform)/admin/jobs/actions";
import { useMay } from "@/components/platform/access";
import { Button, IconButton } from "@/components/platform/button";
import { Cursor, useSwap } from "@/components/platform/cursor";
import { Icon } from "@/components/platform/icon";
import { MorphSheet } from "@/components/platform/morph-sheet";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { usePresence } from "@/components/platform/pipeline/use-presence";
import { PropRow, StateNotice } from "@/components/platform/primitives";
import { SidePanel } from "@/components/platform/side-panel";
import { MorphGlyph, StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useIsPhone, useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { fullMoment, groupGlyph, groupLabel, jobGroups, momentLabel, whenNext, type JobRow, type JobsData } from "@/lib/jobs/kinds";
import type { Command } from "@/lib/platform/commands";
import { onInteractive } from "@/lib/platform/keys";
import { table } from "@/lib/platform/motion";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";

const MAX_TRIES = 5;
const timeOf = (j: JobRow, nowIso: string) => (j.group === "waiting" ? whenNext(j.atIso, nowIso, j.tries) : j.group === "running" ? "Now" : momentLabel(j.atIso, nowIso));
/** An admin can act on a job that gave up, whether or not it was dismissed. */
const gaveUp = (j: JobRow) => j.group === "dead" || j.group === "dismissed";

/**
 * A16 Jobs: the outbox, dead ones first. J and K move, Space peeks and X selects. An admin sends dead jobs again (R) or
 * dismisses them (D), the selection when there is one. Dismissed ones stay at the end of the list.
 */
export function JobsView({ jobs, totals, nowIso }: JobsData) {
  const admin = useMay("people");
  const phone = useIsPhone();
  const [focusId, setFocusId] = useState<number | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());
  const [peekOpen, setPeekOpen] = useState(false);
  const [busy, startTransition] = useTransition();
  const scroller = useRef<HTMLDivElement>(null);
  useRefresh(true);

  const focused = jobs.find((j) => j.id === focusId);
  const chosen = useMemo(() => jobs.filter((j) => selected.has(j.id) && gaveUp(j)), [jobs, selected]);
  const targets = useMemo(() => (admin ? (chosen.length > 0 ? chosen : focused && gaveUp(focused) ? [focused] : []) : []), [admin, chosen, focused]);
  const dismissable = targets.filter((j) => j.group === "dead");

  const act = (ids: number[], action: typeof dismissAction, said: (n: number) => string, undo?: () => void) => {
    if (ids.length === 0) return;
    startTransition(async () => {
      const result = await action(ids);
      if (!result.ok) return toast(result.message);
      setSelected(new Set());
      // the cursor stays among the dead ones, so they can be gone through one after another
      if (focusId !== null && ids.includes(focusId)) {
        const at = jobs.findIndex((j) => j.id === focusId);
        const left = (list: readonly JobRow[]) => list.find((j) => j.group === "dead" && !ids.includes(j.id));
        const next = left(jobs.slice(at)) ?? left(jobs.slice(0, at).reverse());
        if (next) setFocusId(next.id);
      }
      toast(said(result.count), { undo });
    });
  };
  const again = (on: readonly JobRow[]) => act(on.map((j) => j.id), sendAgainAction, (n) => (n === 1 ? "Sending again" : `Sending ${n} again`));
  const dismiss = (on: readonly JobRow[]) => {
    const ids = on.filter((j) => j.group === "dead").map((j) => j.id);
    act(ids, dismissAction, (n) => (n === 1 ? "Dismissed" : `${n} dismissed`), () => act(ids, restoreAction, (n) => (n === 1 ? "Back in Dead" : `${n} back in Dead`)));
  };

  useRowMotion(scroller, jobs, "jobs");
  useEffect(() => {
    if (focusId) scroller.current?.querySelector(`[data-row-id="${focusId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);
  const move = (delta: 1 | -1) => (e: KeyboardEvent) => {
    e.preventDefault();
    const at = jobs.findIndex((j) => j.id === focusId);
    const next = at === -1 ? (delta === 1 ? 0 : jobs.length - 1) : Math.min(jobs.length - 1, Math.max(0, at + delta));
    setFocusId(jobs[next]?.id ?? null);
  };
  const toggle = useCallback((id: number) => {
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  useKey("j, down", move(1), [jobs, focusId]);
  useKey("k, up", move(-1), [jobs, focusId]);
  useKey("space", (e) => {
    if (onInteractive()) return;
    e.preventDefault();
    if (focused) setPeekOpen((o) => !o);
    else if (jobs[0]) {
      setFocusId(jobs[0].id);
      setPeekOpen(true);
    }
  }, [focused, jobs]);
  useKey("x", () => {
    if (focused && gaveUp(focused)) toggle(focused.id);
  }, [focused, toggle], admin);
  // a key held down would go through the list one job after another
  useKey("r", (e) => {
    if (!e.repeat) again(targets);
  }, [targets], !busy && targets.length > 0);
  useKey("d", (e) => {
    if (!e.repeat) dismiss(targets);
  }, [targets], !busy && dismissable.length > 0);
  useKey("escape", () => {
    if (peekOpen) setPeekOpen(false);
    else setSelected(new Set());
  }, [peekOpen]);

  const commands = useMemo(() => {
    if (targets.length === 0) return null;
    const group = targets.length === 1 ? (targets[0]?.name ?? "") : `${targets.length} jobs`;
    const list: Command[] = [{ id: "page-again", group, label: "Send again", keywords: "redrive retry", lead: { kind: "icon", name: "jobs" }, keys: ["R"], run: { kind: "page", id: "again" } }];
    if (dismissable.length > 0) list.push({ id: "page-dismiss", group, label: "Dismiss", lead: { kind: "icon", name: "close" }, keys: ["D"], run: { kind: "page", id: "dismiss" } });
    return { group, commands: list, hides: [] };
  }, [targets, dismissable.length]);
  useRegisterPageCommands(commands, (id) => {
    if (id === "again") again(targets);
    else if (id === "dismiss") dismiss(targets);
  });

  // the peek and the bar keep what they showed while they leave
  const [shown, setShown] = useState<JobRow | undefined>(undefined);
  if (focused && focused !== shown) setShown(focused);
  const [count, setCount] = useState(0);
  if (chosen.length > 0 && chosen.length !== count) setCount(chosen.length);
  const bulk = usePresence(chosen.length > 0, table.overlayOpen);
  const peeking = peekOpen && focused !== undefined;
  const closePeek = useCallback(() => setPeekOpen(false), []);
  const rowElement = useCallback(() => (focusId ? (scroller.current?.querySelector(`[data-row-id="${focusId}"]`) ?? null) : null), [focusId]);
  const peek = shown && <JobPeek job={shown} nowIso={nowIso} admin={admin} busy={busy} position={jobs.findIndex((j) => j.id === shown.id)} onAgain={() => again([shown])} onDismiss={() => dismiss([shown])} onClose={closePeek} />;

  return (
    <>
      <section className="pf-page" aria-label="Jobs">
        <header className="pf-head">
          <h1>Jobs</h1>
        </header>
        <div className="pf-scroll pf-jobs" ref={scroller}>
          <Cursor at={focusId ? `[data-row-id="${focusId}"]` : null} shape="jobs" />
          {jobs.length === 0 ? (
            <div className="pf-notice">
              <StateNotice lead={<Icon name="jobs" />} title="Nothing to run" body="Emails wait here for a few seconds before they go, and one that can't be sent stays until somebody deals with it." />
            </div>
          ) : (
            <>
              <dl className="pf-figs">
                {(["dead", "waiting", "done"] as const).map((g) => (
                  <div key={g}>
                    <dt>{groupLabel[g]}</dt>
                    <dd>{totals[g]}</dd>
                  </div>
                ))}
              </dl>
              <div role="listbox" aria-label="Jobs" aria-multiselectable={admin}>
                {jobGroups.map((g) => {
                  const rows = jobs.filter((j) => j.group === g);
                  if (rows.length === 0) return null;
                  return (
                    <div key={g} data-group-key={g} role="group" aria-label={groupLabel[g]}>
                      <div className="gh" data-pf="GroupHeader">
                        <span className="ghg">
                          <StatusGlyph state={groupGlyph[g]} />
                        </span>
                        <span className="ghl">{groupLabel[g]}</span>
                        <span className="ghc">{totals[g]}</span>
                        <span className="ghs" />
                      </div>
                      {rows.map((j) => (
                        <div
                          key={j.id}
                          className="lr pf-job-row"
                          data-pf="ListRow"
                          data-row-id={j.id}
                          data-state={selected.has(j.id) && gaveUp(j) ? "selected" : "rest"}
                          data-focused={j.id === focusId ? "true" : "false"}
                          role="option"
                          aria-selected={selected.has(j.id)}
                          onClick={(e) => {
                            setFocusId(j.id);
                            if ((e.metaKey || e.ctrlKey) && admin && gaveUp(j)) toggle(j.id);
                            else setPeekOpen(true);
                          }}
                        >
                          <span className="lrs" />
                          <span className="lrl">
                            <MorphGlyph state={groupGlyph[j.group]} />
                          </span>
                          <span className="lrt">{j.name}</span>
                          <span className="lrsub">{[j.about, j.group === "done" ? null : j.reason].filter(Boolean).join(" · ")}</span>
                          <span className="lrsp" />
                          <span className="tries">{j.tries > 0 && `${j.tries} ${j.tries === 1 ? "try" : "tries"}`}</span>
                          <span className="when">{timeOf(j, nowIso)}</span>
                        </div>
                      ))}
                      {rows.length < totals[g] && <p className="pf-jobs-more">{`${totals[g] - rows.length} more`}</p>}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
        {bulk.mounted && (
          <div className="pf-bulk" data-open={bulk.shown && chosen.length > 0 ? "true" : "false"} role="status">
            <span>{count} selected</span>
            <Button tone="ghost" hint="D" disabled={busy || dismissable.length === 0} onClick={() => dismiss(chosen)}>
              Dismiss
            </Button>
            <Button tone="primary" hint="R" disabled={busy} onClick={() => again(chosen)}>
              Send again
            </Button>
          </div>
        )}
      </section>
      <SidePanel open={peeking && !phone} kind="peek">
        {peek}
      </SidePanel>
      <MorphSheet open={phone && peeking} onClose={closePeek} origin={rowElement} label={shown?.name ?? "Job"}>
        {peek}
      </MorphSheet>
    </>
  );
}

const happened: Record<JobRow["group"], string> = { dead: "Gave up", dismissed: "Gave up", waiting: "Runs", running: "Runs", done: "Done" };

function JobPeek({ job, nowIso, admin, busy, position, onAgain, onDismiss, onClose }: { job: JobRow; nowIso: string; admin: boolean; busy: boolean; position: number; onAgain: () => void; onDismiss: () => void; onClose: () => void }) {
  const body = useRef<HTMLDivElement>(null);
  useSwap(body, String(job.id), position);
  return (
    <aside className="pf-peek-col" aria-label={`${job.name}, peek`}>
      <div className="pf-peek-top" data-sheet-grab>
        <MorphGlyph state={groupGlyph[job.group]} />
        <span>{job.group === "done" ? "Done" : groupLabel[job.group]}</span>
        <span className="pf-grow" />
        <IconButton icon="close" label="Close" keys={["Esc"]} onClick={onClose} />
      </div>
      <div className="pf-peek-body pf-job-peek" ref={body}>
        <div className="pf-peek-title">
          <h2>{job.name}</h2>
          {gaveUp(job) && <p>{job.tries >= MAX_TRIES ? `It failed ${job.tries} times and stopped trying.` : "It stopped after a failure that trying again by itself wouldn't fix."}</p>}
        </div>
        <div className="pf-peek-props">
          {job.about && <PropRow label="About">{job.projectId ? <Link className="pf-quiet-link" href={`/admin/clients/${job.projectId}`}>{job.about}</Link> : job.about}</PropRow>}
          {job.reason && <PropRow label={gaveUp(job) ? "Why" : "Last failure"}>{job.reason}</PropRow>}
          <PropRow label="Tries">{job.tries === 0 ? "None yet" : `${job.tries} of ${MAX_TRIES}`}</PropRow>
          <PropRow label="Added">{fullMoment(job.createdIso)}</PropRow>
          <PropRow label={happened[job.group]}>{job.group === "waiting" ? whenNext(job.atIso, nowIso, job.tries) : job.group === "running" ? "Now" : fullMoment(job.atIso)}</PropRow>
        </div>
        {!admin && gaveUp(job) && <p className="pf-job-note">An admin can see why and send it again.</p>}
        {job.error && (
          <div className="pf-job-raw">
            <h3>What came back</h3>
            <p>{job.error}</p>
          </div>
        )}
        {job.details && (
          <div className="pf-job-raw">
            <h3>What it carries</h3>
            <dl>
              {job.details.map((d) => (
                <div key={d.label}>
                  <dt>{d.label}</dt>
                  <dd>{d.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
      {admin && gaveUp(job) && (
        <div className="pf-peek-foot">
          {job.group === "dead" && (
            <Button hint="D" disabled={busy} onClick={onDismiss}>
              Dismiss
            </Button>
          )}
          <Button tone="primary" hint="R" disabled={busy} onClick={onAgain}>
            Send again
          </Button>
        </div>
      )}
    </aside>
  );
}
