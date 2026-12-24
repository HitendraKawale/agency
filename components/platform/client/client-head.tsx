import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/platform/icon";
import { ProjectIcon } from "@/components/platform/primitives";
import { clientTabs, type ClientTab } from "@/lib/platform/client";
import type { PipelineRow } from "@/lib/platform/pipeline";

/** The Client page's title row (A3, A5): back to the Pipeline, the client, the four tabs, then the tab's own actions. */
export function ClientHead({ row, tab, children }: { row: PipelineRow; tab: ClientTab; children: ReactNode }) {
  return (
    <header className="pf-head">
      <Link href="/admin/pipeline" className="pf-crumb">
        Pipeline
      </Link>
      <span className="pf-crumb-sep">
        <Icon name="chevron" />
      </span>
      <h1 className="pf-client-name">
        <ProjectIcon src={row.favicon} size="xs" />
        <span>{row.name}</span>
      </h1>
      <nav className="pf-client-tabs" aria-label="Client">
        {clientTabs.map((t) => (
          <Link
            key={t.id}
            href={t.id === "overview" ? `/admin/clients/${row.id}` : `/admin/clients/${row.id}?tab=${t.id}`}
            className="vt"
            data-pf="ViewTab"
            data-active={t.id === tab ? "true" : "false"}
            aria-current={t.id === tab ? "page" : undefined}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <span className="pf-grow" />
      {children}
    </header>
  );
}
