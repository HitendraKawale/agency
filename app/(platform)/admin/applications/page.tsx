import type { Metadata } from "next";
import { ApplicationsView } from "@/components/platform/applications/applications-view";
import { parseView } from "@/lib/applications/application";
import { requireCrew } from "@/lib/auth/server";
import { applicationsData } from "@/lib/server/applications";

export const metadata: Metadata = { title: "Applications" };

type Props = { searchParams: Promise<{ view?: string | string[] }> };

// Applications (A13), for anyone in the crew. The view is in the URL.
export default async function Applications({ searchParams }: Props) {
  const [me, { view }] = await Promise.all([requireCrew(), searchParams]);
  return <ApplicationsView data={await applicationsData()} view={parseView(view)} me={me.id} />;
}
