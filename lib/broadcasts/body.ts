// What a broadcast says. The body is plain text: a blank line starts a paragraph, an address becomes a link, and
// [words](https://…) puts one behind words. `{first name}` is whoever is reading. The email and the page's checks read it
// the same way, so nothing in it can be HTML.
import { firstName } from "@/lib/platform/format";

export const MAX_SUBJECT = 150;
export const MAX_BODY = 10_000;
/** what stands for the reader's first name */
export const NAME = "{first name}";

export type Run = { text: string; href?: string };
/** A paragraph is its lines, and a line its runs. */
export type Paragraph = Run[][];

/** An address behind words may have pairs of brackets in it. */
const LINK = /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)(?:[^\s()]|\([^\s()]*\))+)\)|(https?:\/\/[^\s<>"]+)/g;

/** The full stop after a bare address is the sentence's. */
const trimmed = (address: string) => address.replace(/[.,;:!?)]+$/, "");

function runs(line: string, name: string): Run[] {
  const named = (s: string) => s.replaceAll(NAME, name);
  const out: Run[] = [];
  let from = 0;
  for (const m of line.matchAll(LINK)) {
    const [whole, words, target, bare] = m;
    const href = target ?? trimmed(bare ?? "");
    if (m.index > from) out.push({ text: named(line.slice(from, m.index)) });
    out.push({ text: words === undefined ? href : named(words), href });
    from = m.index + (words === undefined ? href.length : whole.length);
  }
  if (from < line.length) out.push({ text: named(line.slice(from)) });
  return out;
}

export const paragraphs = (body: string, reader: string): Paragraph[] =>
  body
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n[ \t]*\n+/)
    .filter((p) => p.trim())
    .map((p) => p.split("\n").map((line) => runs(line, firstName(reader))));

export const subjectFor = (subject: string, reader: string) => subject.replaceAll(NAME, firstName(reader));

/** Its first words, for the list and the line a mail app shows beside the subject. */
export const opening = (body: string, reader: string): string =>
  paragraphs(body, reader)
    .map((p) => p.map((line) => line.map((r) => r.text).join("")).join(" "))
    .filter((p) => !/^(hi|hello|hey|dear)\b.{0,40}$/i.test(p))
    .join(" ")
    .slice(0, 140);

/** Whether an address could lead somewhere: `https://https://site` is a page on a site called "https". */
function leads(href: string): boolean {
  if (!URL.canParse(href)) return false;
  const { protocol, hostname, pathname } = new URL(href);
  return protocol === "mailto:" ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(pathname) : /[^.]\.[^.]/.test(hostname);
}

/** Whether one of its links is broken: its address leads nowhere, or it was typed so that it would go out as brackets. */
const broken = (body: string) => body.replace(LINK, (_, __, target?: string, bare?: string) => (leads(target ?? trimmed(bare ?? "")) ? " " : "](")).includes("](");

/** What stops a send while Settings, Business has no address. */
export const NO_ADDRESS = "Add our address in Settings, Business first. Every broadcast shows it.";

/** Why it can't be sent yet, or null. */
export function missing(b: { subject: string; body: string }): string | null {
  if (!b.subject.trim()) return "It needs a subject.";
  if (!b.body.trim()) return "It has nothing in it yet.";
  if (broken(b.body)) return "One of its links goes nowhere.";
  return null;
}
