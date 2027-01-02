import type { Metadata } from "next";
import { DocPage } from "@/components/platform/projects/doc-page";
import { requireCrew } from "@/lib/auth/server";
import { may, withoutTypedAmounts } from "@/lib/crew/access";
import { istDate } from "@/lib/platform/format";
import { loadDoc } from "@/lib/projects/docs";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Document" };

type Props = { params: Promise<{ id: string; doc: string }> };

// One of a project's documents. The samples' are in the browser, so their page finds its own.
export default async function ProjectDoc({ params }: Props) {
  const [me, { id, doc }] = await Promise.all([requireCrew(), params]);
  if (!/^\d{1,15}$/.test(doc)) notFound();
  if (!hasDatabase()) return <DocPage key={doc} id={Number(doc)} served={null} />;
  const found = await run(loadDoc(id, Number(doc)));
  if (!found) notFound();
  const words = may(me, "money") ? (text: string) => text : withoutTypedAmounts;
  const [title, body] = [words(found.title), words(found.body)];
  // saved with the amounts taken out, they would be gone for everyone
  const whole = title === found.title && body === found.body;
  return <DocPage key={doc} id={found.id} served={{ title, body, rev: found.rev, who: found.updatedBy, iso: istDate(found.updatedAt), whole }} />;
}
