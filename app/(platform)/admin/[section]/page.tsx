import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { navBySlug } from "@/components/platform/admin/nav";
import { requireCrew } from "@/lib/auth/server";

type Props = { params: Promise<{ section: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  return { title: navBySlug.get(section)?.label };
}

// The pages after Pipeline are designed in Doop one at a time. Until each is built, its route says so.
export default async function Section({ params }: Props) {
  const [, { section }] = await Promise.all([requireCrew(), params]);
  const entry = navBySlug.get(section);
  if (!entry) notFound();
  return (
    <section className="pf-page">
      <header className="pf-head">
        <h1>{entry.label}</h1>
      </header>
      <p className="pf-empty">This page is not built yet.</p>
    </section>
  );
}
