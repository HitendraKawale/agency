"use client";

import { motion, type MotionStyle } from "motion/react";
import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Roll } from "@/components/platform/amount";
import { useMay } from "@/components/platform/access";
import { pfPortal } from "@/components/platform/fonts";
import { Avatar } from "@/components/platform/primitives";
import { MorphGlyph, StatusGlyph } from "@/components/platform/status-glyph";
import { dropOn, placeIn, whyNot, type Drop } from "@/lib/platform/board";
import { formatRupees } from "@/lib/platform/format";
import { board } from "@/lib/platform/motion";
import type { Crew, Display, Group, PipelineData, PipelineRow } from "@/lib/platform/pipeline";
import { cn, vars } from "@/lib/utils";
import { PipelineCard, StartedTick } from "./card";
import { useBoardMotion } from "./use-board-motion";
import { useCardDrag } from "./use-card-drag";

/** Between cards; the gap a held card leaves or opens is its height and this. */
const GAP = 6;
/** The narrowest a column gets before the board scrolls sideways, with the space after it. */
const COLUMN = 280;
/** How the cards and the tray make room. Only while a card is held: once it lands they are already there. */
const ROOM = "transition-transform duration-(--m-board-gap) ease-(--m-board-ease) motion-reduce:transition-none";

type Props = {
  scroller: RefObject<HTMLDivElement | null>;
  groups: Group[];
  display: Display;
  data: PipelineData;
  crewById: ReadonlyMap<string, Crew>;
  focusId: string | null;
  selected: ReadonlySet<string>;
  /** the last project whose work was started here, for its tick */
  startedId: string | null;
  /** true when the board was just switched to: its columns rise in. A page load never does */
  arriving: boolean;
  shape: string;
  isMine: (row: PipelineRow) => boolean;
  onPick: (id: string, e: React.MouseEvent) => void;
  onOpen: (id: string) => void;
  /** undefined when this person, or the fixtures, can't move anything */
  onDrop?: (row: PipelineRow, drop: Drop) => void;
  onRefuse: (row: PipelineRow, why: string) => void;
};

/**
 * The Pipeline as columns, after Bakai Tolondu uulu's board (bakai.me/lab/pipeline): trays a step darker than the
 * page, cards a step lighter. A held card opens a gap where the list's order will put it, the counts show what the
 * drop would make them, and its corner turns into the step or the person it would get. Columns that don't take it
 * dim. What a drop does is lib/platform/board.ts.
 */
