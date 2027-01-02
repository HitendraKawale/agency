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
import { addDays, agoLabel, daysBetween, formatRupees, shortDate } from "@/lib/platform/format";
import { stepWord } from "@/lib/platform/pipeline";
import { weeksBetween } from "@/lib/platform/project";
import { rangeLabel } from "@/lib/proposals/content";
import { cn } from "@/lib/utils";
import { BudgetDonut } from "./budget-donut";
import { Face } from "./face";
import { lineHref } from "./activity";
import { Glyph, glyphs } from "./glyph";
import { Body, None, Panel } from "./panel";
import { usePapers } from "./papers";
import { useProject } from "./project-provider";
import { Spark } from "./spark";

/**
 * A project at a glance, as a bento: four columns, and each tile as big as what it says. The launch is the one in colour.
 * A project with less to say has fewer tiles, and the grid closes up around them.
 */
export function Overview() {
  const { overview, facts, liveIso, agreedIso, money } = useProject();
  const priced = useMay("money");
  const parts = priced && money !== null;
  const waits = overview.onUs.length + overview.onClient.length > 0;
  const counted = Boolean(facts.site?.days.length);
  const rest = parts ? "lg:col-span-2 lg:row-span-2" : "lg:col-span-4";
  return (
    <Body>
      <div className="grid grid-flow-dense auto-rows-[minmax(172px,auto)] grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Cover />
        {liveIso ? <Countdown /> : <Stands />}
        <People />
        {overview.phases.length > 0 && <Now />}
        <Client />
        {agreedIso && <Ahead />}
        {/* what is beside the calendar takes the rest of its row */}
        {waits && <Waiting className={counted ? undefined : agreedIso ? "lg:col-span-3" : "lg:col-span-4 lg:row-span-1"} />}
        {counted && (
          <>
            <Count of="visits" title="Visits" />
            <Count of="errors" title="Errors" />
          </>
        )}
        {parts && <Paid className={agreedIso && !waits && !counted ? "lg:col-span-4" : undefined} />}
        <Recent className={agreedIso && !waits && !counted ? "lg:col-span-3 lg:row-span-2" : rest} />
      </div>
    </Body>
  );
}

export const wide = "col-span-2";
export const tile = "flex min-w-0 flex-col rounded-2xl bg-overlay p-4 text-[13px]";
export const figure = "text-[34px] font-semibold leading-none tracking-[-0.045em] tabular-nums";

/** What it is: the site as it looks now, edge to edge, or the words alone before there is one. */
export function Cover() {
  const { facts, overview, address } = useProject();
  return (
    <section className={cn("relative flex min-h-[280px] flex-col overflow-hidden rounded-2xl bg-overlay lg:row-span-2", wide)} aria-label="About it">
      {facts.shot && (
        // eslint-disable-next-line @next/next/no-img-element -- a screenshot, shown as it is
        <img src={facts.shot.src} alt={facts.shot.alt} width={1200} height={720} className="min-h-0 w-full flex-1 basis-0 object-cover object-top" />
      )}
      <div className={cn("flex items-baseline justify-between gap-4 p-4", !facts.shot && "mt-auto")}>
        <h2 className={cn("font-semibold text-ink", facts.shot ? "text-[15px] tracking-[-0.02em]" : "max-w-[18ch] text-balance text-[34px] leading-[1.02] tracking-[-0.045em]")}>{overview.headline}</h2>
        {address && <span className="truncate text-[13px] text-faint">{address.replace(/^https?:\/\/|\/$/g, "")}</span>}
      </div>
    </section>
  );
}

