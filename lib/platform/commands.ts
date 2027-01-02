// The command menu (Cmd K, the Doop frame "A4 Command menu"). Every command has a group, a label, a dim second
// fact, a lead and the keys that do the same thing. Global commands (go to a page, open a client, open an
// invoice) are built on the server (lib/platform/fixtures/commands.ts); the page you are on adds its own group on
// top, and runs those itself. Search is plain: every word you type must appear in the label, the second fact or the
// command's keywords, and labels that start with what you typed come first.
import type { IconName } from "@/components/platform/icon";
import type { GlyphState } from "@/components/platform/status-glyph";

export type CommandLead = { kind: "icon"; name: IconName } | { kind: "glyph"; state: GlyphState } | { kind: "favicon"; src: string | null };

/**
 * What a command does: go somewhere, open a file in a new tab, sign out, or ask the page to do something. A page command
 * is sent as a `pf:page-command` event with its id, and the page that registered it runs it with its current state.
 */
export type CommandRun = { kind: "go"; href: string } | { kind: "open"; href: string } | { kind: "page"; id: string } | { kind: "sign-out" };

export type Command = {
  id: string;
  group: string;
  label: string;
  sub?: string;
  lead: CommandLead;
  /** the keys that do the same thing outside the menu: ["U"], ["G", "I"] */
  keys?: string[];
  /** more words it answers to: a client's contact, an invoice's client */
  keywords?: string;
  run: CommandRun;
};

/** A command as the server sends it: anything but a page command. */
export type StaticCommand = Command & { run: Exclude<CommandRun, { kind: "page" }> };

/** How many of each global group show before anything is typed. */
export const emptyLimits: Record<string, number> = { "Go to": 2, Projects: 3, Invoices: 0, Work: 0, Account: 0 };

const words = (s: string) => s.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * The commands that answer `query`, grouped in the order the groups first appear. With nothing typed, the
 * page's own group shows whole and the global groups show their first few (`emptyLimits`).
 */
export function searchCommands(commands: readonly Command[], query: string): { group: string; items: Command[] }[] {
  const q = words(query);
  const groups = new Map<string, Command[]>();
  const add = (c: Command) => groups.set(c.group, [...(groups.get(c.group) ?? []), c]);

  if (q.length === 0) {
    for (const c of commands) {
      const limit = emptyLimits[c.group];
      if (limit === undefined || (groups.get(c.group)?.length ?? 0) < limit) add(c);
    }
    return [...groups].map(([group, items]) => ({ group, items }));
  }

  const first = q[0] ?? "";
  const scored = commands
    .map((c, order) => {
      const hay = `${c.label} ${c.sub ?? ""} ${c.keywords ?? ""}`.toLowerCase();
      if (!q.every((w) => hay.includes(w))) return null;
      const label = c.label.toLowerCase();
      const score = label.startsWith(first) ? 0 : label.split(/[\s/-]+/).some((w) => w.startsWith(first)) ? 1 : 2;
      return { c, score, order };
    })
    .filter((x) => x !== null);
  // the best match decides where its group goes; within a group, the original order holds among equals
  scored.sort((a, b) => a.score - b.score || a.order - b.order);
  for (const { c } of scored) add(c);
  return [...groups].map(([group, items]) => ({ group, items }));
}