export function PipelineBoard({ scroller, groups, display, data, crewById, focusId, selected, startedId, arriving, shape, isMine, onPick, onOpen, onDrop, onRefuse }: Props) {
  const priced = useMay("money");
  const { grouping } = display;
  const dropFor = useCallback(
    (row: PipelineRow, key: string) => {
      const drop = dropOn(row, grouping, key);
      // a proposal is prices from end to end
      return drop?.kind === "proposal" && !priced ? null : drop;
    },
    [grouping, priced],
  );
  const landed = useBoardMotion(scroller, groups, shape, isMine);
  // a colleague can change the project while its card is held: what a drop does goes by how it is now
  const now = (row: PipelineRow) => data.rows.find((r) => r.id === row.id);
  const refuse = (held: PipelineRow, key: string) => {
    const row = now(held);
    // the column would take it from someone who may see prices (`dropFor`)
    const why = !row ? "It isn't in the Pipeline any more" : dropOn(row, grouping, key) ? "Writing a proposal needs Money. An admin can switch it on for you" : whyNot(row, grouping, key);
    if (why) onRefuse(held, why);
  };
  const { held, over, x, y, lift, shown, rotate, onPointerDown, dragged } = useCardDrag({
    scroller,
    takes: (held, key) => {
      const row = now(held);
      const drop = row ? dropFor(row, key) : null;
      // sending the proposal is what moves the card, so until then it goes home
      return drop && (drop.kind === "proposal" ? "returns" : "keeps");
    },
    onDrop: (held, key) => {
      const row = now(held);
      const drop = row ? dropFor(row, key) : null;
      if (!row || !drop) return refuse(held, key);
      if (drop.kind !== "proposal") landed();
      onDrop?.(row, drop);
    },
    onRefuse: refuse,
  });

  const shift = held ? held.height + GAP : 0;
  const heldNow = held && (now(held.row) ?? held.row);
  const target = held && over !== held.from ? groups.find((g) => g.key === over && !g.rows.some((r) => r.id === held.row.id)) : undefined;
  const hole = useMemo(() => (held && target ? placeIn(target.rows, held.row, display.ordering) : -1), [held, target, display.ordering]);
  const overColumn = groups.find((g) => g.key === over);
  const edges = useEdges(scroller);
  useKeepInView(scroller, focusId);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className={cn("pf-scroll pf-board scroll-px-3 select-none", !held && "max-sm:snap-x max-sm:snap-mandatory")} ref={scroller} role="listbox" aria-label="Projects" aria-multiselectable>
        <div
          className="grid w-max auto-cols-[85vw] grid-flow-col gap-2.5 px-3 sm:w-(--w) sm:auto-cols-fr"
          // while a card is held the longest column may grow by it
          style={vars({ "--w": `max(100%, ${groups.length * COLUMN}px)` }, { paddingBottom: shift })}
        >
          {groups.map((g, at) => {
            const mine = held?.from === g.key;
            const into = target?.key === g.key;
            const from = mine ? g.rows.findIndex((r) => r.id === held.row.id) : -1;
            const leaves = target !== undefined && from !== -1;
            const count = g.rows.length + (into ? 1 : 0) - (leaves ? 1 : 0);
            const worth = held?.row.valuePaise ?? 0;
            const total = g.totalPaise === null && !(into && worth) ? null : g.key === "paused" || g.key === "closed" ? null : (g.totalPaise ?? 0) + (into ? worth : 0) - (leaves ? worth : 0);
            return (
              <div
                key={g.key}
                role="group"
                aria-label={g.label}
                data-group-key={g.key}
                className={cn(
                  "relative isolate flex min-w-0 snap-start flex-col transition-opacity duration-(--m-property)",
                  heldNow && !mine && dropFor(heldNow, g.key) === null && "opacity-40",
                  arriving && "motion-safe:animate-board-in",
                )}
                style={arriving ? { animationDelay: `${at * board.stagger}ms` } : undefined}
              >
                {/* the page's own colour behind the corners, so cards don't show past them */}
                <div className="sticky top-0 z-2 rounded-t-[14px] bg-surface">
                  <div className="flex h-10 items-center gap-2 rounded-t-[14px] bg-ground px-5 text-base font-medium tracking-tight text-ink-1">
                    {g.lead?.kind === "glyph" && <StatusGlyph state={g.lead.state} />}
                    {g.lead?.kind === "avatar" && <Avatar initials={g.lead.initials} />}
                    <span className="min-w-0 truncate">{g.label}</span>
                    <span className={cn("flex flex-1 items-center gap-2 text-ink-3 transition-opacity duration-(--m-property)", (into || leaves) && "opacity-50")}>
                      <Roll text={String(count)} />
                      <span className="flex-1" />
                      {total !== null && total > 0 && (
                        <span className="font-mono text-sm tabular-nums">
                          <Roll text={formatRupees(total)} />
                        </span>
                      )}
                    </span>
                  </div>
                </div>
                <div className="relative flex min-h-3 flex-col px-1.5 pb-1.5" style={{ gap: GAP }}>
                  {/* the tray, from behind the header down: taller than its cards by the held one, so sliding it is how it grows and shrinks */}
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-10 bottom-0 -z-1 [clip-path:inset(20px_0_-100vh_0)]">
                    <div
                      className={cn("absolute inset-x-0 bottom-0 rounded-[14px] bg-ground", held && ROOM)}
                      style={{ top: -shift, transform: into ? `translateY(${shift}px)` : leaves ? `translateY(${-shift}px)` : undefined }}
                    />
                  </div>
                  {g.rows.map((row, i) => {
                    const isHeld = held?.row.id === row.id;
                    const dy = leaves && i > from ? -shift : into && i >= hole ? shift : 0;
                    return (
                      <div
                        key={row.id}
                        data-row-id={row.id}
                        role="option"
                        aria-selected={selected.has(row.id)}
                        className={cn("relative scroll-mx-10 scroll-mt-11 scroll-mb-4", onDrop && "[-webkit-touch-callout:none]")}
                        onPointerDown={onDrop && row.rev !== undefined ? (e) => onPointerDown(e, row, g.key) : undefined}
                        onDragStart={(e) => e.preventDefault()}
                        onClick={(e) => {
                          // a click with no pointer behind it (a screen reader's) is never the end of a drag
                          if (!dragged.current || e.detail === 0) onPick(row.id, e);
                        }}
                        onDoubleClick={() => onOpen(row.id)}
                      >
                        {((into && hole === i) || (isHeld && !leaves)) && <Hole height={held?.height ?? 0} />}
                        <div className={cn(held && ROOM, isHeld && "invisible")} style={dy ? { transform: `translateY(${dy}px)` } : undefined}>
                          <PipelineCard
                            row={row}
                            owner={row.ownerId ? crewById.get(row.ownerId) : undefined}
                            properties={display.properties}
                            showStep={grouping !== "step"}
                            focused={focusId === row.id}
                            selected={selected.has(row.id)}
                            todayIso={data.todayIso}
                            corner={startedId === row.id ? <StartedTick /> : undefined}
                            className={cn("transition-[background-color,scale] duration-(--m-hover-out) hover:bg-[#252525] hover:duration-0", onDrop && "motion-safe:active:scale-[0.99] motion-safe:active:duration-(--m-press)")}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {into && hole === g.rows.length && (
                    // takes the place of the next card without adding to the column's height
                    <div className="absolute inset-x-1.5 bottom-1.5" style={{ transform: `translateY(${g.rows.length ? GAP : 0}px)` }}>
                      <Hole height={held?.height ?? 0} />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <Edge side="left" on={edges.left} />
      <Edge side="right" on={edges.right} />

      {held &&
        createPortal(
          <div {...pfPortal}>
            <motion.div aria-hidden className="pointer-events-none fixed top-0 left-0 z-80" style={{ x, y, rotate, opacity: shown, width: held.width, transformOrigin: `${held.grabX}px ${held.grabY}px`, ...({ "--lift": lift } as MotionStyle) }}>
              <motion.div className="absolute inset-0 rounded-[10px] shadow-[0_2px_6px_rgb(0_0_0/0.35),0_22px_40px_-10px_rgb(0_0_0/0.75)]" style={{ opacity: lift }} />
              <PipelineCard
                row={held.row}
                owner={held.row.ownerId ? crewById.get(held.row.ownerId) : undefined}
                properties={display.properties}
                showStep={grouping !== "step"}
                focused={focusId === held.row.id}
                selected={selected.has(held.row.id)}
                todayIso={data.todayIso}
                corner={target && overColumn?.lead ? overColumn.lead.kind === "glyph" ? <MorphGlyph state={overColumn.lead.state} /> : <Avatar initials={overColumn.lead.initials} /> : undefined}
                // lighter than the cards it passes over, by as much as it is off the board
                className="after:opacity-(--lift)"
              />
            </motion.div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** The gap a held card would land in. It takes no room itself: the cards around it have moved. */
function Hole({ height }: { height: number }) {
  return <div data-hole="" aria-hidden className="absolute inset-x-0 top-0 rounded-[10px] bg-white/[0.035]" style={{ height }} />;
}

/** More columns this way: the board fades into the page at that side. */
function Edge({ side, on }: { side: "left" | "right"; on: boolean }) {
  return <div aria-hidden className={cn("pointer-events-none absolute inset-y-0 z-3 w-10 from-surface to-transparent transition-opacity duration-(--m-property)", side === "left" ? "left-0 bg-linear-to-r" : "right-0 bg-linear-to-l", on ? "opacity-100" : "opacity-0")} />;
}

/** The peek opening takes room from the board: the card it is about stays in view as it does. */
function useKeepInView(scroller: RefObject<HTMLElement | null>, id: string | null) {
  useEffect(() => {
    const el = scroller.current;
    if (!el || !id) return;
    let width = el.clientWidth;
    const size = new ResizeObserver(() => {
      if (el.clientWidth < width) el.querySelector(`[data-row-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
      width = el.clientWidth;
    });
    size.observe(el);
    return () => size.disconnect();
  }, [scroller, id]);
}

function useEdges(scroller: RefObject<HTMLElement | null>) {
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const read = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 2;
      setEdges((was) => (was.left === left && was.right === right ? was : { left, right }));
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    const size = new ResizeObserver(read);
    size.observe(el);
    if (el.firstElementChild) size.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", read);
      size.disconnect();
    };
  }, [scroller]);
  return edges;
}
