// Broadcasts and social posts for their pages: Postgres, or nothing without one, since neither has fixtures.
import { cache } from "react";
import { loadBroadcast, loadBroadcasts } from "@/lib/broadcasts/load";
import { loadPost, loadPosts } from "@/lib/social/load";
import { hasDatabase, run } from "./runtime";

const idOf = (id: string) => (/^\d{1,9}$/.test(id) ? Number(id) : null);

export const broadcastsData = async () => (hasDatabase() ? run(loadBroadcasts()) : null);
export const broadcastData = cache(async (id: string) => {
  const n = idOf(id);
  return n !== null && hasDatabase() ? run(loadBroadcast(n)) : null;
});
export const postsData = async () => (hasDatabase() ? run(loadPosts()) : null);
export const postData = cache(async (id: string) => {
  const n = idOf(id);
  return n !== null && hasDatabase() ? run(loadPost(n)) : null;
});
