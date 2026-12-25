"use client";

import type { ReactNode } from "react";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink } from "@/components/platform/button";
import { PhaseRow } from "@/components/platform/project";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { UpdatePost } from "@/components/platform/thread";
import type { WorkAct } from "@/lib/platform/client";
import { agoLabel, shortDate } from "@/lib/platform/format";
import { actTakes } from "@/lib/work/acts";
import { currentPhase, linkIn, needDue, timeline, type Work, type WorkNeed } from "@/lib/work/plan";
import "./work.css";

/** A button for a change to the work; nothing for someone who may not make it. */
export function ActButton({ act, tone, onAct, busy, children }: { act: WorkAct; tone?: "primary" | "quiet" | "ghost"; onAct: (act: WorkAct) => void; busy: boolean; children: ReactNode }) {
  return useMay(actTakes[act.kind]) ? (
    <Button tone={tone} disabled={busy} onClick={() => onAct(act)}>
      {children}
    </Button>
  ) : null;
}

/** What an update's time says: when, and what has become of its email. */
export const updateWhen = (u: { dayIso: string; mailed: string | null }, todayIso: string) => `${agoLabel(u.dayIso, todayIso)}${u.mailed === "failed" ? " · Email didn't send" : ""}`;

/**
 * The Work tab of a stored project: its phases with the approval of the one that is on, what the client owes us, and every
 * update. `them` is the client's first name; `open` is false on a paused or closed project, which can't be changed.
 */
export function LiveWork({ work, them, open, todayIso, onAct, busy }: { work: Work; them: string; open: boolean; todayIso: string; onAct: (act: WorkAct) => void; busy: boolean }) {
  const phases = timeline(work, them);
  const now = open ? currentPhase(work) : undefined;
  return (
    <div className="pf-lw">
      <section aria-label="Phases">
        <h3 className="pf-h">
          Phases <span>{phases.length}</span>
        </h3>
        <div className="pf-lw-phases">
          {phases.map((p, i) => {
            const phase = work.phases[i];
            return (
              <div key={phase?.id ?? p.name}>
                <PhaseRow phase={{ ...p, milestones: [] }} />
                {phase?.approved?.crew && <p className="pf-lw-by">{`${phase.approved.crew} recorded it for ${them}.`}</p>}
                {phase && phase.lines.length > 0 && <p className="pf-lw-by">{phase.lines.join(", ")}</p>}
                {open && !work.startedIso && i === 0 && (
                  <div className="pf-lw-do">
                    <ActButton act={{ kind: "start" }} tone="primary" onAct={onAct} busy={busy}>
                      Start the work
                    </ActButton>
                  </div>
                )}
                {now && phase?.id === now.id && (
                  <div className="pf-lw-do">
                    {!now.askedAtIso && (
                      <ActButton act={{ kind: "ask", phaseId: now.id }} onAct={onAct} busy={busy}>
                        Ask {them} to approve
                      </ActButton>
                    )}
                    <ActButton act={{ kind: "approved", phaseId: now.id }} tone={now.askedAtIso ? "quiet" : "ghost"} onAct={onAct} busy={busy}>
                      Already approved
                    </ActButton>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {work.needs.length > 0 && (
        <section className="pf-client-section" aria-label={`What we need from ${them}`}>
          <h3 className="pf-h">
            What we need from {them} <span>{work.needs.filter((n) => n.state !== "received").length || "All here"}</span>
          </h3>
          <ul className="pf-lw-needs">
            {[...work.needs].sort((a, b) => (a.dateIso ?? "").localeCompare(b.dateIso ?? "")).map((n) => (
              <Need key={n.id} need={n} open={open} todayIso={todayIso} onAct={onAct} busy={busy} />
            ))}
          </ul>
        </section>
      )}

      <section className="pf-client-section" aria-label="Updates">
        <h3 className="pf-h">
          Updates {work.updates.length > 0 && <span>{work.updates.length}</span>}
        </h3>
        {work.updates.length === 0 ? (
          <p className="pf-none">{work.startedIso ? "Nothing posted yet." : "They start with the work."}</p>
        ) : (
          <div className="pf-lw-updates">
            {work.updates.map((u) => (
              <UpdatePost key={u.id} state={u.health} phase={u.movedTo ? `${u.phase}, ends ${shortDate(u.movedTo)}` : u.phase} body={u.body} initials={u.initials} author={u.author} when={updateWhen(u, todayIso)} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Need({ need: n, open, todayIso, onAct, busy }: { need: WorkNeed; open: boolean; todayIso: string; onAct: (act: WorkAct) => void; busy: boolean }) {
  const link = linkIn(n.note);
  const said = n.state === "received" ? `Received ${shortDate(n.dayIso ?? todayIso)}` : n.state === "sent" ? `Sent ${shortDate(n.dayIso ?? todayIso)}, not checked` : needDue(n, todayIso);
  return (
    <li>
      <StatusGlyph state={n.state === "received" ? "done" : n.state === "sent" ? "waiting" : n.dateIso !== null && n.dateIso < todayIso ? "overdue" : "draft"} />
      <div>
        <p>{n.label}</p>
        <p className="dim">{said}</p>
        {n.note && <p className="dim pf-lw-note">{n.note}</p>}
      </div>
      <span className="pf-lw-do">
        {link && (
          <ButtonLink href={link} tone="ghost" target="_blank" rel="noreferrer nofollow">
            Open the link
          </ButtonLink>
        )}
        {open && n.state !== "received" && (
          <ActButton act={{ kind: "received", needId: n.id }} onAct={onAct} busy={busy}>
            We have it
          </ActButton>
        )}
        {open && n.state !== "open" && (
          <ActButton act={{ kind: "missing", needId: n.id }} tone="ghost" onAct={onAct} busy={busy}>
            Not here
          </ActButton>
        )}
      </span>
    </li>
  );
}
