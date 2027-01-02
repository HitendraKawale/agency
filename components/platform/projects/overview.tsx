"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useState } from "react";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useViewer } from "@/components/platform/viewer";
import type { WaitingItem } from "@/lib/platform/client";
import { agoLabel, agoWords, daysBetween, firstName, shortDate } from "@/lib/platform/format";
import { cn } from "@/lib/utils";
import { healthWord, STALE_DAYS } from "@/lib/work/plan";
import { BudgetDonut } from "./budget-donut";
import { Face } from "./face";
import { lineHref } from "./activity";
import { Glyph, glyphs } from "./glyph";
import { Body, None, Panel } from "./panel";
import { usePapers } from "./papers";
import { useProject } from "./project-provider";
import { Resources } from "./resources";
import { Road } from "./road";
import { Words } from "./words";

/**
 * A project at a glance, as a bento. Each fact is in one tile and every tile does something: what waits, with its answer; the
 * site; the road to launch; who is on it, who it is for, and what the work needs to hand; what happened; and the money.
 */
export function Overview() {
  const { overview, liveIso, money } = useProject();
  const parts = useMay("money") && money !== null;
  return (
    <Body>
      <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-12">
        <Waiting className="lg:col-span-7" />
        <div className="flex min-w-0 flex-col gap-2.5 lg:col-span-5">
          <Cover />
          <Standing />
        </div>
        {overview.phases.length > 0 && liveIso && <Road className="lg:col-span-12" />}
        <div className="grid min-h-[200px] grid-cols-2 gap-2.5 lg:col-span-7">
          <People />
          <Client />
        </div>
        <Panel title="Resources" className="lg:col-span-5">
          <Resources most={4} />
        </Panel>
        <Recent className={parts ? "lg:col-span-7" : "lg:col-span-12"} />
        {parts && <Paid className="lg:col-span-5" />}
      </div>
    </Body>
  );
}

const tile = "flex min-w-0 flex-col rounded-2xl bg-overlay p-4 text-[13px]";

/** What it is: the site as it looks now, to open it, or the words alone before there is one. */
function Cover() {
  const { facts, overview, address } = useProject();
  const url = address ? (address.startsWith("http") ? address : `https://${address}`) : null;
  return (
    <section className="flex min-h-[200px] min-w-0 flex-col overflow-hidden rounded-2xl bg-overlay max-lg:min-h-0" aria-label="About it">
      {facts.shot && (
        // eslint-disable-next-line @next/next/no-img-element -- a screenshot, shown as it is
        <img src={facts.shot.src} alt={facts.shot.alt} width={1200} height={720} className="aspect-[5/3] w-full object-cover object-top" />
      )}
      <div className={cn("flex items-end justify-between gap-4 p-4 text-[13px]", !facts.shot && "mt-auto")}>
        <span className="min-w-0">
          <h2 className={cn("font-medium text-ink", !facts.shot && "max-w-[18ch] text-balance text-[26px] font-semibold leading-[1.08] tracking-[-0.04em]")}>{overview.headline}</h2>
          {address && <span className="block truncate text-faint">{address.replace(/^https?:\/\/|\/$/g, "")}</span>}
        </span>
        {url && <ButtonLink size="md" href={url} target="_blank" rel="noreferrer">Open</ButtonLink>}
      </div>
    </section>
  );
}
/** How we last told the client it was going, and the way to tell them again. Only once there is work to tell them about. */
function Standing() {
  const { update, work, postUpdate, person, todayIso, them } = useProject();
  if (!work && !update) return null;
  // after two weeks the word no longer says how it is
  const old = update && daysBetween(update.iso, todayIso) >= STALE_DAYS;
  return (
    <section className={cn(tile, "flex-1")} aria-label="The last update">
      <span className="flex min-h-7 items-center gap-2">
        {update && !old && <StatusGlyph state={update.health} />}
        <span className="font-medium text-ink">{!update ? `${firstName(them.name)} hasn't had an update yet` : old ? `Nothing since ${shortDate(update.iso)}` : healthWord[update.health]}</span>
        {update && !old && <span className="truncate text-faint">{`${person(update.who).name}, ${agoWords(update.iso, todayIso)}`}</span>}
        {work && <span className="ml-auto"><Button hint="U" onClick={postUpdate}>{update ? "Update" : "Write one"}</Button></span>}
      </span>
      {update && <Words text={update.body} className="mt-2 line-clamp-4 text-[14px] leading-5 text-ink-1" />}
    </section>
  );
}

