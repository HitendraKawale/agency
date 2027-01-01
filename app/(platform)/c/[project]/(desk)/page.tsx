import type { Metadata } from "next";
import { ClientHome } from "@/components/platform/portal/desk/home";
import { istHour } from "@/lib/platform/format";
import { deskOpen, openDesk } from "@/lib/server/desk";
import { peekProject } from "@/lib/server/portal";

type Props = { params: Promise<{ project: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = deskOpen() ? null : await peekProject((await params).project);
  return { title: found?.work?.title || found?.name || "Your project" };
}

/** The client's first page of their project: what needs them, and a look into every section. */
export default async function Project({ params }: Props) {
  await openDesk((await params).project);
  return <ClientHome hour={istHour(new Date())} />;
}
