// The Work tab (A3): the project's issues as Linear has them, and the turns an agent takes on an issue. An agent
// works in turns (plan, change, verify, merge) and stops after each one: a person approves it before the next
// turn runs, or sends it back with a note, the way Linear's agent sessions hand work back and forth.
import type { GlyphState } from "@/components/platform/status-glyph";

export type TurnState = "done" | "waiting" | "running";

export type AgentTurn = {
  kind: string;
  /** "1 Dec" or "2 Dec, 10:42" */
  when: string;
  body: string;
  state: TurnState;
  /** "Approved by Mayank, 1 Dec", "Sent back by Aryan: …" */
  note?: string;
};

export type Issue = {
  /** the Linear identifier, LUM-21 */
  key: string;
  title: string;
  glyph: GlyphState;
  /** due date, sent date or done date, as the row's last column says it */
  meta: string;
  /** who has it: the agent, a crew member's initials, or a chip saying whose move it is */
  who: { kind: "agent" } | { kind: "crew"; initials: string; name: string } | { kind: "chip"; label: string };
  turns?: AgentTurn[];
  /** the crew member an agent's waiting turn waits for */
  reviewer?: string;
};

export function turnGlyph(state: TurnState): GlyphState {
  return state === "done" ? "done" : state === "waiting" ? "waiting" : "active";
}

/** The issue the Work tab opens on: the first one where an agent waits for a person, else the first with turns. */
export function openIssue(issues: readonly Issue[]): Issue | undefined {
  return issues.find((i) => i.turns?.some((t) => t.state === "waiting")) ?? issues.find((i) => i.turns?.length);
}