export function Countdown() {
  const { href, liveIso, todayIso } = useProject();
  const left = daysBetween(todayIso, liveIso!);
  return (
    <Link href={href("calendar")} className={cn(tile, "heat-day text-noir")}>
      <span className="font-medium">{left > 0 ? "Goes live in" : "Went live"}</span>
      <span className="mt-auto flex items-baseline gap-2">
        <span className={figure}>{left > 0 ? left : shortDate(liveIso!)}</span>
        {left > 0 && <span className="text-[15px] font-semibold tracking-[-0.02em]">{left === 1 ? "day" : "days"}</span>}
        {left > 0 && <span className="ml-auto font-medium">{shortDate(liveIso!)}</span>}
      </span>
    </Link>
  );
}

function Stands() {
  const { row } = useProject();
  return (
    <section className={tile}>
      <span className="text-faint">Stands at</span>
      <span className="mt-auto text-[22px] font-semibold leading-tight tracking-[-0.035em] text-ink">{stepWord(row)}</span>
    </section>
  );
}

/** The phase that is on, or the first before we start, with a square for each of its tasks. */
export function Now() {
  const { overview } = useProject();
  const now = overview.phases.find((p) => p.state === "active") ?? overview.phases.find((p) => p.state === "next") ?? overview.phases.at(-1)!;
  const [, done, all] = /(\d+) of (\d+)/.exec(now.note ?? "")?.map(Number) ?? [];
  return (
    <section className={tile}>
      <span className="flex justify-between gap-3">
        <span className="font-medium text-ink">{now.name}</span>
        <span className="text-faint">
          {overview.phases.indexOf(now) + 1} of {overview.phases.length}
        </span>
      </span>
      {all && done !== undefined && (
        <span className="mt-auto">
          <span className="grid grid-cols-6 gap-1" aria-hidden>
            {Array.from({ length: all }, (_, i) => (
              <span key={i} className={cn("aspect-square rounded-[4px]", i < done ? "bg-ink" : "bg-raised-hover")} />
            ))}
          </span>
          <span className="mt-2.5 block text-faint">
            {done} of {all} tasks done
          </span>
        </span>
      )}
      {!all && now.startIso && now.endIso && <span className="mt-auto text-faint">{rangeLabel(now.startIso, now.endIso)}</span>}
    </section>
  );
}