/** Who it is for, what they signed, and the way to write to them. */
function Client() {
  const { href, row, overview, record, to, turns, write, writes } = useProject();
  const priced = useMay("money");
  const show = useViewer();
  const papers = usePapers();
  // while it waits for their signature it is with what waits
  const proposal = turns.some((t) => t.kind === "sign") ? undefined : (overview.proposal ?? row.proposal?.label);
  const version = record?.signed?.version ?? record?.versions.at(-1)?.version;
  const contract = version === undefined ? null : papers.contract(version);
  const link = "truncate pb-1 text-left text-ink-2 underline decoration-ink-4 underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink";
  return (
    <section className={tile} aria-label="Who it is for">
      <span className="truncate font-medium text-ink">{row.contact.name}</span>
      {row.contact.role && <span className="truncate text-faint">{row.contact.role}</span>}
      {proposal && <span className="mt-2 grid">{!priced ? <span className="truncate text-ink-2">{proposal}</span> : contract ? <button type="button" className={link} onClick={() => show([contract])}>{proposal}</button> : <Link href={href("contract")} className={link}>{proposal}</Link>}</span>}
      {writes && (
        <span className="mt-auto pt-3">
          <Button size="md" onClick={() => write({ title: `Write to ${to}`, placeholder: "" })}>{`Write to ${to}`}</Button>
        </span>
      )}
    </section>
  );
}

/** Who is on it, in their own portraits. The crew picks; the client's page and the proposal name the same people. */
function People() {
  const { team, leadId, act, person, facts, theirs } = useProject();
  const may = useMay("projects");
  const crewList = facts.people.filter((p) => !p.off && !theirs(p.id));
  const put = (next: string[]) => void act({ kind: "team", team: next }, next[0] && next[0] !== leadId ? `${person(next[0]).name} leads it` : undefined);
  const names = team.map((id) => person(id).name);
  const said = names.length > 3 ? `${names[0]} and ${names.length - 1} others` : names.join(", ");
  const inside = (
    <>
      <span className="relative z-[1] p-4 font-medium text-ink">{said || <span className="font-normal text-faint">Nobody is on it yet</span>}</span>
      <span className="absolute inset-x-0 bottom-0 flex h-[72%] justify-center px-2" aria-hidden>
        {team.map((id) => {
          const p = person(id);
          return p.photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a portrait from our own folder
            <img key={id} src={p.photo} alt="" width={596} height={684} className="-mx-3 h-full min-w-0 max-w-[150px] flex-1 object-cover object-top mix-blend-lighten brightness-125" />
          ) : null;
        })}
      </span>
    </>
  );
  const cls = "relative isolate flex min-w-0 flex-col items-start overflow-hidden rounded-2xl bg-overlay text-left text-[13px]";
  if (!may) return <section className={cls}>{inside}</section>;
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={`On it: ${names.join(", ") || "nobody"}. Change`} className={cn(cls, "transition-colors duration-150 hover:bg-raised hover:duration-0 data-[popup-open]:bg-raised")}>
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

/** Everything someone has to do next: ours first, then theirs. */
function Waiting({ className }: { className?: string }) {
  const { overview } = useProject();
  const { onUs, onClient } = overview;
  return (
    <section className={cn(tile, "gap-5", className)} aria-label="Waiting">
      <Group title="Needs us" items={onUs} />
      <Group title={`Waiting on ${overview.shortName}`} items={onClient} />
      {onUs.length + onClient.length === 0 && (
        <span className="m-auto flex items-center gap-2.5 text-faint">
          <StatusGlyph state="done" />
          Nothing is waiting on anyone.
        </span>
      )}
    </section>
  );
}

