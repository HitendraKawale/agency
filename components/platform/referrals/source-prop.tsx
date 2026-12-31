"use client";

import { Menu } from "@base-ui/react/menu";
import { useState } from "react";
import { sourceAction, tagProjectAction, undoCreditAction } from "@/app/(platform)/admin/referrals/actions";
import { useMay } from "@/components/platform/access";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { Chip } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import type { PipelineRow } from "@/lib/platform/pipeline";
import { notSaved } from "@/lib/server/saved";
import "./referrals.css";

/** Say who brought a project, with an Undo. */
async function tag({ projectId, from, to, said, about }: { projectId: string; from: string | null; to: string | null; said: string; about: string }) {
  const result = await tagProjectAction({ projectId, from, to }).catch(() => notSaved());
  if (!result.ok) return toast(result.message);
  const undo = () => void undoCreditAction(result.auditIds).catch(() => notSaved()).then((r) => toast(r.ok ? "Put back" : r.message));
  toast(said, { about, undo });
}

type Source = Extract<Awaited<ReturnType<typeof sourceAction>>, { ok: true }>;

/**
 * The Source property: how a project came in and who brought it. Whoever sees prices picks the referrer here, since it
 * decides who gets a cut of it. The list is read when it opens.
 */
export function SourceValue({ row }: { row: PipelineRow }) {
  const priced = useMay("money");
  const [source, setSource] = useState<Source | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chip = <Chip label={row.source.label} value={row.source.referrer} />;
  if (!priced || row.rev === undefined) return chip;

  const load = async () => {
    setSource(null);
    setError(null);
    const result = await sourceAction(row.id).catch(() => notSaved("Didn't load. Try again."));
    if (result.ok) setSource(result);
    else setError(result.message);
  };
  const pick = (to: string | null) => {
    if (!source || to === source.current) return;
    const name = source.referrers.find((r) => r.id === to)?.name;
    void tag({ projectId: row.id, from: source.current, to, said: name ? `Linked to ${name}` : "No referrer", about: row.name });
  };
  return (
    <Menu.Root onOpenChange={(open) => open && void load()}>
      <Menu.Trigger className="pf-prop-edit" aria-label={`Source: ${row.source.label}${row.source.referrer ? `, ${row.source.referrer}` : ""}. Set who referred them`}>
        {chip}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={8} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu" aria-label="Referred by">
            {source ? (
              <Menu.RadioGroup value={source.current ?? ""} onValueChange={(v) => pick(v === "" ? null : String(v))}>
                {source.referrers.map((r) => (
                  <Menu.RadioItem key={r.id} value={r.id} className="option" closeOnClick>
                    <span className="grow">{r.name}</span>
                    <Menu.RadioItemIndicator>
                      <Icon name="check" />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                ))}
                <Menu.RadioItem value="" className="option" closeOnClick>
                  <span className="grow">No referrer</span>
                  <Menu.RadioItemIndicator>
                    <Icon name="check" />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              </Menu.RadioGroup>
            ) : (
              <Menu.Item className="menu-item" disabled>
                <span className="grow">{error ?? "Loading"}</span>
              </Menu.Item>
            )}
            <Menu.LinkItem className="menu-item" href="/admin/referrals?new=1">
              <span className="grow">Add referrer</span>
            </Menu.LinkItem>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