function Client() {
  const { href, row, overview, facts } = useProject();
  const priced = useMay("money");
  const proposal = overview.proposal ?? row.proposal?.label;
  return (
    <section className={cn(tile, !overview.phases.length && wide)} aria-label="Their side">
      <span className="font-medium text-ink">{row.contact.name}</span>
      {row.contact.role && <span className="text-faint">{row.contact.role}</span>}
      <span className="mt-auto grid gap-1.5 text-ink-2">
        {proposal &&
          (priced ? (
            <Link href={href("contract")} className="truncate pb-1 underline decoration-ink-4 underline-offset-4 hover:text-ink hover:decoration-ink">
              {proposal}
            </Link>
          ) : (
            <span className="truncate">{proposal}</span>
          ))}
        {facts.stack.length > 0 && <span className="text-pretty text-faint">{facts.stack.join(", ")}</span>}
      </span>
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
  return (
    <section className={cn(tile, wide, "gap-5 lg:row-span-2", className)} aria-label="Waiting">
      <Group title="Waiting on us" items={overview.onUs} />
      <Group title={`Waiting on ${overview.shortName}`} items={overview.onClient} />
    </section>
  );
}

function Group({ title, items }: { title: string; items: WaitingItem[] }) {
  const { row, open, writes, answer } = useProject();
  const [sent, setSent] = useState<readonly string[]>([]);
  if (!items.length) return null;
  return (
    <div>
      <h2 className="mb-2.5 text-[13px] text-faint">{title}</h2>
      <ul className="grid gap-3">
        {items.map((i) => {
          const said = open.find((o) => o.id === i.id);
          return (
            <li key={i.id} className="flex items-start gap-3">
              <span className="pt-[3px]">
                <StatusGlyph state={i.glyph} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{i.title}</span>
                <span className="mt-0.5 line-clamp-2 text-pretty leading-[18px] text-faint">{i.body}</span>
              </span>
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
  const { href, history, person, todayIso } = useProject();
  return (
    <Panel title="Activity" href={href("activity")} className={cn(wide, className)}>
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

/** The weeks left as squares, and the days that matter in them. */
export function Ahead() {
  const { href, tasks, given, yours, liveIso, todayIso } = useProject();
  if (!liveIso) return null;
  const weeks = weeksBetween(todayIso, liveIso).slice(0, 4);
  const next = [...tasks.filter((t) => !t.undated && t.endIso >= todayIso && !given.has(t.id)).map((t) => ({ iso: t.endIso, text: yours(t.who) ? `You: ${t.title.charAt(0).toLowerCase()}${t.title.slice(1)}` : t.title })), { iso: liveIso, text: "Goes live" }].sort((a, b) => a.iso.localeCompare(b.iso));
  const asked = new Set(tasks.filter((t) => !t.undated && t.kind === "ask" && !given.has(t.id)).map((t) => t.endIso));
  return (
    <Panel title="Calendar" href={href("calendar")} className="max-lg:col-span-2 lg:row-span-2">
      <div className="mb-3 grid grid-cols-7 gap-1" aria-hidden>
        {weeks.flatMap((w) =>
          Array.from({ length: 7 }, (_, i) => {
            const iso = addDays(w, i);
            const inside = iso >= todayIso && iso <= liveIso;
            return (
              <span key={iso} className={cn("flex h-7 items-center justify-center rounded-md text-[12px] tabular-nums", iso === liveIso ? "heat-day font-semibold text-noir" : iso === todayIso ? "bg-raised-hover font-semibold text-ink" : asked.has(iso) ? "bg-raised font-medium text-state-attention" : inside && i < 5 ? "bg-raised text-ink-2" : "text-ink-3")}>
                {Number(iso.slice(8))}
              </span>
            );
          }),
        )}
      </div>
      <ul className="mt-auto">
        {next.slice(0, 5).map((d) => (
          <li key={d.text} className="flex h-8 items-center gap-3 text-[13px]">
            <span className="w-12 shrink-0 tabular-nums text-faint">{shortDate(d.iso)}</span>
            <span className="truncate text-ink-1">{d.text}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** How much of the price is in. It moves as payments are recorded. */
export function Paid({ className }: { className?: string }) {
  const { side, href, money } = useProject();
  if (!money) return null;
  const { sum } = money;
  return (
    <Panel title="Money" href={href("money")} className={cn(wide, "lg:row-span-2", className)}>
      <div className="my-auto">
        <BudgetDonut paidPaise={sum.paidPaise} leftPaise={sum.totalPaise - sum.paidPaise} />
      </div>
      {/* it is on the client's own list, with how to pay it */}
      {side === "crew" && sum.overduePaise > 0 && (
        <p className="flex items-center gap-2.5 text-[13px] text-faint">
          <StatusGlyph state="overdue" />
          {formatRupees(sum.overduePaise)} is {sum.overdueDays} {sum.overdueDays === 1 ? "day" : "days"} late
        </p>
      )}
    </Panel>
  );
}

/** One figure about the site and its last two weeks. */
export function Count({ of, title }: { of: "visits" | "errors"; title: string }) {
  const { href, facts } = useProject();
  const days = facts.site!.days;
  const bad = of === "errors";
  return (
    <Link href={href("site")} className={cn(tile, "transition-colors duration-150 hover:bg-raised hover:duration-0")}>
      <span className="flex justify-between gap-3">
        <span className="font-medium text-ink">{title}</span>
        <span className="text-faint">{days.length} days</span>
      </span>
      <span className={cn(figure, "mt-3 text-ink")}>{days.reduce((n, d) => n + d[of], 0)}</span>
      <span className="mt-auto flex pr-1">
        <Spark values={days.map((d) => d[of])} tone={bad ? "var(--color-state-bad)" : undefined} label={`${title} a day`} />
      </span>
    </Link>
  );
}
