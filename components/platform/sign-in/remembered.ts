// How this device signed in last, so /sign-in can offer that first. Only the way, and the address if it was used here and
// worked; never anything that signs anyone in.
import { useMemo, useSyncExternalStore } from "react";

export type Way = "email" | "passkey" | "github";
export type Remembered = { way: Way; email?: string };

const KEY = "blank:sign-in";
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // storage is off: everyone is new
  }
};

function parse(raw: string | null): Remembered | null {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Remembered> | null;
    if (v?.way === "email") return typeof v.email === "string" && v.email ? { way: "email", email: v.email } : null;
    return v?.way === "passkey" || v?.way === "github" ? { way: v.way } : null;
  } catch {
    return null;
  }
}

export function remember(v: Remembered) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
  changed();
}
export function forget() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
  changed();
}

/** Null on the server and while hydrating; `beforePaint` has dressed the page by then. */
export function useRemembered(): Remembered | null {
  const raw = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => null,
  );
  return useMemo(() => parse(raw), [raw]);
}

const never = () => () => {};
/** True in the server's HTML and while React takes it over: the only time `beforePaint` belongs on the page. */
export const useHydrating = () =>
  useSyncExternalStore(
    never,
    () => false,
    () => true,
  );

/**
 * Runs in the HTML right after the ways to sign in, before they are first painted: picks the one remembered, so a returning person
 * never sees the pick jump. GitHub counts only where it is offered.
 */
export const beforePaint = `try{const s=JSON.parse(localStorage.getItem("${KEY}")),r=document.getElementById("si-room");if(s.way==="passkey"||s.way==="github"&&r.dataset.github!==undefined||s.way==="email"&&s.email){r.dataset.way=s.way;r.dataset.known=""}}catch{}`;
