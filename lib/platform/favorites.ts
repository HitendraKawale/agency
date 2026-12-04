"use client";

// Favorites: a project pinned with F, shown in the sidebar with its favicon. They belong to a person, so they
// are kept in this browser until sign-in exists. useSyncExternalStore keeps the sidebar and the list in step.
import { useSyncExternalStore } from "react";

export type Favorite = { id: string; name: string; favicon: string | null };

const KEY = "blank.platform.favorites";
const listeners = new Set<() => void>();
let cache: { raw: string | null; list: Favorite[] } = { raw: null, list: [] };

function read(): Favorite[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cache.list;
  }
  if (raw === cache.raw) return cache.list;
  let list: Favorite[] = [];
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      list = parsed.filter((f): f is Favorite => typeof f?.id === "string" && typeof f?.name === "string");
    }
  } catch {
    list = [];
  }
  cache = { raw, list };
  return list;
}

function write(list: Favorite[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage is blocked: keep it for this tab only
    cache = { raw: JSON.stringify(list), list };
  }
  for (const l of listeners) l();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};
const empty: Favorite[] = [];

export const useFavorites = () => useSyncExternalStore(subscribe, read, () => empty);

export function toggleFavorite(fav: Favorite) {
  const list = read();
  write(list.some((f) => f.id === fav.id) ? list.filter((f) => f.id !== fav.id) : [...list, fav]);
}
