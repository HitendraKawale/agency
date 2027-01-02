// The Client page (A3): one project, told the way the client's own Project page (C2) tells it, plus whose move
// it is. Overview answers three things in order: what is waiting and on whom, where the phases stand, and
// what was said last. Proposal, Work and Money are the other tabs.
import type { GlyphState } from "@/components/platform/status-glyph";
import type { ChangePress } from "@/lib/changes/change";
import type { HandoverPress } from "@/lib/handover/handover";
import type { LifecycleEntry, LifecycleStepId } from "@/lib/platform/lifecycle";
import type { ActivityEntry } from "@/lib/platform/pipeline";
import type { EstimateInputs } from "@/lib/platform/estimate";
import type { ClientMoney } from "@/lib/platform/money";
import type { ProjectScope } from "@/lib/platform/scope";
import type { Issue } from "@/lib/platform/work";
import type { Work } from "@/lib/work/plan";

export const clientTabs = [
  { id: "overview", label: "Overview" },
  { id: "proposal", label: "Proposal" },
  { id: "work", label: "Work" },
  { id: "money", label: "Money" },
] as const;
export type ClientTab = (typeof clientTabs)[number]["id"];

export function parseClientTab(v: string | string[] | undefined): ClientTab {
  return clientTabs.find((t) => t.id === v)?.id ?? "overview";
}

/**
 * A card's one action: a link somewhere, or something the crew sends (a nudge, a resent price) that shows
 * `sent` once the server has it.
 */
export type WaitingAction = { label: string; href: string } | { label: string; sent: string } | { label: string; act: WorkAct } | { label: string; change: ChangePress } | { label: string; quiet: QuietPress } | { label: string; handover: HandoverPress };

/** On a card about a quiet client (lib/chase): write to them now, send a failed warning again, or stop the clock. */
export type QuietPress = "nudge" | "resend" | "hold";

/** What a card about the work does when it is pressed (lib/work/write.ts); the Client page runs it. */
export type WorkAct =
  | { kind: "start" }
  | { kind: "ask"; phaseId: string }
  | { kind: "approved"; phaseId: string }
  | { kind: "received" | "missing"; needId: string }
  | { kind: "resend"; what: { updateId: number } | { phaseId: string } };

export type WaitingItem = {
  id: string;
  glyph: GlyphState;
  /** the object that is waiting */
  title: string;
  /** what happens because of it: the amount, the date it moves */
  body: string;
  /** none for someone who may not go where it leads */
  action?: WaitingAction;
  /** the other answer, where there are two */
  other?: WaitingAction;
};

/** `who` marks a milestone that depends on the client ("yours"), or one that is done. */
export type Milestone = { label: string; dateIso: string | null; who: "ours" | "yours" | "done" };

export type Phase = {
  name: string;
  startIso: string;
  endIso: string;
  state: "done" | "active" | "next";
  /** the current phase's line under its name, "Now · 5 of 11 tasks done" */
  note?: string;
  progress?: 25 | 50 | 75;
  milestones: Milestone[];
};

/** A phase update is comment-sized: it says what changed and what happens next, nothing longer. */
export const updateLimit = 280;

export type ProjectUpdate = {
  health: "ontrack" | "atrisk" | "late";
  phase: string;
  body: string;
  initials: string;
  author: string;
  whenIso: string;
};

/**
 * What the client's own pages (/c) say, in their words: the cards waiting on them, the updates with their
 * titles, each step's fact as they would read it, and the changes we priced for them.
 */
export type ClientSide = {
  viewer: { name: string; initials: string };
  waiting: {
    id: string;
    glyph: GlyphState;
    title: string;
    body: string;
    action: { label: string; primary?: boolean } & ({ href: string; external?: boolean } | { upload: { sent: string } });
  }[];
  updates: { title?: string; body: string; author: string; initials: string; whenIso: string }[];
  steps: Partial<Record<LifecycleStepId, string>>;
  changes: {
    id: string;
    title: string;
    /** the change's price before GST, what its invoice will come to with it, and the dates it moves */
    pricePaise: number;
    billedPaise?: number;
    /** its branch in the history */
    branch?: string;
    goLive: { fromIso: string; toIso: string };
    /** the phase whose end it moves, which is what they agree to when it is stored */
    ends?: { phase: string; fromIso: string; toIso: string };
    note: { author: string; initials: string; whenIso: string; body: string };
    /** what carries on until they answer: "we keep building the English flow" */
    meanwhile: string;
  }[];
  /** what they earn by sending us people (lib/referrals): their cut, their link, and who came of it */
  referral?: { cutPct: number; link: string; people: { name: string; line: string; earnedPaise: number }[] };
};

export type ClientOverview = {
  /** what is being built, under the client's name */
  headline: string;
  /** the client's name as the crew says it, for "Waiting on Lumen" */
  shortName: string;
  /** after the step's word: "Phase 3 of 3, Launch. Live on 16 Dec." */
  statusLine?: string;
  onClient: WaitingItem[];
  onUs: WaitingItem[];
  /** the ten steps, in order */
  lifecycle: LifecycleEntry[];
  /** the services and non-negotiables this project gets, point by point (Proposal tab) */
  scope: ProjectScope;
  /** the scope items shown open when the Proposal tab opens */
  scopeOpen?: string[];
  /** the client's own numbers for "What it could earn" (Proposal tab) */
  estimate?: EstimateInputs;
  /** the project's issues from Linear, with any agent's turns (Work tab) */
  issues: Issue[];
  phases: Phase[];
  /** the proposal line in the properties column, when the Overview knows more than the Pipeline row */
  proposal?: string;
  update?: ProjectUpdate;
  /** a stored project's phases, needs and updates, once its proposal is signed (lib/work); the fixtures' are drawn above */
  work?: Work;
  /** money in paise, GST included, once something has been invoiced */
  paid?: { paidPaise: number; totalPaise: number };
  /** invoices, what is still to invoice and maintenance (Money tab) */
  money?: ClientMoney;
  activity: ActivityEntry[];
  /** the client's own pages, for projects that have a client login */
  forClient?: ClientSide;
};

/** A phase's glyph: a done phase is ticked, the current one is the step's, the rest are empty rings. */
export function phaseGlyph(state: Phase["state"]): GlyphState {
  return state === "done" ? "done" : state === "active" ? "active" : "draft";
}
