"use client";

// The People property on the Client page: who the client's contact added to the project (lib/projects/people.ts), each of
// whom can do everything the contact can. The crew can take someone off; adding is the client's own, from /c.
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { removePersonAsCrew } from "@/app/(platform)/admin/clients/people";
import { useMay } from "@/components/platform/access";
import { PropRow } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import type { PipelineRow } from "@/lib/platform/pipeline";

export function PeopleProp({ row, live }: { row: PipelineRow; live: boolean }) {
  const router = useRouter();
  const editable = useMay("clients") && live;
  const [busy, start] = useTransition();
  if (!row.people?.length) return null;
  const remove = (email: string, name: string) =>
    start(async () => {
      const done = await removePersonAsCrew({ projectId: row.id, email }).catch(() => ({ ok: false as const, message: "Didn't save. Try again." }));
      toast(done.ok ? `${name} is off the project` : done.message);
      if (done.ok) router.refresh();
    });
  return (
    <PropRow label="People">
      <span className="pf-people-prop">
        {row.people.map((p) => (
          <span key={p.email} className="pf-people-prop-one">
            {p.name}
            <span className="dim">{p.email}</span>
            {editable && (
              <button type="button" className="pf-prop-edit" disabled={busy} aria-label={`Take ${p.name} off the project`} onClick={() => remove(p.email, p.name)}>
                Remove
              </button>
            )}
          </span>
        ))}
      </span>
    </PropRow>
  );
}
