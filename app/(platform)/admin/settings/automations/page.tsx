import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Effect } from "effect";
import { AutomationSettings } from "@/components/platform/settings/automation-settings";
import { SettingsHead } from "@/components/platform/settings/head";
import { requireCrew } from "@/lib/auth/server";
import { readAutomations } from "@/lib/automations";
import { isAdmin } from "@/lib/crew/access";
import { Db } from "@/lib/db/db";
import { istDate } from "@/lib/platform/format";
import { hasDatabase, run } from "@/lib/server/runtime";

export const metadata: Metadata = { title: "Emails" };

const stored = () =>
  run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) => readAutomations(db));
    }),
  );

// What writes to clients by itself. For admins, because each switch is for every client at once.
export default async function AutomationsPage() {
  const me = await requireCrew();
  if (!isAdmin(me)) notFound();
  const automations = hasDatabase() ? await stored() : null;
  return (
    <section className="pf-page">
      <SettingsHead tab="automations" />
      <div className="pf-set pf-set-auto">{automations ? <AutomationSettings automations={automations} me={me.name} todayIso={istDate(new Date())} /> : <p className="pf-none">These are kept in the database, and there is none here.</p>}</div>
    </section>
  );
}
