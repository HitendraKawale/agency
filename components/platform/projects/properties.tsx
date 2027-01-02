"use client";

// The facts about a project, as Linear's Properties: a name on the left, and on the right what it is, which is also how to
// change it or open it. The site stands over them when there is a picture of it.
import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { createContext, use, type ReactNode } from "react";
import { useMay } from "@/components/platform/access";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { useViewer } from "@/components/platform/viewer";
import type { Drop } from "@/lib/platform/board";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { urgencies, urgencyLabel } from "@/lib/platform/pipeline";
import { cn } from "@/lib/utils";
import { Face } from "./face";
import { Level } from "./level";
import { usePapers } from "./papers";
import { useProject } from "./project-provider";
import { StatusMenu } from "./status-menu";

/** How the crew's shell changes the project's own row, for the panel that shows it (project-shell.tsx). */
export type RowEdits = { pick: (drop: Drop) => void; picking: boolean; setPicking: (open: boolean) => void };
export const RowEdit = createContext<RowEdits | null>(null);

const value = "flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-left text-[13px] text-ink-1 max-md:min-h-11";
const press = cn(value, "transition-colors duration-150 hover:bg-raised hover:text-ink hover:duration-0 data-[popup-open]:bg-raised");

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <dt className="w-[72px] shrink-0 py-[7px] text-[13px] leading-[18px] text-faint max-md:py-3">{name}</dt>
      <dd className="flex min-w-0 flex-1">{children}</dd>
    </div>
  );
}

export function Properties() {
  const { facts, row, address, overview, record, href, money, work, postUpdate, write, writes, to, todayIso, liveIso, turns, update } = useProject();
  const edit = use(RowEdit);
  const may = useMay("projects");
  const priced = useMay("money");
  const show = useViewer();
  const papers = usePapers();
  const url = address ? (address.startsWith("http") ? address : `https://${address}`) : null;
  const host = address?.replace(/^https?:\/\/|\/$/g, "");
  const level = row.urgency ?? "normal";
  const version = record?.signed?.version ?? record?.versions.at(-1)?.version;
  const paper = priced && version !== undefined ? papers.contract(version) : null;
  const contract = record?.signed ? `Version ${record.signed.version}, signed ${shortDate(record.signed.dayIso)}` : turns.some((t) => t.kind === "sign") ? `Version ${version}, not signed` : (overview.proposal ?? row.proposal?.label);
  const shot = facts.shot && (
    // eslint-disable-next-line @next/next/no-img-element -- a screenshot, shown as it is
    <img src={facts.shot.src} alt={facts.shot.alt} width={1200} height={720} className="aspect-[5/3] w-full object-cover object-top" />
  );
  return (
    <aside className="min-w-0 lg:sticky lg:top-2" aria-label="About the project">
      {shot && (url ? <a href={url} target="_blank" rel="noreferrer" aria-label={`Open ${host}`} className="mb-5 block overflow-hidden rounded-2xl transition-opacity duration-150 hover:opacity-85">{shot}</a> : <div className="mb-5 overflow-hidden rounded-2xl">{shot}</div>)}
      <dl className="grid gap-0.5">
        {edit && (
          <Fact name="Status">
            <span className="flex min-h-8 items-center max-md:min-h-11">
              <StatusMenu row={row} onPick={edit.pick} hotkey asked={edit.picking} onAsked={edit.setPicking} onUpdate={work ? postUpdate : undefined} quiet plain={update !== null} />
            </span>
          </Fact>
        )}
        <Fact name="Urgency">
          {edit && may && row.step !== "closed" ? (
            <Menu.Root>
              <Menu.Trigger aria-label={`Urgency: ${urgencyLabel[level]}. Change`} className={press}>
                <Level of={level} />
                {urgencyLabel[level]}
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner side="bottom" align="start" sideOffset={4} {...pfPortal}>
                  <Menu.Popup className="pf-pop pop pop-menu w-[200px]">
                    <Menu.RadioGroup value={level} onValueChange={(u: (typeof urgencies)[number]) => edit.pick({ kind: "edit", change: { kind: "urgency", urgency: u } } as Drop)}>
                      {urgencies.map((u) => (
                        <Menu.RadioItem key={u} value={u} closeOnClick className="menu-item">
                          <Level of={u} />
                          <span className="grow">{urgencyLabel[u]}</span>
                          <Menu.RadioItemIndicator>
                            <Icon name="check" />
                          </Menu.RadioItemIndicator>
                        </Menu.RadioItem>
                      ))}
                    </Menu.RadioGroup>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          ) : (
            <span className={value}>
              <Level of={level} />
              {urgencyLabel[level]}
            </span>
          )}
        </Fact>
        <Fact name="Team">
          <Team />
        </Fact>
        <Fact name="Client">
          {writes ? (
            <button type="button" title={`Write to ${to}`} onClick={() => write({ title: `Write to ${to}`, placeholder: "" })} className={cn(press, "group/client")}>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{row.contact.name}</span>
                {row.contact.role && <span className="block truncate text-faint">{row.contact.role}</span>}
              </span>
              <span className="text-faint transition-colors duration-150 group-hover/client:text-ink">
                <Icon name="mail" />
              </span>
            </button>
          ) : (
            <span className={value}>{row.contact.name}</span>
          )}
        </Fact>
        {contract && (
          <Fact name="Contract">
            {paper ? <button type="button" onClick={() => show([paper])} className={press}>{contract}</button> : priced ? <Link href={href("contract")} className={press}>{contract}</Link> : <span className={value}>{contract}</span>}
          </Fact>
        )}
        {priced && money && (
          <Fact name="Paid">
            <Link href={href("money")} className={cn(press, "tabular-nums")}>{`${formatRupees(money.sum.paidPaise)} of ${formatRupees(money.sum.totalPaise)}`}</Link>
          </Fact>
        )}
        {/* the road says it when there is one */}
        {liveIso && overview.phases.length === 0 && (
          <Fact name="Live">
            <span className={value}>{liveIso <= todayIso ? `Since ${shortDate(liveIso)}` : shortDate(liveIso)}</span>
          </Fact>
        )}
        <Fact name="Site">
          {url ? <a href={url} target="_blank" rel="noreferrer" className={press}><span className="truncate">{host}</span></a> : <Link href={href("site")} className={cn(press, "text-faint")}>{writes ? "Add its address" : "Not yet"}</Link>}
        </Fact>
      </dl>
    </aside>
  );
}

