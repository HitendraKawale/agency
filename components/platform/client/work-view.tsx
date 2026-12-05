"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/platform/button";
import { Avatar, Chip } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { Composer } from "@/components/platform/thread";
import { acknowledge } from "@/lib/platform/fake-server";
import { shortDate } from "@/lib/platform/format";
import type { Crew } from "@/lib/platform/pipeline";
import { openIssue, turnGlyph, type AgentTurn, type Issue } from "@/lib/platform/work";

/** After an approved turn, the agent's next one. */
const nextTurn: Record<string, { kind: string; body: string }> = {
  Plan: { kind: "Change", body: "Making the change the plan describes." },
  Change: { kind: "Verify", body: "Checking the change on staging." },
  Verify: { kind: "Merge", body: "Merging the approved change, then checking it on production." },
};

/** What the row says about an agent's issue: whose move it is. */
function agentChip(issue: Issue): { label: string; tone: "none" | "attention" } {
  const last = issue.turns?.at(-1);
  if (last?.state === "waiting") return { label: `Agent, waiting for ${issue.reviewer ?? "a person"}`, tone: "attention" };
  if (last?.state === "running") return { label: "Agent, working", tone: "none" };
  return { label: "Agent", tone: "none" };
}

/** The waiting turn on an issue, by index, or -1. */
const waitingAt = (issue: Issue | undefined) => issue?.turns?.findIndex((t) => t.state === "waiting") ?? -1;

/**
 * The agent turns on a project's issues, and the two answers a person gives a waiting turn. It lives on the Client
 * page rather than the Work tab, so Approve also works from the command menu (Cmd K) on any tab. An answer shows
 * at once with "Sending" until the server has it, and the agent's next turn appears as running.
 */
export function useAgentTurns(initial: Issue[], me: Crew | undefined, todayIso: string) {
  const [issues, setIssues] = useState(initial);
  const myName = me?.name ?? "you";

  /** Settle turn `at` with its note, start `next` after it, then confirm the note once the server has it. */
  const settle = (key: string, at: number, settled: (sending: string) => Partial<AgentTurn>, next: AgentTurn) => {
    const update = (sending: boolean) =>
      setIssues((list) =>
        list.map((i) => {
          if (i.key !== key || !i.turns) return i;
          const turns = i.turns.map((t, n): AgentTurn => (n === at ? { ...t, state: "done", ...settled(sending ? " · Sending" : "") } : t));
          return { ...i, turns: turns.length > at + 1 ? turns : [...turns, next] };
        }),
      );
    update(true);
    void acknowledge().then(() => update(false));
  };

  const approve = (key: string) => {
    const issue = issues.find((i) => i.key === key);
    const at = waitingAt(issue);
    const turn = issue?.turns?.[at];
    if (!turn) return;
    const follow = nextTurn[turn.kind] ?? { kind: "Next", body: "Carrying on from the approved turn." };
    settle(key, at, (sending) => ({ note: `Approved by ${myName}, ${shortDate(todayIso)}${sending}` }), { ...follow, when: "Now", state: "running", note: "Running" });
  };

  const sendBack = (key: string, words: string) => {
    const issue = issues.find((i) => i.key === key);
    const at = waitingAt(issue);
    const turn = issue?.turns?.[at];
    if (!turn || !words.trim()) return;
    settle(key, at, (sending) => ({ note: `Sent back by ${myName}: ${words.trim()}${sending}` }), {
      kind: turn.kind === "Plan" ? "Plan" : "Change",
      when: "Now",
      body: `Changing it to answer ${myName}'s note.`,
      state: "running",
      note: "Running",
    });
  };

  /** The first issue where the agent waits for a person, with what approving it does ("Approve and merge"). */
  const waiting = issues.find((i) => waitingAt(i) !== -1);
  const waitingTurn = waiting?.turns?.[waitingAt(waiting)];
  const approveLabel = waitingTurn && nextTurn[waitingTurn.kind]?.kind === "Merge" ? "Approve and merge" : "Approve";
  return { issues, approve, sendBack, waiting, approveLabel };
}

