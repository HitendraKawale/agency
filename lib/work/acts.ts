// The crew's one-press changes to the work: what each takes (lib/crew/access.ts), and what the toast says it did. Pure, so
// the action that enforces it (admin/clients/[id]/work.ts) and the buttons that leave it out read the same rule.
import type { Ability } from "@/lib/crew/access";
import type { WorkAct } from "@/lib/platform/client";
import type { Work } from "./plan";

/** What puts something in front of the client is for whoever may write to them. */
export const actTakes: Record<WorkAct["kind"], Ability> = { start: "projects", approved: "projects", received: "projects", ask: "clients", missing: "clients", resend: "clients" };

export function saidOf(act: WorkAct, w: Work, them: string): string {
  const phase = (id: string) => w.phases.find((p) => p.id === id)?.name ?? "The phase";
  const need = (id: string) => w.needs.find((n) => n.id === id);
  switch (act.kind) {
    case "start":
      return "Work started";
    case "ask":
      return `Asking ${them} to approve ${phase(act.phaseId)}`;
    case "approved":
      return `${phase(act.phaseId)} approved`;
    case "received":
      return `${need(act.needId)?.label ?? "It"} received`;
    case "missing":
      return need(act.needId)?.state === "sent" ? `Telling ${them} we don't have it` : "Not received";
    case "resend":
      return "Sending it again";
  }
}
