import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostView } from "@/components/platform/social/post";
import { requireCrew } from "@/lib/auth/server";
import { istDate } from "@/lib/platform/format";
import { postData } from "@/lib/server/outreach";

export const metadata: Metadata = { title: "Post" };

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const [, { id }] = await Promise.all([requireCrew(), params]);
  const found = await postData(id);
  if (!found) notFound();
  return <PostView key={found.post.id} {...found} todayIso={istDate(new Date())} />;
}
