"use client";

// The crew's side of a project: the row at the top of every section, with its status, the other projects and the way to the
// client's side. What it shows is in project-provider.tsx.
import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { sectionAt } from "@/components/platform/admin/project-nav";
import { ButtonLink } from "@/components/platform/button";
import { IconPicker } from "@/components/platform/icon-picker";
import { companyDomain } from "@/content/contact";
import { pfPortal } from "@/components/platform/fonts";
import { ProjectIcon } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import type { Drop } from "@/lib/platform/board";
import { useRefresh } from "@/components/platform/use-refresh";
import { firstName, shortDate } from "@/lib/platform/format";
import { rowGlyph, stepLabel, urgencyLabel, type PipelineRow } from "@/lib/platform/pipeline";
import { sectionHref } from "@/lib/platform/project";
import { applyToRow } from "@/lib/projects/change";
import { useEdits } from "@/components/platform/pipeline/use-edits";
import { ProjectProvider, useProject, type Given } from "./project-provider";
import { ProjectCommands } from "./commands";
import { RowEdit } from "./properties";
import { StatusMenu } from "./status-menu";

type Listed = Pick<PipelineRow, "id" | "name" | "favicon" | "step" | "health" | "handedIso">;

/** Says a pick's effect: done on the spot for the fixtures, saved for a stored project, and put back if it is refused. */
export function usePick(todayIso: string, live: boolean, served: readonly PipelineRow[], set: (row: PipelineRow) => void) {
  const router = useRouter();
  const { send } = useEdits(served);
  return (row: PipelineRow, drop: Drop) => {
    if (drop.kind === "proposal") return router.push(`/admin/clients/${row.id}?tab=proposal`);
    if (drop.kind === "start" && live) return router.push(`/admin/clients/${row.id}`);
    const next = drop.kind === "start" ? { ...row, step: "active" as const } : applyToRow(row, drop.change, todayIso);
    set(next);
    const back = () => set(row);
    const kind = drop.kind === "edit" ? drop.change.kind : null;
    const said = kind === "delete" ? "Deleted" : kind === "restore" ? "Restored, still closed" : kind === "owner" ? "Lead changed" : kind === "urgency" ? `${urgencyLabel[next.urgency ?? "normal"]} now` : kind === "ball" ? (next.ball === "us" ? "With us now" : "With the client now") : stepLabel[next.step];
    if (live && drop.kind === "edit") {
      void send({ row, change: drop.change }).then((r) => {
        if (!r.ok) {
          back();
          toast(r.message);
          return;
        }
        const opposite = kind === "delete" ? ({ kind: "restore" } as const) : kind === "owner" ? ({ kind: "owner", ownerId: row.ownerId } as const) : kind === "ball" ? ({ kind: "ball", ball: row.ball } as const) : kind === "urgency" ? ({ kind: "urgency", urgency: row.urgency ?? "normal" } as const) : null;
        toast(said, { about: row.name, undo: opposite ? () => void (set(row), send({ row, change: opposite }).then((b) => !b.ok && toast(b.message))) : undefined });
      });
      return;
    }
    toast(said, { about: row.name, undo: back });
  };
}

export function ProjectShell({ projects, children, ...given }: Omit<Given, "side"> & { projects: Listed[]; children: ReactNode }) {
  // what was just picked shows at once, and gives way when the stored row has moved on, by us or by someone else
  const [picked, setPicked] = useState<PipelineRow | null>(null);
  const row = picked && picked.rev === given.row.rev ? picked : given.row;
  // a payment someone else records arrives while you look
  useRefresh(given.stored !== null);
  return (
    <ProjectProvider {...given} side="crew" row={row}>
      <Shell projects={projects} served={given.row} onRow={setPicked}>
        {children}
      </Shell>
    </ProjectProvider>
  );
}

function Shell({ projects, served, onRow, children }: { projects: Listed[]; served: PipelineRow; onRow: (row: PipelineRow) => void; children: ReactNode }) {
  const { row, liveIso, todayIso, live, work, postUpdate } = useProject();
  const [picking, setPicking] = useState(false);
  const pickOn = usePick(todayIso, live, [served], onRow);
  const section = sectionAt(usePathname());
  return (
      <section className="pf-page" data-noir aria-label={row.name}>
        <header className="pf-head">
          <IconPicker key={row.favicon} projectId={row.id} name={row.name} src={row.favicon} source={row.iconSource ?? null} domain={row.contact.email ? companyDomain(row.contact.email) : null} live={live} size="sm" onLocal={live ? undefined : (favicon) => onRow({ ...row, favicon })} />
          <Menu.Root>
            <Menu.Trigger aria-label={`${row.name}. Switch project`} className="flex h-8 min-w-0 items-center gap-2 rounded-md px-1.5 text-[15px] font-semibold text-ink transition-colors duration-150 hover:bg-raised hover:duration-0 data-[popup-open]:bg-raised">
              <h1 className="m-0! truncate">{row.name}</h1>
              <svg viewBox="0 0 24 24" className="size-3.5 shrink-0 fill-none stroke-faint stroke-2" aria-hidden>
                <path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4" />
              </svg>
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner side="bottom" align="start" sideOffset={6} {...pfPortal}>
                <Menu.Popup className="pf-pop pop pop-menu w-[260px]">
                  {projects.map((p) => (
                    <Menu.LinkItem key={p.id} className="menu-item" render={<Link href={sectionHref(p.id, section)} />} closeOnClick>
                      <ProjectIcon src={p.favicon} />
                      <span className={p.id === row.id ? "grow text-ink" : "grow"}>{p.name}</span>
                      <StatusGlyph state={rowGlyph(p.id === row.id ? row : (p as PipelineRow))} />
                    </Menu.LinkItem>
                  ))}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
          <span className="pf-grow" />
          {/* the Overview has both of these beside the project */}
          {liveIso && section !== "overview" && <span className="mr-2 text-[13px] text-faint max-sm:hidden">Live on {shortDate(liveIso)}</span>}
          {section !== "overview" && <StatusMenu row={row} onPick={(drop) => pickOn(row, drop)} hotkey asked={picking} onAsked={setPicking} onUpdate={work ? postUpdate : undefined} />}
          {/* only a project with a client's side has a page to open */}
          {(!live || row.sharedIso) && (
            <span className="max-md:hidden">
              <ButtonLink href={`/c/${row.id}`}>See it as {firstName(row.contact.name)}</ButtonLink>
            </span>
          )}
        </header>
        <RowEdit value={{ pick: (drop) => pickOn(row, drop), picking, setPicking }}>{children}</RowEdit>
        <ProjectCommands section={section} onStatus={() => setPicking(true)} />
      </section>
  );
}