/** Who is on it, whoever leads it first. The crew picks; the client's page and the proposal name the same people. */
function Team() {
  const { team, leadId, act, person, facts, theirs } = useProject();
  const may = useMay("projects");
  const crewList = facts.people.filter((p) => !p.off && !theirs(p.id));
  const put = (next: string[]) => void act({ kind: "team", team: next }, next[0] && next[0] !== leadId ? `${person(next[0]).name} leads it` : undefined);
  const names = team.map((id) => person(id).name);
  const inside = team.length ? (
    <span className="grid gap-1.5 py-0.5">
      {team.map((id) => (
        <span key={id} className="flex items-center gap-2">
          <Face person={person(id)} size={20} />
          {person(id).name}
          {id === leadId && team.length > 1 && <span className="text-faint">leads</span>}
        </span>
      ))}
    </span>
  ) : (
    <span className="text-faint">{may ? "Put someone on it" : "Nobody yet"}</span>
  );
  if (!may) return <span className={value}>{inside}</span>;
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={`On it: ${names.join(", ") || "nobody"}. Change`} className={press}>
        {inside}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" sideOffset={6} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu w-[232px]">
            {/* whoever leads it answers the client, and is its owner in the Pipeline and the Inbox */}
            <Menu.RadioGroup value={leadId} onValueChange={(id: string) => put([id, ...team.filter((t) => t !== id)])}>
              <Menu.Group>
                <Menu.GroupLabel className="px-2 pb-1 pt-1.5 text-[12px] text-faint">Leads it</Menu.GroupLabel>
                {crewList.map((p) => (
                  <Menu.RadioItem key={p.id} value={p.id} className="menu-item">
                    <Face person={p} />
                    <span className="grow">{p.name}</span>
                    <Menu.RadioItemIndicator>
                      <Icon name="check" />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.Group>
            </Menu.RadioGroup>
            {leadId && crewList.length > 1 && (
              <Menu.Group className="mt-2">
                <Menu.GroupLabel className="px-2 pb-1 pt-1.5 text-[12px] text-faint">Also on it</Menu.GroupLabel>
                {crewList.filter((p) => p.id !== leadId).map((p) => (
                  <Menu.CheckboxItem key={p.id} checked={team.includes(p.id)} onCheckedChange={(on) => put(on ? [...team, p.id] : team.filter((t) => t !== p.id))} className="menu-item">
                    <Face person={p} />
                    <span className="grow">{p.name}</span>
                    <Menu.CheckboxItemIndicator>
                      <Icon name="check" />
                    </Menu.CheckboxItemIndicator>
                  </Menu.CheckboxItem>
                ))}
              </Menu.Group>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
