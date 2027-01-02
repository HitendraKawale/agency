"use client";

// Everything there is to do, in one place and one list at a time: what needs someone now, the whole plan by phase, and the
// same plan as days. The client's is called Progress: the road to launch, then the plan, and the days.
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useKey } from "@/components/platform/use-key";
import { SwitchTabs } from "@/components/platform/view-tabs";
import { PersonCalendar } from "./calendar";
import { useProject } from "./project-provider";
import { Road } from "./road";
import { Waiting } from "./waiting";

const views = ["now", "list", "days"] as const;
type View = (typeof views)[number];

export function Work() {
  const { side, overview, liveIso } = useProject();
  const client = side === "client";
  const asked = useSearchParams().get("view");
  const shown = client ? (["list", "days"] as const) : views;
  const [view, setView] = useState<View>(shown.find((v) => v === asked) ?? shown[0]);
  useKey("v", () => setView(shown[(shown.findIndex((v) => v === view) + 1) % shown.length]!), [view, client]);
  const label: Record<View, string> = { now: "To do", list: client ? "Plan" : "All work", days: "Calendar" };
  const tabs = <SwitchTabs label="Show" className="flex gap-1.5" active={view} onChange={setView} tabs={shown.map((id) => ({ id, label: label[id] }))} />;
  if (view === "now") return <Waiting tabs={tabs} />;
  return <PersonCalendar view={view} tabs={tabs} over={client && view === "list" && overview.phases.length > 0 && liveIso ? <Road className="mb-6" /> : null} />;
}
