"use client";

import { useState } from "react";
import { ChecklistItem } from "@/components/platform/project";
import type { ClientOverview } from "@/lib/platform/client";
import { servicesLeftOut, type ProjectScopeItem } from "@/lib/platform/scope";

/**
 * The scope: the services this project gets, then the non-negotiables every project gets. Each item opens to
 * its points. The crew sees the services left out named under the list, so nobody assumes they are coming;
 * the client's Proposal page (C4) calls the non-negotiables "Always included".
 */
export function ScopeView({ overview, spaced, tone, initiallyOpen = overview.scopeOpen }: { overview: ClientOverview; spaced: boolean; tone: "crew" | "client"; initiallyOpen?: string[] }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(initiallyOpen));
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const leftOut = servicesLeftOut(overview.scope).map((name, i) => (i === 0 || /^[A-Z]{2}/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1)));
  const list = (items: ProjectScopeItem[]) => (
    <ul className="pf-scope">
      {items.map((item) => (
        <ChecklistItem key={item.id} item={item} tone={tone} open={open.has(item.id)} onToggle={() => toggle(item.id)} />
      ))}
    </ul>
  );
  return (
    <>
      <section className={spaced ? "pf-client-section" : undefined} aria-label="Services">
        <h3 className={tone === "client" ? "pf-c-h" : "pf-h"}>
          Services <span>{overview.scope.services.length}</span>
        </h3>
        {overview.scope.services.length > 0 ? list(overview.scope.services) : <p className="pf-none">No services picked yet.</p>}
        {tone === "crew" && overview.scope.services.length > 0 && leftOut.length > 0 && <p className="pf-scope-out">Not in this project: {leftOut.join(", ")}</p>}
      </section>
      <section className="pf-client-section" aria-label="Non-negotiables">
        <h3 className={tone === "client" ? "pf-c-h" : "pf-h"}>
          {tone === "client" ? "Always included" : "Non-negotiables"} <span>{overview.scope.nonNegotiables.length}</span>
        </h3>
        {list(overview.scope.nonNegotiables)}
      </section>
    </>
  );
}