export type AgentTurns = ReturnType<typeof useAgentTurns>;

/**
 * The Work tab (A3): the project's issues, and the open issue's agent turns. An agent stops after each turn; the
 * waiting turn carries Approve (A) and Send back, which asks for a note.
 */
export function WorkView({ agent }: { agent: AgentTurns }) {
  const { issues } = agent;
  const [openKey, setOpenKey] = useState(() => openIssue(issues)?.key);
  const [sendingBack, setSendingBack] = useState(false);
  const [note, setNote] = useState("");
  const noteField = useRef<HTMLTextAreaElement>(null);
  const open = issues.find((i) => i.key === openKey);
  const approve = () => open && agent.approve(open.key);
  const sendBack = () => {
    if (!open || !note.trim()) return;
    agent.sendBack(open.key, note);
    setNote("");
    setSendingBack(false);
  };

  if (issues.length === 0) return <p className="pf-none">No issues in Linear for this project yet.</p>;

  return (
    <>
      <section aria-label="Issues">
        <h3 className="pf-h">
          Issues <span>{issues.length}</span>
        </h3>
        <div className="pf-money-rows" role="listbox" aria-label="Issues">
          {issues.map((i) => {
            const chip = i.who.kind === "agent" ? agentChip(i) : null;
            return (
              <div
                key={i.key}
                className="lr pf-issue"
                data-pf="ListRow"
                data-state={i.key === openKey ? "focused" : "rest"}
                role="option"
                aria-selected={i.key === openKey}
                tabIndex={0}
                onClick={() => i.turns && setOpenKey(i.key)}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && i.turns) {
                    e.preventDefault();
                    setOpenKey(i.key);
                  }
                }}
              >
                <span className="lrs" />
                <span className="lrl">
                  <StatusGlyph state={i.glyph} />
                </span>
                <span className="lrt">{i.title}</span>
                <span className="lrsub">{i.key}</span>
                <span className="lrsp" />
                <span className="lrr">
                  {chip && <Chip tone={chip.tone} label={chip.label} />}
                  {i.who.kind === "crew" && <Avatar initials={i.who.initials} title={i.who.name} />}
                  {i.who.kind === "chip" && <Chip label={i.who.label} />}
                </span>
                <span className="lrm">{i.meta}</span>
              </div>
            );
          })}
        </div>
      </section>

      {open?.turns && (
        <section className="pf-client-section" aria-label={`${open.key}, the agent's turns`}>
          <h3 className="pf-h">
            {open.title} <span>{open.key}, the agent&apos;s turns</span>
          </h3>
          <ol className="pf-turns">
            {open.turns.map((t, n) => (
              <li key={`${n}-${t.kind}`} className="at" data-pf="AgentTurn" data-state={t.state}>
                <span className="atg">
                  <StatusGlyph state={turnGlyph(t.state)} />
                </span>
                <div className="atb">
                  <div className="ath">
                    <span className="atk">{t.kind}</span>
                    <span className="atw">
                      Turn {n + 1} · {t.when}
                    </span>
                  </div>
                  <p className="atd">{t.body}</p>
                  <p className="atn">{t.state === "waiting" ? `Waiting for ${open.reviewer ?? "a person"}` : t.note}</p>
                  {t.state === "waiting" && (
                    <div className="ata">
                      {sendingBack ? (
                        <div className="pf-sendback">
                          <Composer
                            ref={noteField}
                            tone="crew"
                            placeholder="What should the agent change?"
                            label="Note for the agent"
                            value={note}
                            onChange={setNote}
                            onSend={sendBack}
                          />
                          <Button tone="ghost" onClick={() => setSendingBack(false)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <>
                          <Button hint="A" onClick={approve}>
                            {nextTurn[t.kind]?.kind === "Merge" ? "Approve and merge" : "Approve"}
                          </Button>
                          <Button
                            tone="ghost"
                            onClick={() => {
                              setSendingBack(true);
                              requestAnimationFrame(() => noteField.current?.focus());
                            }}
                          >
                            Send back
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
