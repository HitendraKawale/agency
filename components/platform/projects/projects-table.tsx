"use client";

// Every project in one line each (after Linear's Projects, studied 2 Jan 2027). A cell is a fact and the way to change it:
// pointing at it says more, pressing it opens its menu, and the same menus are on the right button and under a key for the row
// the cursor is on (S status, A lead, B whose move). What is off to the left reads first, so nothing here is a sentence.
import { ContextMenu } from "@base-ui/react/context-menu";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { Tooltip } from "@base-ui/react/tooltip";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { useMay } from "@/components/platform/access";
import { ButtonLink } from "@/components/platform/button";
import { Choice } from "@/components/platform/choice";
import { Cursor } from "@/components/platform/cursor";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { Avatar, Kbd, ProjectIcon } from "@/components/platform/primitives";
import { MorphGlyph, StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useKey } from "@/components/platform/use-key";
import { LinkTabs } from "@/components/platform/view-tabs";
import { Toggle } from "@/components/platform/toggle";
import { dropOn, type Drop } from "@/lib/platform/board";
import { agoLabel, daysBetween, dueLabel, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { inView, isOpen, orderRows, rowGlyph, rowLine, stepGlyph, stepLabel, steps, stepWord, urgencies, urgencyLabel, views, type Crew, type RowPhase, type Urgency, type PipelineData, type PipelineRow, type ViewId } from "@/lib/platform/pipeline";
import { sectionHref } from "@/lib/platform/project";
import { cn } from "@/lib/utils";
import { usePick } from "./project-shell";

const columns = "grid-cols-[minmax(0,1fr)_92px_52px_32px_72px_64px_80px_128px_116px] max-xl:grid-cols-[minmax(0,1fr)_92px_52px_32px_72px_128px_116px] max-lg:grid-cols-[minmax(0,1fr)_92px_32px_116px] max-md:grid-cols-[minmax(0,1fr)_max-content]";
const widest = "max-xl:hidden";
const wide = "max-lg:hidden";
const pad = "max-md:hidden";
/** A cell that opens something: its own tone under the pointer, over the row's. */
const cell = "relative z-[1] -mx-1.5 inline-flex h-7 min-w-0 max-w-[calc(100%+12px)] items-center gap-2 rounded-md px-1.5 text-[12px] transition-colors duration-150 hover:bg-raised-hover hover:duration-0 data-[popup-open]:bg-raised-hover";

type Group = "none" | "step" | "owner" | "ball" | "urgency";
type Order = "activity" | "deadline" | "value" | "name" | "urgency";
const groups: { value: Group; label: string }[] = [{ value: "none", label: "No grouping" }, { value: "step", label: "Status" }, { value: "owner", label: "Lead" }, { value: "ball", label: "Whose move" }, { value: "urgency", label: "Urgency" }];
const orders: { value: Order; label: string }[] = [{ value: "activity", label: "Last activity" }, { value: "deadline", label: "Next date" }, { value: "value", label: "Value" }, { value: "name", label: "Name" }, { value: "urgency", label: "Urgency" }];

/** What pointing at a cell says: a line with its key, or a small card. */
function Hint({ say, keys, card = false, children }: { say: ReactNode; keys?: string; card?: boolean; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={card ? "top" : "bottom"} align={card ? "start" : "center"} sideOffset={6} {...pfPortal}>
          <Tooltip.Popup className={cn("pf-tip", card ? "w-[260px] rounded-lg bg-float p-3 text-[12px] leading-[18px] text-ink-2 shadow-[0_3px_8px_rgb(0_0_0/0.3),0_12px_32px_rgb(0_0_0/0.4)]" : "tip")}>
            {say}
            {keys && <Kbd k={keys} />}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

const Tick = () => <span className="flex text-ink"><Icon name="check" /></span>;

type Option = { id: string; lead: ReactNode; label: string; on: boolean; pick: (() => void) | null };

/** The rows of a property's menu. The same in the cell's own menu and the one on the right button; a number picks. */
const Options = ({ options }: { options: Option[] }) =>
  options.map((o, i) => (
    <Menu.Item key={o.id} data-n={i + 1} disabled={!o.on && !o.pick} onClick={() => !o.on && o.pick?.()} className="menu-item data-[disabled]:opacity-35">
      <span className="flex w-[18px] justify-center">{o.lead}</span>
      <span className="grow">{o.label}</span>
      {o.on && <Tick />}
      <Kbd k={String(i + 1)} />
    </Menu.Item>
  ));
const byNumber = (e: React.KeyboardEvent<HTMLElement>) => {
  if (!/^[1-9]$/.test(e.key)) return;
  e.currentTarget.querySelector<HTMLElement>(`[data-n="${e.key}"]:not([data-disabled])`)?.click();
};

/** A cell with its menu: what it changes at the top, with its key. */
function Cell({ name, keys, say, card, options, open, onOpen, className, children }: { name: string; keys: string; say: ReactNode; card?: boolean; options: Option[]; open: boolean; onOpen: (open: boolean) => void; className?: string; children: ReactNode }) {
  return (
    <Menu.Root open={open} onOpenChange={onOpen}>
      <Hint say={say} keys={card ? undefined : keys} card={card}>
        <Menu.Trigger aria-label={name} onClick={(e) => e.stopPropagation()} className={cn(cell, className)}>{children}</Menu.Trigger>
      </Hint>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" alignOffset={-6} sideOffset={6} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu" onClick={(e) => e.stopPropagation()} onKeyDown={byNumber}>
            <p className="mb-1 flex h-8 items-center justify-between gap-4 px-2 text-[13px] text-faint">{name}<Kbd k={keys} /></p>
            <Options options={options} />
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Sub({ glyph, label, keys, options }: { glyph: ReactNode; label: string; keys: string; options: Option[] }) {
  return (
    <ContextMenu.SubmenuRoot>
      <ContextMenu.SubmenuTrigger className="menu-item data-[popup-open]:bg-float-hi">
        <span className="flex w-[18px] justify-center">{glyph}</span>
        <span className="grow">{label}</span>
        <Kbd k={keys} />
        <svg viewBox="0 0 24 24" className="size-3 fill-none stroke-faint stroke-2" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
      </ContextMenu.SubmenuTrigger>
      <ContextMenu.Portal>
        <ContextMenu.Positioner sideOffset={4} alignOffset={-6} {...pfPortal}>
          <ContextMenu.Popup className="pf-pop pop pop-menu" onKeyDown={byNumber}><Options options={options} /></ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.SubmenuRoot>
  );
}

const Nobody = () => <svg viewBox="0 0 18 18" className="size-[18px]" aria-hidden><circle cx="9" cy="9" r="7.5" className="fill-none stroke-ink-4 [stroke-dasharray:2.4_2.3]" strokeWidth="1.4" /></svg>;
/** Whose move: a dot on our side of the line, or on theirs. */
const Side = ({ ball }: { ball: "us" | "client" }) => (
  <svg viewBox="0 0 16 10" className="h-2.5 w-4" aria-hidden>
    <rect x="0.7" y="0.7" width="14.6" height="8.6" rx="4.3" className="fill-none stroke-ink-4" strokeWidth="1.4" />
    <circle cx={ball === "us" ? 5 : 11} cy="5" r="2.4" className={ball === "us" ? "fill-state-attention" : "fill-ink-3"} />
  </svg>
);

/** Linear's bars: three for High, one for Low, a filled square for Urgent. Normal says nothing until its row is pointed at. */
function Level({ of, quiet = false }: { of: Urgency; quiet?: boolean }) {
  if (of === "urgent")
    return (
      <svg viewBox="0 0 16 16" className="size-4" aria-hidden><rect x="1" y="1" width="14" height="14" rx="3.5" className="fill-state-bad" /><path d="M8 4.2v4.6M8 11.4v.2" className="stroke-white" strokeWidth="1.8" strokeLinecap="round" /></svg>
    );
  if (of === "normal")
    return (
      <svg viewBox="0 0 16 16" className={cn("size-4 stroke-ink-4 transition-opacity duration-150", quiet && "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100")} aria-hidden><path d="M2.5 8h2M7 8h2M11.5 8h2" strokeWidth="1.6" strokeLinecap="round" /></svg>
    );
  const on = of === "high" ? 3 : 1;
  return (
    <svg viewBox="0 0 16 16" className="size-4 fill-ink-2" aria-hidden>
      {[0, 1, 2].map((i) => <rect key={i} x={1.5 + i * 5} y={9 - i * 3.5} width="3" height={5.5 + i * 3.5} rx="1" opacity={i < on ? 1 : 0.35} />)}
    </svg>
  );
}

/** A phase's diamond: hollow ahead, outlined now, filled once the client approved it, yellow while they have it to approve. */
const Diamond = ({ phase: p }: { phase: RowPhase }) => (
  <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" aria-hidden>
    <rect x="4" y="4" width="8" height="8" rx="1.6" transform="rotate(45 8 8)" strokeWidth="1.5" className={p.asked ? "fill-state-attention/25 stroke-state-attention" : p.state === "done" ? "fill-ink stroke-ink" : p.state === "now" ? "fill-none stroke-ink-1" : "fill-none stroke-ink-4"} />
  </svg>
);

/** Every phase with the one thing worth saying about it. */
const Phases = ({ of, them }: { of: readonly RowPhase[]; them: string }) => (
  <ul className="grid gap-2">
    {of.map((p) => (
      <li key={p.id} className="flex items-center gap-2">
        <Diamond phase={p} />
        <span className={p.state === "next" ? "text-ink-2" : "font-medium text-ink"}>{p.name}</span>
        <span className="ml-auto text-right tabular-nums">{p.approvedIso ? `Approved ${shortDate(p.approvedIso)}` : p.asked ? `Waiting for ${them}` : p.state === "now" && p.endIso ? `Ends ${shortDate(p.endIso)}` : p.startIso ? `From ${shortDate(p.startIso)}` : ""}</span>
      </li>
    ))}
  </ul>
);

const healthSays = { ontrack: "On track", atrisk: "At risk", late: "Late", stale: "No update" } as const;
const rank = (r: PipelineRow) => urgencies.indexOf(r.urgency ?? "normal");

export function ProjectsTable({ data, deleted, view }: { data: PipelineData; /** how many are in Deleted */ deleted: number; view: ViewId }) {
  const { crew, todayIso, live } = data;
  const router = useRouter();
  const [picked, setPicked] = useState<ReadonlyMap<string, PipelineRow>>(new Map());
  const pick = usePick(todayIso, live, data.rows, (row) => setPicked((m) => new Map(m).set(row.id, row)));
  const mayEdit = useMay("projects");
  const [group, setGroup] = useState<Group>("none");
  const [order, setOrder] = useState<Order>("activity");
  const [closed, setClosed] = useState(false);
  const [find, setFind] = useState("");
  const [at, setAt] = useState(-1);
  const [menu, setMenu] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const all = useMemo(() => data.rows.map((r) => (picked.get(r.id)?.rev === r.rev ? (picked.get(r.id) ?? r) : r)), [data.rows, picked]);
  const words = find.trim().toLowerCase();
  const shown = all.filter((r) => (closed || words || r.step !== "closed") && (view === "all" || (isOpen(r.step) && inView(r, view))) && (!words || [r.name, r.contact.name, rowLine(r)].some((t) => t.toLowerCase().includes(words))));
  const sorted = order === "name" ? shown.toSorted((a, b) => a.name.localeCompare(b.name)) : order === "urgency" ? shown.toSorted((a, b) => rank(a) - rank(b) || a.dueIso.localeCompare(b.dueIso)) : orderRows(shown, order);
  // nowhere to keep it on real projects yet, so it is only offered on the sample ones
  const urgent = !live;
  const leadOf = (r: PipelineRow): Crew | undefined => crew.find((c) => c.id === r.ownerId);
  const sets: { key: string; label: string; lead: ReactNode; rows: PipelineRow[] }[] = (
    group === "step" ? steps.map((s) => ({ key: s as string, label: stepLabel[s], lead: <StatusGlyph state={stepGlyph[s]} /> as ReactNode, rows: sorted.filter((r) => r.step === s) }))
    : group === "owner" ? [...crew, null].map((c) => ({ key: c?.id ?? "nobody", label: c?.name ?? "No lead", lead: c ? <Avatar initials={c.initials} /> : <Nobody />, rows: sorted.filter((r) => (leadOf(r)?.id ?? null) === (c?.id ?? null)) }))
    : group === "ball" ? (["us", "client"] as const).map((b) => ({ key: b as string, label: b === "us" ? "With us" : "With the client", lead: <Side ball={b} />, rows: sorted.filter((r) => r.ball === b) }))
    : group === "urgency" ? urgencies.map((u) => ({ key: u as string, label: urgencyLabel[u], lead: <Level of={u} /> as ReactNode, rows: sorted.filter((r) => (r.urgency ?? "normal") === u) }))
    : [{ key: "all", label: "", lead: null, rows: sorted }]
  ).filter((g) => g.rows.length > 0);
  const rows = sets.flatMap((g) => g.rows);
  const shape = `${view} ${words} ${group} ${order}`;
  useRowMotion(list, rows, shape);

  const edit = (r: PipelineRow, change: Extract<Drop, { kind: "edit" }>["change"]) => pick(r, { kind: "edit", change });
  const statusOf = (r: PipelineRow): Option[] => steps.map((s) => { const drop = dropOn(r, "step", s); return { id: s, lead: <StatusGlyph state={stepGlyph[s]} />, label: stepLabel[s], on: r.step === s, pick: mayEdit && drop ? () => pick(r, drop) : null }; });
  const leadsOf = (r: PipelineRow): Option[] => [...crew.map((c) => ({ id: c.id, lead: <Avatar initials={c.initials} /> as ReactNode, label: c.name, on: r.ownerId === c.id, pick: mayEdit ? () => edit(r, { kind: "owner", ownerId: c.id }) : null })), { id: "nobody", lead: <Nobody />, label: "No lead", on: r.ownerId === null, pick: mayEdit ? () => edit(r, { kind: "owner", ownerId: null }) : null }];
  const movesOf = (r: PipelineRow): Option[] => (["us", "client"] as const).map((b) => ({ id: b, lead: <Side ball={b} />, label: b === "us" ? "Us" : firstName(r.contact.name), on: r.ball === b, pick: mayEdit && isOpen(r.step) ? () => edit(r, { kind: "ball", ball: b }) : null }));

  const urgencyOf = (r: PipelineRow): Option[] => urgencies.map((u) => ({ id: u, lead: <Level of={u} />, label: urgencyLabel[u], on: (r.urgency ?? "normal") === u, pick: mayEdit ? () => { setPicked((m) => new Map(m).set(r.id, { ...r, urgency: u })); toast(`${urgencyLabel[u]} now`, { about: r.name, undo: () => setPicked((m) => new Map(m).set(r.id, r)) }); } : null }));

  const go = (to: number) => {
    // the cursor is where the keys act, so a link that was pressed or right-clicked before gives the focus up
    if (document.activeElement instanceof HTMLElement && document.activeElement !== box.current) document.activeElement.blur();
    const i = Math.max(0, Math.min(rows.length - 1, to));
    setAt(i);
    list.current?.querySelector(`[data-row-id="${CSS.escape(rows[i]?.id ?? "")}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const here = rows[at];
  const press = (what: string) => (e: KeyboardEvent) => { if (!here) return; e.preventDefault(); setMenu(`${here.id} ${what}`); };
  useKey("slash", (e) => { e.preventDefault(); box.current?.focus(); }, []);
  useKey("j,down", (e) => { e.preventDefault(); go(at + 1); }, [at, rows.length], menu === null);
  useKey("k,up", (e) => { e.preventDefault(); go(at - 1); }, [at, rows.length], menu === null);
  useKey("s", press("status"), [here], menu === null);
  useKey("a", press("lead"), [here], menu === null);
  useKey("b", press("move"), [here], menu === null);
  useKey("u", press("urgency"), [here], menu === null && urgent);
  useKey("enter", (e) => { if (here && !(e.target as HTMLElement).closest("button")) { e.preventDefault(); router.push(sectionHref(here.id, "overview")); } }, [here], menu === null);
  const menuOn = (id: string, what: string) => ({ open: menu === `${id} ${what}`, onOpen: (o: boolean) => setMenu(o ? `${id} ${what}` : null) });
  const changed = group !== "none" || order !== "activity" || closed;

  const line = (r: PipelineRow) => {
    const lead = leadOf(r);
    const last = r.activity[0];
    const late = isOpen(r.step) && r.dueIso < todayIso;
    const them = firstName(r.contact.name);
    const now = r.phases?.find((p) => p.state === "now");
    const done = r.phases?.filter((p) => p.state === "done").length ?? 0;
    const age = r.said ? daysBetween(r.said.sinceIso, todayIso) : 0;
    const level = r.urgency ?? "normal";
    const href = sectionHref(r.id, "overview");
    const theirs = all.filter((x) => x.ownerId === lead?.id && x.step !== "closed");
    return (
      <ContextMenu.Root key={r.id}>
        <ContextMenu.Trigger
          render={
            <div data-row-id={r.id} onPointerMove={() => at >= 0 && here?.id !== r.id && setAt(-1)} className={cn("group/row relative grid h-11 items-center gap-x-4 rounded-lg px-3 transition-colors duration-150 hover:bg-raised hover:duration-0 data-[popup-open]:bg-raised", columns, menu?.startsWith(`${r.id} `) && "bg-raised")} />
          }
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <ProjectIcon src={r.favicon} />
            <Link href={href} className="shrink-0 truncate text-[13px] font-medium text-ink outline-offset-0 after:absolute after:inset-0 after:rounded-lg max-md:shrink">{r.name}</Link>
            {now && r.phases ? (
              <Hint card say={<Phases of={r.phases} them={them} />}><Link href={href} tabIndex={-1} className="relative z-[1] flex min-w-0 items-center gap-1.5 text-[12px] text-ink-dim transition-colors duration-150 hover:text-ink-1 max-sm:hidden"><Diamond phase={now} /><span className="truncate">{now.name}</span></Link></Hint>
            ) : (
              <span className="truncate text-[12px] text-ink-dim max-sm:hidden">{rowLine(r)}</span>
            )}
          </span>
          <span className={cn("flex min-w-0", pad)}>
            {isOpen(r.step) && (
              <Cell name="Whose move is it?" keys="B" card say={<><p className="font-medium text-ink">{r.ball === "us" ? "It's our move" : `It's ${firstName(r.contact.name)}'s move`}</p>{last && <p className="mt-1">{last.text}, {agoLabel(last.whenIso, todayIso).toLowerCase()}</p>}{last?.quote && <p className="mt-1.5 line-clamp-3 text-faint">“{last.quote}”</p>}</>} options={movesOf(r)} {...menuOn(r.id, "move")}>
                <Side ball={r.ball} /><span className={cn("truncate", r.ball === "us" ? "text-ink-1" : "text-faint")}>{r.ball === "us" ? "Us" : firstName(r.contact.name)}</span>
              </Cell>
            )}
          </span>
          <span className={cn("flex", wide)}>
            {urgent && isOpen(r.step) && <Cell name="Urgency" keys="U" say={level === "normal" ? "Set urgency" : urgencyLabel[level]} options={urgencyOf(r)} {...menuOn(r.id, "urgency")}><Level of={level} quiet /></Cell>}
          </span>
          <span className={cn("flex", pad)}>
            <Cell name="Lead" keys="A" card={Boolean(lead)} say={lead ? <><p className="flex items-center gap-2 font-medium text-ink"><Avatar initials={lead.initials} />{lead.name}</p><p className="mt-1.5">Leads {theirs.length === 1 ? "this one" : `${theirs.length} projects`}</p><p className="line-clamp-2 text-faint">{theirs.map((x) => x.name).join(", ")}</p></> : "Give it a lead"} options={leadsOf(r)} {...menuOn(r.id, "lead")}>
              {lead ? <Avatar initials={lead.initials} /> : <Nobody />}
            </Cell>
          </span>
          <span className={cn("relative z-[1] w-fit text-[12px] tabular-nums", wide, late ? "text-state-attention" : "text-ink-2")}>
            {r.step !== "closed" && <Hint say={late ? `Was due ${shortDate(r.dueIso)}` : `Next date, ${shortDate(r.dueIso)}`}><span>{dueLabel(r.dueIso, todayIso)}</span></Hint>}
          </span>
          <span className={cn("relative z-[1] w-fit text-[12px] tabular-nums text-ink-2", widest)}>
            {r.launchIso && <Hint say={r.launched ? `Live since ${shortDate(r.launchIso)}` : `Goes live in ${daysBetween(todayIso, r.launchIso)} days${r.phases?.at(-1)?.wasIso ? `, agreed for ${shortDate(r.phases.at(-1)!.wasIso!)}` : ""}`}><span className={r.launched ? "text-ink-dim" : undefined}>{r.launched ? "Live" : shortDate(r.launchIso)}</span></Hint>}
          </span>
          <span className={cn("text-right text-[12px] tabular-nums", widest, r.valuePaise === null ? "text-ink-4" : "text-ink-2")}>{r.valuePaise === null ? "No price" : formatRupees(r.valuePaise)}</span>
          <span className={cn("flex min-w-0", wide)}>
            {r.said && (
              <Hint card={Boolean(r.said.body)} say={r.said.body ? <><p className="text-ink">{r.said.body}</p><p className="mt-1.5">{r.said.author}, {agoLabel(r.said.sinceIso, todayIso).toLowerCase()}</p></> : `Nobody has posted an update since ${shortDate(r.said.sinceIso)}`}>
                <Link href={sectionHref(r.id, "activity")} tabIndex={-1} className={cell}>{r.said.state === "ontrack" ? <span aria-hidden className="mx-1 size-1.5 rounded-full bg-ink-3" /> : <StatusGlyph state={r.said.state === "stale" ? "waiting" : r.said.state} />}<span className="truncate text-ink-1">{healthSays[r.said.state]}</span><span className="shrink-0 tabular-nums text-ink-dim">{age ? `${age}d` : "today"}</span></Link>
              </Hint>
            )}
          </span>
          <span className="flex min-w-0 max-md:justify-end">
            <Cell name="Status" keys="S" card={Boolean(r.phases)} say={r.phases ? <><p className="font-medium text-ink">{done} of {r.phases.length} phases approved</p>{now?.endIso && <p className="mt-0.5">{now.name} ends {shortDate(now.endIso)}{now.wasIso ? `, it was ${shortDate(now.wasIso)}` : ""}</p>}</> : "Change status"} options={statusOf(r)} {...menuOn(r.id, "status")}>
              <MorphGlyph state={stepGlyph[r.step]} /><span className="truncate text-ink-1">{stepWord(r)}</span>
              {r.phases && <span aria-hidden className="flex gap-0.5 max-md:hidden">{r.phases.map((p) => <i key={p.id} className={cn("h-[3px] w-2 rounded-full", p.state === "done" ? "bg-ink" : p.state === "now" ? "bg-ink-3" : "bg-ink-4/50")} />)}</span>}
            </Cell>
          </span>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Positioner {...pfPortal}>
            <ContextMenu.Popup className="pf-pop pop pop-menu w-[220px]">
              <Sub glyph={<StatusGlyph state={rowGlyph(r)} />} label="Status" keys="S" options={statusOf(r)} />
              {urgent && isOpen(r.step) && <Sub glyph={<Level of={level} />} label="Urgency" keys="U" options={urgencyOf(r)} />}
              <Sub glyph={lead ? <Avatar initials={lead.initials} /> : <Nobody />} label="Lead" keys="A" options={leadsOf(r)} />
              {isOpen(r.step) && <Sub glyph={<Side ball={r.ball} />} label="Whose move" keys="B" options={movesOf(r)} />}
              <div className="h-2" />
              <ContextMenu.Item className="menu-item" onClick={() => router.push(href)}><span className="grow">Open</span><Kbd k="↵" /></ContextMenu.Item>
              <ContextMenu.Item className="menu-item" onClick={() => router.push(sectionHref(r.id, "contract"))}><span className="grow">Open contract</span></ContextMenu.Item>
              <ContextMenu.Item className="menu-item" onClick={() => void navigator.clipboard.writeText(new URL(href, location.origin).href).then(() => toast("Link copied", { about: r.name }))}><span className="grow">Copy link</span></ContextMenu.Item>
              {r.step === "closed" && mayEdit && (<><div className="h-2" /><ContextMenu.Item className="menu-item" onClick={() => edit(r, { kind: "delete" })}><span className="grow">Delete</span></ContextMenu.Item></>)}
            </ContextMenu.Popup>
          </ContextMenu.Positioner>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    );
  };

  return (
    <section className="pf-page" data-noir aria-label="Projects">
      <header className="pf-head">
        <h1>Projects</h1>
        <LinkTabs label="Views" active={view} tabs={[...views.map((v) => ({ id: v.id as string, label: v.label as string, href: v.id === "all" ? "/admin/projects" : `/admin/projects?view=${v.id}` })), ...(deleted ? [{ id: "deleted", label: `Deleted ${deleted}`, href: "/admin/projects?view=deleted" }] : [])]} />
        <span className="pf-grow" />
        <label className="flex h-7 w-[180px] items-center gap-2 rounded-md px-2 text-faint transition-colors duration-150 focus-within:bg-raised hover:bg-raised max-md:hidden">
          <Icon name="search" />
          <span className="sr-only">Find a project</span>
          <input
            ref={box}
            value={find}
            onChange={(e) => { setFind(e.target.value); setAt(e.target.value ? 0 : -1); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && rows[Math.max(0, at)]) router.push(sectionHref(rows[Math.max(0, at)]!.id, "overview"));
              else if (e.key === "ArrowDown") go(at + 1);
              else if (e.key === "ArrowUp") go(at - 1);
              else if (e.key === "Escape") { setFind(""); setAt(-1); box.current?.blur(); }
              else return;
              e.preventDefault();
            }}
            placeholder="Find"
            className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none! placeholder:text-faint"
          />
          {!find && <Kbd k="/" />}
        </label>
        <Popover.Root>
          <Popover.Trigger aria-label="Display options" className="relative grid size-7 place-items-center rounded-md text-ink-2 transition-colors duration-150 hover:bg-raised hover:duration-0 data-[popup-open]:bg-raised">
            <Icon name="display" />
            {changed && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-state-attention" />}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
              <Popover.Popup className="pf-pop pop w-[280px] rounded-[10px] p-3 text-[13px] text-ink-2">
                <div className="flex h-8 items-center justify-between">Group by<Choice value={group} label={groups.find((g) => g.value === group)!.label} name="Group by" closeOnPick options={urgent ? groups : groups.filter((g) => g.value !== "urgency")} onChange={(v) => setGroup(v as Group)} /></div>
                <div className="flex h-8 items-center justify-between">Order by<Choice value={order} label={orders.find((o) => o.value === order)!.label} name="Order by" closeOnPick options={urgent ? orders : orders.filter((o) => o.value !== "urgency")} onChange={(v) => setOrder(v as Order)} /></div>
                <div className="flex h-8 items-center justify-between">Closed projects<Toggle label="Closed projects" on={closed} onChange={setClosed} /></div>
                {changed && <button type="button" onClick={() => { setGroup("none"); setOrder("activity"); setClosed(false); }} className="mt-1 h-7 text-faint hover:text-ink">Reset</button>}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
        {mayEdit && <span className="max-md:hidden"><ButtonLink href="/admin/pipeline?new=1">New project</ButtonLink></span>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-20">
        <div className={cn("sticky top-0 z-[2] grid h-9 items-center gap-x-4 bg-surface px-3 text-[12px] text-ink-dim", columns)}>
          <span className="pl-[26px]">Name</span><span className={pad}>Waiting on</span><span className={cn("whitespace-nowrap", wide)}>{urgent && "Urgency"}</span><span className={pad}>Lead</span><span className={wide}>Next date</span><span className={widest}>Launch</span><span className={cn("text-right", widest)}>Value</span><span className={wide}>Health</span><span className="max-md:hidden">Status</span>
        </div>
        <div ref={list} className="relative isolate [&>.pf-cursor]:inset-x-0! [&>.pf-cursor]:rounded-lg!">
          <Cursor at={here ? `[data-row-id="${here.id}"]` : null} shape={shape} />
          {rows.length === 0 && <p className="px-3 py-16 text-center text-[13px] text-faint">{words ? `Nothing matches "${find.trim()}".` : view === "needs-us" ? "Nothing needs us." : view === "waiting" ? "Nothing is waiting on a client." : "No open projects."}</p>}
          {sets.map((g) => (
            <div key={g.key} data-group-key={g.key} role="group" aria-label={g.label || "Projects"}>
              {g.label && <p className="mt-2 flex h-9 items-center gap-2.5 rounded-lg bg-overlay px-3 text-[13px] font-medium text-ink-1">{g.lead}{g.label}<span className="font-normal text-faint">{g.rows.length}</span></p>}
              {g.rows.map(line)}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
