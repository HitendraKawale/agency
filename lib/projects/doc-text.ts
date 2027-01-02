// What a document's words are, for the page that writes them and the server that keeps them (./docs.ts). Pure.
import { unmarked } from "@/lib/platform/words";

export const MAX_DOC_TITLE = 160;
export const MAX_DOC = 200_000;
export const UNTITLED = "Untitled";

/** Long text that was pasted, as a document: a heading at its top is its title, or else its first line when that is short. */
export function docFrom(text: string): { title: string; body: string } {
  const t = text.trim();
  const [first = "", ...rest] = t.split("\n");
  const heading = /^#{1,3}\s+(.+)$/.exec(first)?.[1];
  const title = unmarked(heading ?? first).trim();
  return title && title.length <= (heading ? MAX_DOC_TITLE : 80) ? { title, body: rest.join("\n").trim().slice(0, MAX_DOC) } : { title: "", body: t.slice(0, MAX_DOC) };
}
