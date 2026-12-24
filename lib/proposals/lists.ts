// Changing the lists inside a draft: lines, phases, needs and payments. Pure, so the builder can hand them to the
// draft store as `(content) => content`, and an undo can put a thing back into whatever the draft has become since.
import type { Content, Line } from "./content";

type WithId = { readonly id: string };

export const newId = () => crypto.randomUUID().slice(0, 8);

export const patchIn = <T extends WithId>(list: readonly T[], id: string, patch: Partial<T>): T[] => list.map((x) => (x.id === id ? { ...x, ...patch } : x));

export const without = <T extends WithId>(list: readonly T[], id: string): T[] => list.filter((x) => x.id !== id);

/** `item` back at `index`, or at the end when the list has got shorter since. */
export const putBack = <T extends WithId>(list: readonly T[], item: T, index: number): T[] => (list.some((x) => x.id === item.id) ? [...list] : [...list.slice(0, index), item, ...list.slice(index)]);

/** One place up (-1) or down (1); the same list when it is already at that end. */
export function moveIn<T extends WithId>(list: readonly T[], id: string, by: 1 | -1): readonly T[] {
  const from = list.findIndex((x) => x.id === id);
  const [item, other] = [list[from], list[from + by]];
  if (!item || !other) return list;
  const next = [...list];
  next[from] = other;
  next[from + by] = item;
  return next;
}

export const patchLine = (c: Content, id: string, patch: Partial<Line>): Content => ({ ...c, phases: c.phases.map((p) => (p.lines.some((l) => l.id === id) ? { ...p, lines: patchIn(p.lines, id, patch) } : p)) });

/** A line one place up or down, over the edge of its phase into the next one along. */
export function moveLine(c: Content, id: string, by: 1 | -1): Content {
  const at = c.phases.findIndex((p) => p.lines.some((l) => l.id === id));
  const phase = c.phases[at];
  const line = phase?.lines.find((l) => l.id === id);
  if (!phase || !line) return c;
  const lines = moveIn(phase.lines, id, by);
  if (lines !== phase.lines) return { ...c, phases: patchIn(c.phases, phase.id, { lines }) };
  const next = c.phases[at + by];
  if (!next) return c;
  const joined = by === 1 ? [line, ...next.lines] : [...next.lines, line];
  return { ...c, phases: c.phases.map((p) => (p === phase ? { ...p, lines: without(p.lines, id) } : p === next ? { ...p, lines: joined } : p)) };
}
