"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useMay } from "@/components/platform/access";
import { Icon } from "@/components/platform/icon";
import { IconPicker } from "@/components/platform/icon-picker";
import { companyDomain } from "@/content/contact";
import { LinkTabs } from "@/components/platform/view-tabs";
import { clientTabs, type ClientTab } from "@/lib/platform/client";
import type { PipelineRow } from "@/lib/platform/pipeline";

/** The Client page's title row (A3, A5): back to the Pipeline, the client, the four tabs, then the tab's own actions. */
export function ClientHead({ row, tab, children }: { row: PipelineRow; tab: ClientTab; children: ReactNode }) {
  const priced = useMay("money");
  return (
    <header className="pf-head">
      <Link href="/admin/pipeline" className="pf-crumb">
        Pipeline
      </Link>
      <span className="pf-crumb-sep">
        <Icon name="chevron" />
      </span>
      <h1 className="pf-client-name">
        <IconPicker projectId={row.id} name={row.name} src={row.favicon} source={row.iconSource ?? null} domain={row.contact.email ? companyDomain(row.contact.email) : null} live={row.iconSource !== undefined} />
        <span>{row.name}</span>
      </h1>
      <LinkTabs
        label="Client"
        className="pf-client-tabs"
        active={tab}
        tabs={clientTabs.filter((t) => priced || (t.id !== "proposal" && t.id !== "money")).map((t) => ({ id: t.id, label: t.label, href: t.id === "overview" ? `/admin/clients/${row.id}` : `/admin/clients/${row.id}?tab=${t.id}` }))}
      />
      <span className="pf-grow" />
      {children}
    </header>
  );
}