function Group({ title, items }: { title: string; items: WaitingItem[] }) {
  const { row, open, writes, answer, tasks, act } = useProject();
  const may = useMay("projects");
  const [sent, setSent] = useState<readonly string[]>([]);
  if (!items.length) return null;
  return (
    <div>
      <h2 className="mb-2.5 text-[13px] text-faint">{title}</h2>
      <ul className="grid gap-3">
        {items.map((i) => {
          const said = open.find((o) => o.id === i.id);
          const late = tasks.find((t) => `late-${t.id}` === i.id);
          return (
            <li key={i.id} className="flex items-start gap-3">
              <span className="pt-[3px]">
                <StatusGlyph state={i.glyph} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{i.title}</span>
                <span className="mt-0.5 line-clamp-2 text-pretty max-md:line-clamp-3 leading-[18px] text-faint">{i.body}</span>
              </span>
              {late && may && <Button onClick={() => void act({ kind: "done", task: late.id, on: true }, `${late.title}, done`)}>Done</Button>}
              {said && writes && <Button onClick={() => answer(said)}>Answer</Button>}
              {!said && i.action && "href" in i.action && <ButtonLink href={i.action.href}>{i.action.label}</ButtonLink>}
              {i.action && "sent" in i.action && (
                <Button
                  disabled={sent.includes(i.id)}
                  onClick={() => {
                    setSent([...sent, i.id]);
                    toast(i.action && "sent" in i.action ? i.action.sent : "Sent", { about: row.name, undo: () => setSent((s) => s.filter((x) => x !== i.id)) });
                  }}
                >
                  {sent.includes(i.id) ? "Sent" : i.action.label}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** What happened last. Each line opens what it is about: the paper that was sent, or its place in the history. */
export function Recent({ className }: { className?: string }) {
  const papers = usePapers();
  const show = useViewer();
  const { href, history: all, person, todayIso, update, overview } = useProject();
  // the newest update stands in a tile of its own
  const standing = update && overview.phases.length > 0 && daysBetween(update.iso, todayIso) < STALE_DAYS ? all.find((c) => c.health) : undefined;
  const history = all.filter((c) => c !== standing);
  return (
    <Panel title="Activity" href={href("activity")} className={className}>
      {history.length === 0 && <None>Nothing has happened yet.</None>}
      <ul className="-mx-2">
        {history.slice(0, 7).map((c) => {
          const docs = papers.of(c);
          const inside = (
            <>
              <Face person={person(c.who)} title={person(c.who).name} />
              <span className="truncate text-ink-1">{c.text}</span>
              {docs.length > 0 && (
                <span className="text-faint transition-colors duration-150 group-hover/line:text-ink">
                  <Glyph d={glyphs.sheet} size={14} />
                </span>
              )}
              <time dateTime={c.whenIso} className="ml-auto shrink-0 pl-3 tabular-nums text-faint">
                {c.whenIso === todayIso && c.time ? c.time : agoLabel(c.whenIso, todayIso)}
              </time>
            </>
          );
          const cls = "group/line flex h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] transition-colors duration-150 hover:bg-raised hover:duration-0";
          return (
            <li key={c.id}>
              {docs.length > 0 ? (
                <button type="button" className={cls} onClick={() => show(docs)} aria-label={`Open ${docs[0]!.name}. ${c.text}`}>{inside}</button>
              ) : (
                <Link className={cls} href={lineHref(href("activity"), c)}>{inside}</Link>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** How much of the price is in. What is late is with what waits, and how to pay it is there too. */
export function Paid({ className }: { className?: string }) {
  const { href, money } = useProject();
  if (!money) return null;
  const { sum } = money;
  return (
    <Panel title="Money" href={href("money")} className={className}>
      <div className="my-auto">
        <BudgetDonut paidPaise={sum.paidPaise} leftPaise={sum.totalPaise - sum.paidPaise} />
      </div>
    </Panel>
  );
}
