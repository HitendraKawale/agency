"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { Amount } from "@/components/platform/amount";
import { Button } from "@/components/platform/button";
import { Avatar } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toggleFavorite, useFavorites } from "@/lib/platform/favorites";
import { onInteractive } from "@/lib/platform/keys";
import { table } from "@/lib/platform/motion";
import { buildGroups, subGroups, views, visibleOrder, type Group, type PipelineData, type PipelineRow, type ViewId } from "@/lib/platform/pipeline";
import { DisplayOptions } from "./display-options";
import { Peek } from "./peek";
import { PipelineListRow } from "./row";
import { useDisplay } from "./use-display";
import { usePresence } from "./use-presence";

/**
 * A2 Pipeline. Projects grouped by their computed step, with totals in the group headers. The keyboard
 * moves a cursor (J and K), selects (X), peeks (Space), opens (Enter), pins a favorite (F) and opens
 * Display options (Shift V). Filters live in the URL; display choices are kept per person. `initialPeek`
 * (from ?peek=) opens on one project, for links from the Inbox.
 */
export function PipelineView({ data, view, initialPeek }: { data: PipelineData; view: ViewId; initialPeek?: string }) {
  const router = useRouter();
  const [display, updateDisplay, resetDisplay] = useDisplay();
  const favorites = useFavorites();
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
  const peek = usePresence(peekOpen && focusedRow !== undefined, table.peek);
  const bulk = usePresence(selectedRows.length > 0, table.overlayOpen);

  // both keep their last content for the length of their exit, so the peek and the bar fade out with what they showed
  const [peekRow, setPeekRow] = useState<PipelineRow | undefined>(undefined);
  if (focusedRow && focusedRow !== peekRow) setPeekRow(focusedRow);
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

  const keys = { enabled: !displayOpen, enableOnFormTags: false } as const;
  useHotkeys(
    "j, down",
    (e) => {
      e.preventDefault();
      move(1);
    },
    keys,
    [move],
  );
  useHotkeys(
    "k, up",
    (e) => {
      e.preventDefault();
      move(-1);
    },
    keys,
    [move],
  );
  useHotkeys(
    "x",
    () => {
      if (focusId) toggleSelected(focusId);
    },
    keys,
    [focusId, toggleSelected],
  );
  useHotkeys(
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
    keys,
    [focusId, order],
  );
  useHotkeys(
    "enter",
    () => {
      if (!onInteractive() && focusId) open(focusId);
    },
    keys,
    [focusId, open],
  );
  useHotkeys(
    "escape",
    () => {
      if (peekOpen) setPeekOpen(false);
      else if (selected.size) setSelected(new Set());
    },
    keys,
    [peekOpen, selected],
  );
  useHotkeys(
    "shift+v",
    (e) => {
      e.preventDefault();
      openedByKey.current = true;
      setDisplayOpen(true);
    },
    { enableOnFormTags: false },
    [],
  );
  useHotkeys(
    "f",
    () => {
      if (focusedRow) pin(focusedRow);
    },
    keys,
    [focusedRow, pin],
  );

  const onPick = useCallback(
    (id: string, e: React.MouseEvent) => {
      setFocusId(id);
      if (e.metaKey || e.ctrlKey) toggleSelected(id);
      else setPeekOpen(true);
    },
    [toggleSelected],
  );

  return (
    <>
      <section className="pf-page" aria-label="Pipeline">
        <header className="pf-head">
          <h1>Pipeline</h1>
          {views.map((v) => (
            <Link key={v.id} href={v.id === "all" ? "/admin/pipeline" : `/admin/pipeline?view=${v.id}`} scroll={false} className="vt" data-pf="ViewTab" data-active={view === v.id ? "true" : "false"} aria-current={view === v.id ? "page" : undefined}>
              {v.label}
            </Link>
          ))}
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
        </header>

        <div className="pf-scroll" ref={scroller} role="listbox" aria-label="Projects" aria-multiselectable>
          {groups.length === 0 ? (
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

      {peek.mounted && peekRow && (
        <Peek
          row={peekRow}
          owner={peekRow.ownerId ? crewById.get(peekRow.ownerId) : undefined}
          todayIso={data.todayIso}
          open={peek.shown && peekOpen}
          favorite={favorites.some((f) => f.id === peekRow.id)}
          favoriteFlash={favoriteFlash}
          onToggleFavorite={() => pin(peekRow)}
          onClose={() => setPeekOpen(false)}
        />
      )}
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
    <div role="group" aria-label={group.label}>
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
