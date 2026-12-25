import type { Metadata } from "next";
import { Welcome } from "@/components/platform/join/join";
import { requireCrew } from "@/lib/auth/server";
import { cardOf } from "@/lib/server/card";

export const metadata: Metadata = { title: "Welcome" };

// Where the emailed link lands: signed in, crew, and the pass finished.
export default async function WelcomePage() {
  return <Welcome {...await cardOf(await requireCrew())} />;
}
