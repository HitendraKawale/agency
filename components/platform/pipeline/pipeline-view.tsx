"use client";

import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { Amount } from "@/components/platform/amount";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { shareAction } from "@/components/platform/client-share";
import { ContactForm } from "@/components/platform/contact-form";
import { Icon } from "@/components/platform/icon";
import { MorphSheet } from "@/components/platform/morph-sheet";
import { NewRequest } from "@/components/platform/new-request";
import { Avatar, StateNotice } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { SidePanel } from "@/components/platform/side-panel";
import { toast } from "@/components/platform/toast";
import { useIsPhone, useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { LinkTabs } from "@/components/platform/view-tabs";
import type { Command } from "@/lib/platform/commands";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { applyToRow, stepActions, type ProjectChange } from "@/lib/projects/change";
import { toggleFavorite, useFavorites } from "@/lib/platform/favorites";
import { onInteractive } from "@/lib/platform/keys";
import { table } from "@/lib/platform/motion";
import { buildGroups, subGroups, views, visibleOrder, type Group, type PipelineData, type PipelineRow, type ViewId } from "@/lib/platform/pipeline";
import { DisplayOptions } from "./display-options";
import { OwnerPicker } from "./owner-picker";
import { Peek } from "./peek";
import { PipelineListRow } from "./row";
import { useDisplay } from "./use-display";
import { useEdits, type Edit } from "./use-edits";
import { Cursor } from "@/components/platform/cursor";
import { useRowMotion } from "./use-list-motion";
import { usePresence } from "./use-presence";

/** What the toast says an edit did. */
function said(change: ProjectChange, crew: PipelineData["crew"]): string {
  switch (change.kind) {
    case "owner":
      return change.ownerId ? `Owner set to ${crew.find((c) => c.id === change.ownerId)?.name ?? "someone"}` : "No owner";
    case "ball":
      return change.ball === "us" ? "Needs us" : "Waiting on client";
    case "pause":
      return "Paused";
    case "close":
      return "Closed";
    case "reopen":
      return "Reopened";
    case "share":
      return "Shared with the client";
    case "unshare":
      return "No longer shared";
  }
}

/** The change that puts a row back, or null when one edit can't (a closed project that was paused, a share). */
function undoOf(row: PipelineRow, change: ProjectChange): ProjectChange | null {
  if (change.kind === "owner") return row.ownerId === change.ownerId ? null : { kind: "owner", ownerId: row.ownerId };
  if (change.kind === "ball") return row.ball === change.ball ? null : { kind: "ball", ball: row.ball };
  if (change.kind === "pause" || change.kind === "close") return row.step === "paused" || row.step === "closed" ? null : { kind: "reopen" };
  return null;
}

const actionLabel = { pause: "Pause", close: "Close", reopen: "Reopen" } as const;

/**
 * A2 Pipeline. Projects grouped by their computed step, with totals in the group headers. The keyboard
 * moves a cursor (J and K), selects (X), peeks (Space), opens (Enter), pins a favorite (F) and opens
 * Display options (Shift V). On Postgres (`data.live`) it also edits: I takes the project, A sets its owner,
 * B switches whose move it is, and pause, close, reopen and sharing with the client are in the peek and Cmd K. Each acts on the
 * selection when there is one. A change shows at once; if the server refuses it, it rolls back with a toast.
 * C files a new request, and a project's contact is edited from the peek or Cmd K.
 * Filters live in the URL; display choices are kept per person. `initialNew` (from ?new=1, the command menu's New
 * request on other pages) opens on that form. `initialPeek` (from ?peek=) opens on one
 * project, for links from the Inbox. `me` is the signed-in crew member's id.
 */
export function PipelineView({ data: served, view, initialPeek, initialNew = false, me }: { data: PipelineData; view: ViewId; initialPeek?: string; initialNew?: boolean; me: string }) {
  const mayEdit = useMay("projects");
  const mayShare = useMay("clients");
  const mayPrice = useMay("money");
  const router = useRouter();
  const [display, updateDisplay, resetDisplay] = useDisplay();
  const favorites = useFavorites();
  // the rows with any change still on its way to the server already applied
  const [rows, applyChange] = useOptimistic(served.rows, (rows, { ids, change }: { ids: readonly string[]; change: ProjectChange }) =>
    rows.map((r) => (ids.includes(r.id) ? applyToRow(r, change, served.todayIso) : r)),
  );
  const data = useMemo(() => ({ ...served, rows }), [served, rows]);
  const groups = useMemo(() => buildGroups(data, view, display), [data, view, display]);
  const order = useMemo(() => visibleOrder(groups), [groups]);
  const crewById = useMemo(() => new Map(data.crew.map((c) => [c.id, c])), [data.crew]);

  const [focusId, setFocusId] = useState<string | null>(initialPeek ?? null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [peekOpen, setPeekOpen] = useState(initialPeek !== undefined);
  const [displayOpen, setDisplayOpen] = useState(false);
  const openedByKey = useRef(false);
  const [favoriteFlash, setFavoriteFlash] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  const focusedRow: PipelineRow | undefined = order.find((r) => r.id === focusId);
  const selectedRows = order.filter((r) => selected.has(r.id));
  /** what an edit applies to: the selection, or the row under the cursor */
  const targets = useMemo(() => (selectedRows.length > 0 ? selectedRows : focusedRow ? [focusedRow] : []), [selectedRows, focusedRow]);

  const [, startTransition] = useTransition();
  const { send, isMine } = useEdits(served.rows);
  /** Show every edit at once, send them, then say what happened. */
  const apply = useCallback(
    (edits: Edit[], after?: () => void) => {
      startTransition(async () => {
        for (const { row, change } of edits) applyChange({ ids: [row.id], change });
        const results = await Promise.all(edits.map(send));
        const failed = results.find((r) => !r.ok);
        if (failed && !failed.ok) toast(failed.message);
        else after?.();
      });
    },
    [applyChange, send],
  );
  const edit = useCallback(
    (on: readonly PipelineRow[], change: ProjectChange) => {
      const edits = on.filter((r) => r.rev !== undefined).map((row) => ({ row, change }));
      if (!data.live || !(change.kind === "share" || change.kind === "unshare" ? mayShare : mayEdit) || edits.length === 0) return;
      const undo = edits.flatMap(({ row }) => {
        const back = undoOf(row, change);
        return back ? [{ row, change: back }] : [];
      });
      const about = edits.length === 1 ? edits[0]?.row.name : `${edits.length} projects`;
      apply(edits, () => toast(said(change, data.crew), { about, undo: undo.length ? () => apply(undo) : undefined }));
    },
    [data.live, data.crew, apply, mayEdit, mayShare],
  );

  // what the others changed arrives while you look
  useRefresh(data.live);

  // Set owner (A): opens beside the focused row, or beside the peek's Owner row when that opened it
  const [ownerPicker, setOwnerPicker] = useState<{ on: PipelineRow[]; anchor: Element | null } | null>(null);
  const openOwnerPicker = useCallback(
    (anchor?: Element | null) => {
      if (!data.live || !mayEdit || targets.length === 0) return;
      const at = anchor ?? scroller.current?.querySelector(`[data-row-id="${CSS.escape(targets[0]?.id ?? "")}"] .lrr`) ?? null;
      setOwnerPicker({ on: targets, anchor: at });
    },
    [data.live, targets, mayEdit],
  );
  const takeIt = useCallback(() => edit(targets, { kind: "owner", ownerId: me }), [edit, targets, me]);
  const switchBall = useCallback(() => {
    const first = targets[0];
    if (first) edit(targets, { kind: "ball", ball: first.ball === "us" ? "client" : "us" });
  }, [edit, targets]);

  // New request (C), and the contact of the project it was opened on; both are forms over the page
  const [adding, setAdding] = useState(initialNew && data.live && mayEdit);
  const openNew = (open: boolean) => {
    setAdding(open);
    // so a reload after closing it doesn't open it again
    if (!open && initialNew) window.history.replaceState(null, "", "/admin/pipeline");
  };
  const onAdded = (id: string) => {
    if (!data.rows.some((r) => r.id === id) && view === "waiting") router.push("/admin/pipeline");
    setFocusId(id);
    setPeekOpen(true);
  };
  const [contact, setContact] = useState<{ row: PipelineRow; open: boolean; key: number } | null>(null);
  const editContactOf = (row: PipelineRow) => setContact((c) => ({ row, open: true, key: (c?.key ?? 0) + 1 }));

  // beside the list on a desktop; on a phone the row you press grows into it
  const phone = useIsPhone();
  const peekWanted = peekOpen && focusedRow !== undefined;
  const shape = `${view} ${JSON.stringify(display)}`;
  useRowMotion(scroller, order, shape, isMine);
  const rowElement = useCallback(() => (focusId ? (scroller.current?.querySelector(`[data-row-id="${CSS.escape(focusId)}"]`) ?? null) : null), [focusId]);
  const closePeek = useCallback(() => setPeekOpen(false), []);
  const bulk = usePresence(selectedRows.length > 0, table.overlayOpen);

  // both keep their last content for the length of their exit, so the peek and the bar fade out with what they showed
  const [peekRow, setPeekRow] = useState<PipelineRow | undefined>(undefined);
  // by id: an edit on its way makes new row objects every render, and the peek reads the current row from `rows`
  if (focusedRow && focusedRow.id !== peekRow?.id) setPeekRow(focusedRow);
  /** the peeked project as it is now, edits included; the snapshot only while it fades out of a view */
  const peekShown = peekRow && (rows.find((r) => r.id === peekRow.id) ?? peekRow);
  const [bulkFigures, setBulkFigures] = useState<{ count: number; paise: number | null }>({ count: 0, paise: null });
  if (selectedRows.length > 0) {
    const priced = selectedRows.filter((r) => r.valuePaise !== null);
    const paise = priced.length ? priced.reduce((n, r) => n + (r.valuePaise ?? 0), 0) : null;
    if (bulkFigures.count !== selectedRows.length || bulkFigures.paise !== paise) setBulkFigures({ count: selectedRows.length, paise });
  }

  const move = useCallback(
    (delta: 1 | -1) => {
      if (order.length === 0) return;
      const at = order.findIndex((r) => r.id === focusId);
      const next = at === -1 ? (delta === 1 ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, at + delta));
      setFocusId(order[next]?.id ?? null);
    },
    [order, focusId],
  );

  // keep the cursor in view; sticky group headers are accounted for by scroll-margin on the rows
  useEffect(() => {
    if (focusId) scroller.current?.querySelector(`[data-row-id="${CSS.escape(focusId)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);

  const open = useCallback((id: string) => router.push(`/admin/clients/${id}`), [router]);
  const pin = useCallback(
    (row: PipelineRow) => {
      toggleFavorite({ id: row.id, name: row.name, favicon: row.favicon });
      setFavoriteFlash((n) => n + 1);
    },
    [],
  );
  const toggleSelected = useCallback((id: string) => {
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const on = !displayOpen && ownerPicker === null;
  const canEdit = on && data.live && mayEdit;
  useKey("i", takeIt, [takeIt], canEdit);
  useKey(
    "a",
    (e) => {
      e.preventDefault();
      openOwnerPicker();
    },
    [openOwnerPicker],
    canEdit,
  );
  useKey("b", switchBall, [switchBall], canEdit);
  useKey(
    "c",
    (e) => {
      // the key that opens the form must not land in it
      e.preventDefault();
      setAdding(true);
    },
    [],
    canEdit,
  );

  // Cmd K: New request, and the same edits for the selection or the focused project
  const pageCommands = useMemo(() => {
    if (!data.live || !(mayEdit || mayShare)) return null;
    const add: Command = { id: "page-new", group: "Pipeline", label: "New request", keywords: "client lead call referral", lead: { kind: "icon", name: "plus" }, keys: ["C"], run: { kind: "page", id: "new" } };
    const hides = ["new-request"];
    if (targets.length === 0) return mayEdit ? { group: "Pipeline", commands: [add], hides } : null;
    const group = targets.length > 1 ? `${targets.length} projects` : (targets[0]?.name ?? "");
    const first = targets[0];
    const commands: Command[] = [];
    if (mayEdit && targets.some((r) => r.ownerId !== me)) commands.push({ id: "page-take", group, label: "Take it", lead: { kind: "icon", name: "user" }, keys: ["I"], run: { kind: "page", id: "take" } });
    if (mayEdit) commands.push({ id: "page-owner", group, label: "Set owner", lead: { kind: "icon", name: "user" }, keys: ["A"], run: { kind: "page", id: "owner" } });
    if (first && mayEdit)
      commands.push({
        id: "page-ball",
        group,
        label: first.ball === "us" ? "Mark as waiting on client" : "Mark as needing us",
        lead: { kind: "icon", name: "arrow" },
        keys: ["B"],
        run: { kind: "page", id: "ball" },
      });
    const allowed = first && mayEdit ? stepActions(first.step) : [];
    for (const a of allowed) commands.push({ id: `page-${a}`, group, label: actionLabel[a], lead: { kind: "glyph", state: a === "pause" ? "paused" : a === "close" ? "closed" : "request" }, run: { kind: "page", id: a } });
    const share = first && mayShare ? shareAction(first) : null;
    if (share) commands.push({ id: `page-${share.kind}`, group, label: share.label, lead: { kind: "icon", name: "user" }, run: { kind: "page", id: share.kind } });
    if (mayEdit && targets.length === 1) commands.push({ id: "page-contact", group, label: "Edit contact", lead: { kind: "icon", name: "mail" }, run: { kind: "page", id: "contact" } });
    return { group, commands: mayEdit ? [...commands, add] : commands, hides };
  }, [data.live, targets, me, mayEdit, mayShare]);
  useRegisterPageCommands(pageCommands, (id) => {
    if (id === "new") setAdding(true);
    else if (id === "contact" && targets[0]) editContactOf(targets[0]);
    else if (id === "take") takeIt();
    else if (id === "owner") openOwnerPicker();
    else if (id === "ball") switchBall();
    else if (id === "pause" || id === "close" || id === "reopen" || id === "share" || id === "unshare") edit(targets, { kind: id });
  });
  useKey(
    "j, down",
    (e) => {
      e.preventDefault();
      move(1);
    },
    [move],
    on,
  );
  useKey(
    "k, up",
    (e) => {
      e.preventDefault();
      move(-1);
    },
    [move],
    on,
  );
  useKey(
    "x",
    () => {
      if (focusId) toggleSelected(focusId);
    },
    [focusId, toggleSelected],
    on,
  );
  useKey(
    "space",
    (e) => {
      if (onInteractive()) return;
      e.preventDefault();
      if (focusId) {
        setPeekOpen((o) => !o);
      } else if (order[0]) {
        setFocusId(order[0].id);
        setPeekOpen(true);
      }
    },
    [focusId, order],
    on,
  );
  useKey(
    "enter",
    () => {
      if (!onInteractive() && focusId) open(focusId);
    },
    [focusId, open],
    on,
  );
  useKey(
    "escape",
    () => {
      if (peekOpen) setPeekOpen(false);
      else if (selected.size) setSelected(new Set());
    },
    [peekOpen, selected],
    on,
  );
  useKey(
    "shift+v",
    (e) => {
      e.preventDefault();
      openedByKey.current = true;
      setDisplayOpen(true);
    },
    [],
  );
  useKey(
    "f",
    () => {
      if (focusedRow) pin(focusedRow);
    },
    [focusedRow, pin],
    on,
  );

  const onPick = useCallback(
    (id: string, e: React.MouseEvent) => {
      setFocusId(id);
      if (e.metaKey || e.ctrlKey) toggleSelected(id);
      else setPeekOpen(true);
    },
    [toggleSelected],
  );

  const peekProps = (row: PipelineRow) => ({
    row,
    me,
    editable: data.live && row.rev !== undefined && mayEdit,
    sharable: data.live && row.rev !== undefined && mayShare,
    priced: mayPrice,
    onEdit: (change: ProjectChange) => edit([row], change),
    onSetOwner: (anchor: Element) => setOwnerPicker({ on: [row], anchor }),
    onEditContact: () => editContactOf(row),
    owner: row.ownerId ? crewById.get(row.ownerId) : undefined,
    todayIso: data.todayIso,
    favorite: favorites.some((f) => f.id === row.id),
    favoriteFlash,
    onToggleFavorite: () => pin(row),
    onClose: closePeek,
  });

  return (
    <>
      <section className="pf-page" aria-label="Pipeline">
        <header className="pf-head">
          <h1>Pipeline</h1>
          <LinkTabs
            label="Views"
            active={view}
            tabs={views.map((v) => ({ id: v.id, label: v.label, href: v.id === "all" ? "/admin/pipeline" : `/admin/pipeline?view=${v.id}` }))}
          />
          <span className="pf-grow" />
          <DisplayOptions
            display={display}
            open={displayOpen}
            onOpenChange={(o) => {
              if (o) openedByKey.current = false;
              setDisplayOpen(o);
            }}
            onChange={updateDisplay}
            onReset={resetDisplay}
            openedByKey={openedByKey}
          />
          {data.live && mayEdit && (
            <Button tone="primary" hint="C" onClick={() => setAdding(true)} aria-keyshortcuts="C" aria-label="New request" data-head-action>
              New<span className="pf-wide"> request</span>
            </Button>
          )}
        </header>

        <div className="pf-scroll" ref={scroller} role="listbox" aria-label="Projects" aria-multiselectable>
          <Cursor at={focusId ? `[data-row-id="${focusId}"]` : null} shape={shape} />
          {data.live && rows.length === 0 ? (
            <div className="pf-notice">
              <StateNotice
                lead={<Icon name="pipeline" />}
                title="No requests yet"
                body="Requests from the contact form show up here on their own. Add one yourself when a client calls."
                action={
                  <Button tone="primary" hint="C" onClick={() => setAdding(true)}>
                    New request
                  </Button>
                }
              />
            </div>
          ) : groups.length === 0 ? (
            <div className="pf-empty">
              <p>No projects in this view.</p>
              <p style={{ marginTop: 12 }}>
                <Button onClick={() => router.push("/admin/pipeline")}>Show all projects</Button>
              </p>
            </div>
          ) : (
            groups.map((g) => (
              <GroupBlock
                key={g.key}
                group={g}
                display={display}
                data={data}
                crewById={crewById}
                focusId={focusId}
                selected={selected}
                onPick={onPick}
                onOpen={open}
              />
            ))
          )}
        </div>

        {bulk.mounted && (
          <div className="pf-bulk" data-open={bulk.shown && selectedRows.length > 0 ? "true" : "false"} role="status">
            <span>{bulkFigures.count} selected</span>
            {bulkFigures.paise !== null && (
              <span className="amt">
                <Amount paise={bulkFigures.paise} />
              </span>
            )}
            <Button tone="ghost" hint="Esc" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        )}
      </section>

      {ownerPicker && (
        <OwnerPicker
          open
          onOpenChange={(o) => {
            if (!o) setOwnerPicker(null);
          }}
          anchor={ownerPicker.anchor}
          crew={data.crew}
          current={new Set(ownerPicker.on.map((r) => r.ownerId)).size === 1 ? (ownerPicker.on[0]?.ownerId ?? null) : undefined}
          onPick={(ownerId) => {
            edit(ownerPicker.on, { kind: "owner", ownerId });
            setOwnerPicker(null);
          }}
        />
      )}

      <SidePanel open={peekWanted && !phone} kind="peek">
        {peekShown && <Peek {...peekProps(peekShown)} position={order.indexOf(peekShown)} />}
      </SidePanel>
      <MorphSheet open={phone && peekWanted} onClose={closePeek} origin={rowElement} label={peekShown ? `${peekShown.name}, peek` : "Peek"}>
        {peekShown && <Peek {...peekProps(peekShown)} position={0} />}
      </MorphSheet>

      {data.live && <NewRequest open={adding} onOpenChange={openNew} onAdded={onAdded} />}
      {contact && <ContactForm key={contact.key} row={contact.row} open={contact.open} onOpenChange={(open) => setContact({ ...contact, open })} />}
    </>
  );
}

function GroupBlock({
  group,
  display,
  data,
  crewById,
  focusId,
  selected,
  onPick,
  onOpen,
}: {
  group: Group;
  display: ReturnType<typeof useDisplay>[0];
  data: PipelineData;
  crewById: ReadonlyMap<string, PipelineData["crew"][number]>;
  focusId: string | null;
  selected: ReadonlySet<string>;
  onPick: (id: string, e: React.MouseEvent) => void;
  onOpen: (id: string) => void;
}) {
  const rowsBy = display.subGrouping === "client" ? subGroups(group.rows) : [{ clientId: "", name: "", rows: group.rows }];
  return (
    <div role="group" aria-label={group.label} data-group-key={group.key}>
      <div className="gh" data-pf="GroupHeader">
        <span className="ghg">
          {group.lead?.kind === "glyph" && <StatusGlyph state={group.lead.state} />}
          {group.lead?.kind === "avatar" && <Avatar initials={group.lead.initials} />}
        </span>
        <span className="ghl">{group.label}</span>
        <span className="ghc">{group.rows.length}</span>
        <span className="ghs" />
        {group.totalPaise !== null && (
          <span className="ght">
            <Amount paise={group.totalPaise} />
          </span>
        )}
      </div>
      {rowsBy.map((sub) => (
        <Fragment key={sub.clientId || "rows"}>
          {sub.rows.length > 1 && display.subGrouping === "client" && (
            <div className="pf-subhead">
              {sub.name}
              <span>{sub.rows.length}</span>
            </div>
          )}
          {sub.rows.map((row) => (
            <PipelineListRow
              key={row.id}
              row={row}
              owner={row.ownerId ? crewById.get(row.ownerId) : undefined}
              properties={display.properties}
              showStep={display.grouping !== "step"}
              state={selected.has(row.id) ? "selected" : "rest"}
              focused={focusId === row.id}
              todayIso={data.todayIso}
              onPick={onPick}
              onOpen={onOpen}
            />
          ))}
        </Fragment>
      ))}
    </div>
  );
}
