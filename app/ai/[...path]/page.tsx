import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Machine } from "@/components/machine/machine";
import { allDocs, findDoc } from "@/lib/machine/blog";
import { urls } from "@/lib/machine/doc";

export const dynamicParams = false;
export const generateStaticParams = async () => (await allDocs()).map((d) => ({ path: d.path.split("/") }));

export async function generateMetadata({ params }: PageProps<"/ai/[...path]">): Promise<Metadata> {
  const doc = await findDoc((await params).path.join("/"));
  if (!doc) return {};
  const { ai, md } = urls(doc.path);
  return {
    title: { absolute: doc.head.title },
    description: doc.head.description,
    alternates: { canonical: ai, types: { "text/markdown": md } },
    other: { "color-scheme": "dark" },
  };
}

export default async function MachinePage({ params }: PageProps<"/ai/[...path]">) {
  const doc = await findDoc((await params).path.join("/"));
  if (!doc) notFound();
  return <Machine doc={doc} />;
}
