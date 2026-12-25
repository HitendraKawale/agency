"use client";

import type { ReactNode } from "react";
import { useMay } from "@/components/platform/access";
import { LinkTabs } from "@/components/platform/view-tabs";
import "./settings.css";

export function SettingsHead({ tab, children }: { tab: "you" | "crew" | "business" | "automations"; children?: ReactNode }) {
  const admin = useMay("people");
  return (
    <header className="pf-head">
      <h1>Settings</h1>
      <LinkTabs
        label="Settings"
        active={tab}
        tabs={[
          { id: "you", label: "You", href: "/admin/settings" },
          { id: "crew", label: "Crew", href: "/admin/settings/crew" },
          ...(admin ? [{ id: "business" as const, label: "Business", href: "/admin/settings/business" }, { id: "automations" as const, label: "Emails", href: "/admin/settings/automations" }] : []),
        ]}
      />
      <span className="pf-grow" />
      {children}
    </header>
  );
}
