"use client";

// The page you are on adds its own group to the command menu (Cmd K): the Client page adds "Lumen Clinics" with
// Post update, Approve and merge, the overdue invoice and Add to favorites. One page at a time; a page sets its
// group when it mounts and clears it when it leaves. useSyncExternalStore keeps the menu in step.
import { useEffect, useSyncExternalStore } from "react";
import type { Command } from "@/lib/platform/commands";

export type PageCommands = { group: string; commands: Command[]; /** global commands this page stands in for */ hides: string[] };

const listeners = new Set<() => void>();
let current: PageCommands | null = null;

function set(next: PageCommands | null) {
  current = next;
  for (const l of listeners) l();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function usePageCommands(): PageCommands | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

/**
 * Register this page's group while it is mounted, and run its page commands (`run: { kind: "page", id }`) with
 * `handle`, which sees the page's current state.
 */
export function useRegisterPageCommands(page: PageCommands | null, handle: (id: string) => void) {
  useEffect(() => {
    set(page);
    return () => set(null);
  }, [page]);
  useEffect(() => {
    const on = (e: Event) => {
      if (e instanceof CustomEvent && typeof e.detail === "string") handle(e.detail);
    };
    window.addEventListener("pf:page-command", on);
    return () => window.removeEventListener("pf:page-command", on);
  });
}
