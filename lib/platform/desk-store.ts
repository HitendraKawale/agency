"use client";

// Where the acts are kept until they are stored. For the fixtures it is this browser, so the crew's page in one window and
// the client's in another move together, and `?fresh` on either starts over. For a stored project they stay in memory.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Deed } from "@/lib/platform/desk";

const none: readonly Deed[] = [];
const kept = new Map<string, readonly Deed[]>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const keyOf = (id: string) => `blank-desk:${id}`;

/** What is kept, read again from the browser when `anew`: the other window may have written since. */
function read(id: string, shared: boolean, anew = false): readonly Deed[] {
  const have = anew && shared ? undefined : kept.get(id);
  if (have) return have;
  let found = none;
  if (shared)
    try {
      const was: unknown = JSON.parse(localStorage.getItem(keyOf(id)) ?? "[]");
      if (Array.isArray(was)) found = was as Deed[];
    } catch {
      // nothing kept, or not ours to read
    }
  kept.set(id, found);
  return found;
}

const save = (id: string, deeds: readonly Deed[]) => {
  try {
    localStorage.setItem(keyOf(id), JSON.stringify(deeds));
    return true;
  } catch {
    return false;
  }
};
/** The same act with its files named and not kept. */
const lighter = (d: Deed): Deed => (d.kind === "keep" && d.piece ? { ...d, piece: { ...d.piece, src: undefined } } : "pieces" in d ? { ...d, pieces: d.pieces.map((p) => ({ ...p, src: undefined })) } : d);

/** False when the browser has no room for the files: then the act is kept without them. */
function write(id: string, shared: boolean, deeds: readonly Deed[]): boolean {
  let all = deeds;
  let whole = true;
  if (shared && !save(id, all)) {
    whole = false;
    all = deeds.map((d, i) => (i === deeds.length - 1 ? lighter(d) : d));
    // still no room: what was said and signed matters more than any picture
    if (!save(id, all)) save(id, (all = deeds.map(lighter)));
  }
  kept.set(id, all);
  tell();
  return whole;
}

/** The newest save of a sample's document, in place of the one before it: the browser has room for one of each. */
export const keepDocDeed = (id: string, deed: Extract<Deed, { kind: "doc" }>) => write(id, true, [...read(id, true, true).filter((d) => !(d.kind === "doc" && d.doc === deed.doc)), deed]);

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
// for as long as the page is open, not only while a project is: the other window writes while this one is elsewhere
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key === null) kept.clear();
    else if (e.key.startsWith("blank-desk:")) kept.delete(e.key.slice("blank-desk:".length));
    else return;
    tell();
  });

export function useDeeds(id: string, shared: boolean) {
  const deeds = useSyncExternalStore(subscribe, () => read(id, shared), () => none);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!shared || !url.searchParams.has("fresh")) return;
    write(id, shared, none);
    // once: going back here later must not start over again
    url.searchParams.delete("fresh");
    window.history.replaceState(window.history.state, "", url);
  }, [id, shared]);
  const add = useCallback((deed: Deed) => write(id, shared, [...read(id, shared, true), deed]), [id, shared]);
  const take = useCallback((deed: string) => write(id, shared, read(id, shared, true).filter((d) => d.id !== deed)), [id, shared]);
  return { deeds, add, take };
}
