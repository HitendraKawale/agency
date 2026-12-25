// The Pipeline as a board: what dropping a card on a column does. A project's step is computed from what happened
// (DIRECTION.md, A2), so a drop never sets it. It either does the thing that moves the project there (start the
// work, pause, close, reopen, give it to someone) or the column doesn't take the card and says why.
import type { ProjectChange } from "@/lib/projects/change";
import { buildGroups, isOpen, nobody, orderRows, stepLabel, type Display, type Grouping, type Group, type OpenStep, type PipelineData, type PipelineRow, type Step, type ViewId } from "./pipeline";

export type Drop =
  | { kind: "edit"; change: ProjectChange }
  /** begin the work on a signed project */
  | { kind: "start" }
  /** open its proposal: sending it is what moves the card */
  | { kind: "proposal" };

/** Every column shows on a board, with or without cards, since an empty one is still somewhere to drop. */
export function boardGroups(data: PipelineData, view: ViewId, display: Display): Group[] {
  const groups = buildGroups(data, view, { ...display, showEmptyGroups: true, subGrouping: "none" });
  if (display.grouping !== "owner" || groups.some((g) => g.key === "")) return groups;
  return [...groups, { key: "", label: nobody, lead: null, rows: [], totalPaise: null }];
}

const reachedBy = (row: PipelineRow): OpenStep => (isOpen(row.step) ? row.step : (row.reached ?? "request"));

/** What dropping `row` on the column `key` does, or null when that column doesn't take it. */
export function dropOn(row: PipelineRow, grouping: Grouping, key: string): Drop | null {
  if (grouping === "owner") return (row.ownerId ?? "") === key ? null : { kind: "edit", change: { kind: "owner", ownerId: key || null } };
  if (grouping !== "step" || row.step === key) return null;
  const to = key as Step;
  if (to === "closed") return { kind: "edit", change: { kind: "close" } };
  if (to === "paused") return isOpen(row.step) ? { kind: "edit", change: { kind: "pause" } } : null;
  if (!isOpen(row.step)) return to === reachedBy(row) ? { kind: "edit", change: { kind: "reopen" } } : null;
  if (to === "active" && row.step === "accepted") return { kind: "start" };
  if (to === "proposal" && (row.step === "request" || row.step === "revision")) return { kind: "proposal" };
  return null;
}

/** Said when a card is let go over a column that doesn't take it. */
export function whyNot(row: PipelineRow, grouping: Grouping, key: string): string | null {
  if (grouping !== "step" || row.step === key) return null;
  if (!isOpen(row.step)) return key === "paused" ? "Reopen it before you pause it" : `Reopening takes it back to ${stepLabel[reachedBy(row)]}`;
  switch (key as Step) {
    case "request":
      return "It's past the request";
    case "proposal":
      return "The proposal is already signed";
    case "revision":
      return "It moves here when the client asks for changes";
    case "accepted":
      return row.step === "active" ? "The work has already started" : "It moves here when the client signs";
    case "active":
      return "Work starts once the proposal is signed";
    default:
      return null;
  }
}

/** Where `row` will sit among `rows`, which keep the order chosen in Display options. */
export function placeIn(rows: readonly PipelineRow[], row: PipelineRow, ordering: Display["ordering"]): number {
  return orderRows([...rows.filter((r) => r.id !== row.id), row], ordering).findIndex((r) => r.id === row.id);
}
