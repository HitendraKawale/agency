"use client";

import { ButtonLink } from "@/components/platform/button";
import { Body } from "./panel";
import { useProject } from "./project-provider";

/** A section a stored project doesn't have here yet: where its real one is, and nothing invented in its place. */
export function Stored({ what, tab }: { what: string; tab?: "work" | "money" }) {
  const { row } = useProject();
  return (
    <Body>
      <div className="flex items-center justify-between gap-4 rounded-2xl bg-overlay p-6 text-[13px]">
        <span className="text-ink-2">{what}</span>
        {tab && <ButtonLink href={`/admin/clients/${row.id}?tab=${tab}`}>Open the Client page</ButtonLink>}
      </div>
    </Body>
  );
}
