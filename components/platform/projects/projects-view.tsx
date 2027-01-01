"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { eraseProjectsAction } from "@/app/(platform)/admin/projects/actions";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { Cursor } from "@/components/platform/cursor";
import { FormDialog } from "@/components/platform/form-dialog";
import { IconPicker } from "@/components/platform/icon-picker";
import { toast } from "@/components/platform/toast";
import { companyDomain } from "@/content/contact";
import { Avatar, Kbd, ProjectIcon } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { useKey } from "@/components/platform/use-key";
import { LinkTabs } from "@/components/platform/view-tabs";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid, owed } from "@/lib/invoices/status";
import { agoLabel, daysBetween, dueLabel, formatRupees } from "@/lib/platform/format";
import { inView, isOpen, rowGlyph, rowLine, views, type PipelineData, type PipelineRow, type ViewId } from "@/lib/platform/pipeline";
import { sectionHref } from "@/lib/platform/project";
import { cn } from "@/lib/utils";
import { None, Panel } from "./panel";
import { usePick } from "./project-shell";
import { StatusMenu } from "./status-menu";

/** Nothing here changes by itself: every change on this page is one just made on it. */
const ours = () => true;

/** Every project: search, whose move it is, and one row each that says what it is, what last happened and where it stands. */
export function ProjectsView({ data, deleted, invoices, view }: { data: PipelineData; /** what the crew deleted, out of every other list */ deleted: PipelineRow[]; invoices: InvoiceRecord[]; view: ViewId | "deleted" }) {
  const { crew, todayIso, live } = data;
  const [picked, setPicked] = useState<ReadonlyMap<string, PipelineRow>>(new Map());
  const pick = usePick(todayIso, live, [...data.rows, ...deleted], (row) => setPicked((m) => new Map(m).set(row.id, row)));
  const [find, setFind] = useState("");
  const [at, setAt] = useState(-1);
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const router = useRouter();

  const mayEdit = useMay("projects");
  const mayErase = useMay("people");
  const [erasing, setErasing] = useState<readonly PipelineRow[] | null>(null);
  const [erased, setErased] = useState<ReadonlySet<string>>(new Set());
  const every = useMemo(() => [...data.rows, ...deleted].map((r) => (picked.get(r.id)?.rev === r.rev ? (picked.get(r.id) ?? r) : r)).filter((r) => !erased.has(r.id)).sort((a, b) => b.activityIso.localeCompare(a.activityIso)), [data.rows, deleted, picked, erased]);
  const all = every.filter((r) => !r.deletedIso);
  const bin = every.filter((r) => r.deletedIso);
  const words = find.trim().toLowerCase();
  const found = (view === "deleted" ? bin : all).filter((r) => !words || [r.name, r.contact.name, rowLine(r)].some((t) => t.toLowerCase().includes(words)));
  // a closed project is nobody's move, and a paused one waits on neither side
  const current = all.filter((r) => isOpen(r.step));
  const closed = view === "all" ? found.filter((r) => r.step === "closed") : [];
  const [showClosed, setShowClosed] = useState(false);
  const unfolded = showClosed || words !== "";
  const rows = [...found.filter((r) => (view === "deleted" ? true : view === "all" ? r.step !== "closed" : isOpen(r.step) && inView(r, view))), ...(unfolded ? closed : [])];
  const needsUs = all.filter((r) => r.ball === "us" && r.step !== "closed" && r.step !== "paused").sort((a, b) => a.dueIso.localeCompare(b.dueIso));
  const unpaid = invoices.filter((i) => isUnpaid(i.state));

  // a search or another view is a different list; anything else that changes it travels
  const shape = `${view} ${words}`;
  useRowMotion(list, rows, shape, ours);

  const go = (to: number) => {
    const i = Math.max(0, Math.min(rows.length - 1, to));
    setAt(i);
    list.current?.children[i]?.scrollIntoView({ block: "nearest" });
  };
  const open = (r: PipelineRow | undefined) => r && !r.deletedIso && router.push(sectionHref(r.id, "overview"));
  useKey("slash", (e) => {
    e.preventDefault();
    box.current?.focus();
  }, []);
  useKey("j,down", (e) => { e.preventDefault(); go(at + 1); }, [at, rows.length]);
  useKey("k,up", (e) => { e.preventDefault(); go(at - 1); }, [at, rows.length]);
  useKey("enter", (e) => {
    if ((e.target as HTMLElement).closest("a,button")) return;
    open(rows[at]);
  }, [at, rows]);

  return (
    <section className="pf-page" data-noir aria-label="Projects">
      <header className="pf-head">
        <h1>Projects</h1>
        <LinkTabs label="Views" active={view} tabs={[...views.map((v) => ({ id: v.id as string, label: v.label as string, href: v.id === "all" ? "/admin/projects" : `/admin/projects?view=${v.id}` })), ...(bin.length || view === "deleted" ? [{ id: "deleted", label: bin.length ? `Deleted ${bin.length}` : "Deleted", href: "/admin/projects?view=deleted" }] : [])]} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto grid max-w-[1240px] gap-2.5 px-6 pb-20 pt-3 max-md:px-4">
          {view !== "deleted" && current.length + unpaid.length > 0 && <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Panel title="Needs us" note={needsUs.length || undefined} className="col-span-2">
              {needsUs.length === 0 && <None>{current.length ? "Nothing. Every open project is with its client." : "Nothing is open."}</None>}
              <ul className="-mx-2 -mb-2 grid sm:grid-cols-2 sm:gap-x-4">
                {needsUs.slice(0, 6).map((r) => (
                  <li key={r.id}>
                    <Link href={sectionHref(r.id, "overview")} className="flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors duration-150 hover:bg-raised hover:duration-0">
                      <StatusGlyph state={rowGlyph(r)} />
                      <span className="truncate text-ink-1">{r.name}</span>
                      <span className={cn("ml-auto shrink-0", r.dueIso < todayIso ? "text-state-attention" : "text-faint")}>{dueLabel(r.dueIso, todayIso)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
            {unpaid.length > 0 && (
              <Panel title="Owed to us" href="/admin/invoices">
                <p className="mt-auto text-[26px] font-semibold leading-none tracking-[-0.045em] tabular-nums text-ink">{formatRupees(unpaid.reduce((n, i) => n + owed(i), 0))}</p>
                <ul className="mt-2 grid gap-1.5 text-[13px]">
                  {unpaid.slice(0, 3).map((i) => {
                    const late = i.dueIso ? daysBetween(i.dueIso, todayIso) : 0;
                    return (
                      <li key={i.id} className="flex justify-between gap-3">
                        <span className="truncate text-ink-1">{i.project.clientName}</span>
                        <span className="shrink-0 text-faint">{late > 0 ? `${late} ${late === 1 ? "day" : "days"} late` : i.dueIso && `due ${dueLabel(i.dueIso, todayIso).toLowerCase()}`}</span>
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            )}
            <Panel title="Open" note={current.length} className={cn("max-lg:last:odd:col-span-2", !unpaid.length && "lg:col-span-2")}>
              <ul className="mt-auto flex flex-wrap gap-1.5" aria-hidden>
                {current.map((r) => (
                  <li key={r.id}>
                    <ProjectIcon src={r.favicon} size="lg" />
                  </li>
                ))}
              </ul>
            </Panel>
          </div>}

          <label className="flex h-10 items-center gap-2.5 rounded-xl bg-overlay px-3.5 text-faint transition-colors duration-150 focus-within:bg-raised">
            <svg viewBox="0 0 24 24" className="size-4 shrink-0 fill-none stroke-current stroke-2" aria-hidden>
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4 4" />
            </svg>
            <span className="sr-only">Search projects</span>
            <input
              ref={box}
              value={find}
              onChange={(e) => {
                setFind(e.target.value);
                setAt(e.target.value ? 0 : -1);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") open(rows[Math.max(0, at)]);
                else if (e.key === "ArrowDown") go(at + 1);
                else if (e.key === "ArrowUp") go(at - 1);
                else if (e.key === "Escape") {
                  setFind("");
                  setAt(-1);
                  box.current?.blur();
                } else return;
                e.preventDefault();
              }}
              placeholder="Search projects"
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint"
            />
            <Kbd k="/" />
          </label>

          <div className="relative isolate min-w-0 rounded-2xl bg-overlay p-1.5 [&>.pf-cursor]:inset-x-1.5! [&>.pf-cursor]:rounded-xl!">
            <Cursor at={rows[at] ? `[data-row-id="${rows[at].id}"]` : null} shape={shape} />
            {rows.length === 0 && <p className="px-3 py-10 text-center text-[13px] text-faint">{words ? `Nothing matches "${find.trim()}".` : view === "deleted" ? "Nothing is deleted." : view === "needs-us" ? "Nothing needs us." : view === "waiting" ? "Nothing is waiting on a client." : "No open projects."}</p>}
            <ul ref={list}>
              {rows.map((r, i) => {
                const owner = crew.find((c) => c.id === r.ownerId);
                const last = r.activity[0];
                return (
                  <li key={r.id} data-row-id={r.id} onPointerMove={() => at !== i && at >= 0 && setAt(-1)} className="group relative grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl px-3 py-3 transition-colors duration-150 hover:bg-raised hover:duration-0">
                    <span className="relative z-[1] flex">
                      {r.deletedIso ? <ProjectIcon src={r.favicon} size="lg" /> : <IconPicker key={r.favicon} projectId={r.id} name={r.name} src={r.favicon} source={r.iconSource ?? null} domain={r.contact.email ? companyDomain(r.contact.email) : null} live={live} size="lg" onLocal={live ? undefined : (favicon) => setPicked((p) => new Map(p).set(r.id, { ...r, favicon }))} />}
                    </span>
                    <span className="min-w-0">
                      {r.deletedIso ? (
                        <span className="block truncate text-[14px] font-medium leading-5 text-ink-1">{r.name}</span>
                      ) : (
                        <Link href={sectionHref(r.id, "overview")} className="block truncate text-[14px] font-medium leading-5 text-ink after:absolute after:inset-0 after:rounded-lg">
                          {r.name}
                        </Link>
                      )}
                      <span className="block truncate text-[13px] leading-5 text-faint">{rowLine(r)}</span>
                    </span>
                    <span className="relative z-[1] flex items-center gap-2">
                      {r.deletedIso ? (
                        <>
                          {mayEdit && <Button onClick={() => pick(r, { kind: "edit", change: { kind: "restore" } })}>Restore</Button>}
                          {mayErase && <Button tone="ghost" onClick={() => setErasing([r])}>Erase</Button>}
                        </>
                      ) : (
                        <>
                          {r.step === "closed" && mayEdit && (
                            <span className="transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100 md:opacity-0">
                              <Button tone="ghost" aria-label={`Delete ${r.name}`} onClick={() => pick(r, { kind: "edit", change: { kind: "delete" } })}>Delete</Button>
                            </span>
                          )}
                          <StatusMenu row={r} onPick={(d) => pick(r, d)} quiet />
                        </>
                      )}
                    </span>
                    {last && (
                      <span className="col-start-2 col-end-4 flex min-w-0 items-center gap-2 text-[13px] text-ink-2">
                        <span className="truncate">{last.text}</span>
                        <span className="shrink-0 text-faint">{agoLabel(last.whenIso, todayIso)}</span>
                        {owner && (
                          <span className="ml-auto flex shrink-0 items-center gap-2 pl-3 pr-2 text-faint max-sm:hidden">
                            <Avatar initials={owner.initials} />
                            {owner.name}
                          </span>
                        )}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {view === "deleted" && bin.length > 1 && mayErase && !words && (
              <button type="button" onClick={() => setErasing(bin)} className="flex h-10 w-full items-center rounded-xl px-3 text-left text-[13px] text-faint transition-colors duration-150 hover:bg-raised hover:text-ink hover:duration-0">
                Erase all {bin.length} for good
              </button>
            )}
            {closed.length > 0 && !words && (
              <button type="button" aria-expanded={showClosed} onClick={() => setShowClosed(!showClosed)} className="flex h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-[13px] text-faint transition-colors duration-150 hover:bg-raised hover:text-ink hover:duration-0">
                {showClosed ? "Hide closed" : `Show ${closed.length} closed`}
              </button>
            )}
          </div>
        </div>
      </div>
      <Erase
        rows={erasing}
        live={live}
        onClose={() => setErasing(null)}
        onErased={(ids, why) => {
          if (!live) setErased((was) => new Set([...was, ...ids]));
          toast(why ? `${ids.length} erased. One stayed: ${why}` : ids.length === 1 ? "Erased" : `${ids.length} erased`);
        }}
      />
    </section>
  );
}

/** The one thing here that can't be undone, so it says what goes and asks. */
function Erase({ rows, live, onClose, onErased }: { rows: readonly PipelineRow[] | null; live: boolean; onClose: () => void; onErased: (ids: string[], why: string | null) => void }) {
  const [shown, setShown] = useState(rows);
  if (rows && rows !== shown) setShown(rows);
  const [error, setError] = useState<string | null>(null);
  const list = shown ?? [];
  return (
    <FormDialog
      title={list.length === 1 ? `Erase ${list[0]!.name} for good?` : `Erase ${list.length} projects for good?`}
      open={rows !== null}
      onOpenChange={(o) => !o && onClose()}
      submit={list.length === 1 ? "Erase it" : `Erase all ${list.length}`}
      error={error}
      onError={setError}
      foot="This can't be undone."
      onSubmit={async () => (live ? eraseProjectsAction(list.map((r) => r.id)) : { ok: true as const, erased: list.map((r) => r.id), why: null })}
      onSaved={(r) => onErased(r.erased, r.why)}
    >
      <div className="col-span-full text-[13px] leading-5 text-ink-2">
        {list.length > 1 && <p className="mb-3 max-h-40 overflow-y-auto font-medium text-ink">{list.map((r) => r.name).join(", ")}</p>}
        <p className="text-pretty">{list.length === 1 ? "Its" : "Their"} requests, messages, notes, proposals, signatures and draft invoices go too, and a client we have nothing else with. Issued invoices can&apos;t be erased.</p>
      </div>
    </FormDialog>
  );
}
