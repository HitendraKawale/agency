// The ten steps every project moves through, in order (Notion, "Blank Agency Customer dashboard"). The client
// sees the same steps from their side. Steps 6, 7 and 9 run alongside the rest once they start: updates keep
// going out, the inactivity clock keeps running, and invoices follow the phases. The last is ours to take once the work is
// done (lib/handover).
import type { GlyphState } from "@/components/platform/status-glyph";
import { isOpen, type OpenStep, type PipelineRow } from "@/lib/platform/pipeline";

export const lifecycleSteps = [
  { id: "request", name: "Request", about: "From /contact, or added by hand for calls, referrals and offline leads", clientAbout: "You told us what you'd like built" },
  { id: "proposal", name: "Proposal", about: "Built from the proposal kit, emailed with a link to the dashboard", clientAbout: "Scope, price and timeline, on this page and by email" },
  { id: "revisions", name: "Revisions", about: "Each round is a new version, and earlier versions stay readable", clientAbout: "Ask for changes. Each round is a new version, and earlier ones stay readable" },
  { id: "accepted", name: "Accepted", about: "One version is accepted, which locks scope, price and timeline", clientAbout: "You accept one version, which fixes scope, price and dates" },
  { id: "account", name: "Client account", clientName: "Your account", about: "Their login: scope, phases, delivery dates and what waits on them", clientAbout: "This page, with everything waiting on you" },
  { id: "updates", name: "Live updates", about: "Every phase change shows here and in their view. At risk and late are emailed at once", clientAbout: "Every phase change shows here. If a date is at risk we email you at once" },
  { id: "changes", name: "Changes and inactivity", clientName: "Changes", about: "Changes are priced before work starts. 30 silent days pause it, 90 close it", clientAbout: "A change is priced before work starts. After 30 days without a reply work pauses, after 90 it closes" },
  { id: "maintenance", name: "Maintenance", about: "Hosting, database, email and domains, line by line, emailed monthly", clientAbout: "Hosting, database, email and domains, line by line, emailed monthly" },
  { id: "invoices", name: "Invoices", about: "Per approved phase, or once at the end, as agreed at sign-off", clientAbout: "Per approved phase, or once at the end, as agreed when you accept" },
  { id: "handover", name: "Handover", about: "The letter, the handover doc, files, their referral link and a quote they approve", clientAbout: "A letter from us, your files and your referral link, once the work is done" },
] as const;
export type LifecycleStepId = (typeof lifecycleSteps)[number]["id"];

/** done: behind us. now: the step the project is on. ongoing: running alongside. next: not reached. */
export type LifecycleState = "done" | "now" | "ongoing" | "next";

export type LifecycleEntry = {
  id: LifecycleStepId;
  state: LifecycleState;
  glyph: GlyphState;
  /** what happened, or what happens next; the step's own description when nothing more is known */
  fact: string;
  dateIso?: string;
};

/** The 30/90-day rule: no reply for 30 days pauses a project, 90 days closes it (lib/chase). Nothing is deleted. */
export const inactivity = { pauseDays: 30, closeDays: 90 } as const;

/** Where each Pipeline step sits in the lifecycle: the index of the step it is on. */
const stepIndex: Record<OpenStep, number> = { request: 0, proposal: 1, revision: 2, accepted: 3, active: 5 };
/** "Changes and inactivity": where a project whose work had started waits while it is paused. */
const inactivityIndex = 6;

/**
 * The lifecycle for a project that has no drawn history yet: every step before its Pipeline step is done, its
 * own step is now, and the rest are next. A paused or closed project ticks only as far as it had `reached`: a
 * closed one is on no step; a paused one is on step 7 if work had started, otherwise on the step it stopped at.
 * `tone` picks whose words each step's fact is in: the crew's (`about`) or the client's (`clientAbout`).
 */
export function lifecycleFromStep(row: Pick<PipelineRow, "step" | "reached">, tone: "crew" | "client" = "crew"): LifecycleEntry[] {
  const reached = isOpen(row.step) ? row.step : (row.reached ?? "active");
  const at = row.step === "paused" && reached === "active" ? inactivityIndex : stepIndex[reached];
  return lifecycleSteps.map((s, i): LifecycleEntry => {
    const fact = tone === "client" ? s.clientAbout : s.about;
    if (i < at || (i === at && row.step === "closed")) return { id: s.id, state: "done", glyph: "done", fact };
    if (i === at) return { id: s.id, state: "now", glyph: row.step === "paused" ? "paused" : "active", fact };
    return { id: s.id, state: "next", glyph: "draft", fact };
  });
}

/** "Step 6 of 10": the step the project is on, counting from 1. */
export function lifecyclePosition(entries: readonly LifecycleEntry[]): number | null {
  const i = entries.findIndex((e) => e.state === "now");
  return i === -1 ? null : i + 1;
}
