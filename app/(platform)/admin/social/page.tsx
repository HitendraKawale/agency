import type { Metadata } from "next";
import { SocialBoard } from "@/components/platform/social/board";
import { requireCrew } from "@/lib/auth/server";
import { istDate } from "@/lib/platform/format";
import { postsData } from "@/lib/server/outreach";

export const metadata: Metadata = { title: "Social" };

// Social (A11): the board. `?new` starts a post, for Cmd K.
export default async function Social({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const [, asked] = await Promise.all([requireCrew(), searchParams]);
  return <SocialBoard posts={await postsData()} starting={asked.new !== undefined} todayIso={istDate(new Date())} />;
}
