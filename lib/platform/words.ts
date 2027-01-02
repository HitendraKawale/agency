// The little formatting a message can carry, read from the text as it was typed. Pure; drawn by components/platform/projects/words.tsx.
export type Inline = { kind: "text" | "bold"; text: string } | { kind: "link"; text: string; href: string };
export type Block = { kind: "text"; inline: Inline[] } | { kind: "bullets"; items: Inline[][] } | { kind: "numbers"; from: number; items: Inline[][] };

const marks = /\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"]+)/g;
/** The full stop after an address isn't part of it. */
const tail = /[.,;:!?)\]]+$/;

export function inlineOf(text: string): Inline[] {
  const out: Inline[] = [];
  let from = 0;
  const plain = (t: string) => void (t && out.push({ kind: "text", text: t }));
  for (const m of text.matchAll(marks)) {
    plain(text.slice(from, m.index));
    from = m.index + m[0].length;
    if (m[1]) out.push({ kind: "bold", text: m[1] });
    else if (m[2] && m[3]) out.push({ kind: "link", text: m[2], href: m[3] });
    else if (m[4]) {
      const end = tail.exec(m[4])?.[0] ?? "";
      const href = m[4].slice(0, m[4].length - end.length);
      out.push({ kind: "link", text: href, href });
      from -= end.length;
    }
  }
  plain(text.slice(from));
  return out;
}

export function blocksOf(text: string): Block[] {
  const out: Block[] = [];
  let lines: string[] = [];
  const flush = () => {
    const t = lines.join("\n").replace(/^\n+|\n+$/g, "");
    if (t) out.push({ kind: "text", inline: inlineOf(t) });
    lines = [];
  };
  for (const line of text.split("\n")) {
    const bullet = /^\s*[-*•]\s+(\S.*)$/.exec(line)?.[1];
    const [, n, numbered] = /^\s*(\d{1,3})[.)]\s+(\S.*)$/.exec(line) ?? [];
    if (!bullet && !numbered) {
      lines.push(line);
      continue;
    }
    flush();
    const last = out.at(-1);
    const item = inlineOf(bullet ?? numbered ?? "");
    if (last && last.kind === (bullet ? "bullets" : "numbers") && "items" in last) last.items.push(item);
    else out.push(bullet ? { kind: "bullets", items: [item] } : { kind: "numbers", from: Number(n), items: [item] });
  }
  flush();
  return out;
}

/** One line of it without its marks, for a title or a list. */
export const unmarked = (line: string) => inlineOf(line.replace(/^\s*(?:[-*•]|\d{1,3}[.)])\s+(?=\S)/, "")).map((p) => p.text).join("");
