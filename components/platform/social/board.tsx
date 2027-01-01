"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { newPostAction } from "@/app/(platform)/admin/social/actions";
import { Button } from "@/components/platform/button";
import { Icon } from "@/components/platform/icon";
import { useBoardMotion } from "@/components/platform/pipeline/use-board-motion";
import { Avatar, StateNotice } from "@/components/platform/primitives";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import type { Command } from "@/lib/platform/commands";
import { agoLabel, dueLabel } from "@/lib/platform/format";
import { onInteractive } from "@/lib/platform/keys";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { notSaved } from "@/lib/server/saved";
import { channelInfo, stateLabel, states, type SocialState } from "@/lib/social/channels";
import type { PostRecord } from "@/lib/social/load";
import { PostedForm, PostMenu, useMoves, type Moves } from "./use-moves";
import "./social.css";

export const socialGlyph: Record<SocialState, GlyphState> = { drafted: "draft", approved: "accepted", posted: "done" };

/**
 * A11 Social: what we mean to post, what an admin has approved and what is up. J and K move down and up a column, the arrows
 * across; Enter opens one, A approves it, P marks it as posted and C starts one. `posts` is null without a database.
 */
export function SocialBoard({ posts, starting, todayIso }: { posts: PostRecord[] | null; starting: boolean; todayIso: string }) {
  const router = useRouter();
  const live = posts !== null;
  const groups = useMemo(() => states.map((state) => ({ key: state, rows: (posts ?? []).filter((p) => p.state === state) })), [posts]);
  const columns = useMemo(() => groups.map((g) => g.rows), [groups]);
  const moves = useMoves();
  useRefresh(live);
  useEffect(() => router.refresh(), [router]);

  const [busy, start] = useTransition();
  const begin = useCallback(
    () =>
      start(async () => {
        const result = await newPostAction().catch(() => notSaved("Didn't start one. Try again."));
        // from Cmd K it takes the place of the page that asked, so Back doesn't start another
        if (result.ok) router[starting ? "replace" : "push"](`/admin/social/${result.id}`);
        else toast(result.message);
      }),
    [router, starting],
  );
  const asked = useRef(false);
  useEffect(() => {
    if (!starting || !live || asked.current) return;
    asked.current = true;
    begin();
  }, [starting, live, begin]);

  const [focusId, setFocusId] = useState<number | null>(null);
  const focused = posts?.find((p) => p.id === focusId);
  const board = useRef<HTMLDivElement>(null);
  useBoardMotion(board, groups, "social");
  useEffect(() => {
    if (focusId) board.current?.querySelector(`[data-row-id="${focusId}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [focusId]);
  const move = (down: number, across: number) => (e: KeyboardEvent) => {
    e.preventDefault();
    const col = columns.findIndex((c) => c.some((p) => p.id === focusId));
    if (col === -1) return setFocusId(columns.find((c) => c.length > 0)?.[0]?.id ?? null);
    const row = columns[col]?.findIndex((p) => p.id === focusId) ?? 0;
    let to = col + across;
    while (across && columns[to]?.length === 0) to += across; // past an empty column
    const target = columns[to];
    if (target) setFocusId(target[Math.min(target.length - 1, Math.max(0, row + down))]?.id ?? focusId);
  };
  useKey("j, down", move(1, 0), [columns, focusId]);
  useKey("k, up", move(-1, 0), [columns, focusId]);
  useKey("right", move(0, 1), [columns, focusId]);
  useKey("left", move(0, -1), [columns, focusId]);
  useKey("enter", () => {
    if (!onInteractive() && focusId) router.push(`/admin/social/${focusId}`);
  }, [focusId, router]);
  useKey("escape", () => setFocusId(null), []);
  const press = (f: () => void) => (e: KeyboardEvent) => {
    e.preventDefault();
    f();
  };
  useKey("c", press(begin), [begin], live);
  useKey("a", press(() => focused && moves.approve(focused)), [focused, moves]);
  useKey("p", press(() => focused && moves.markPosted(focused)), [focused, moves]);

  const commands = useMemo(() => {
    if (!live) return null;
    const page = (id: string, label: string, name: "plus" | "check", keys: string[], sub?: string): Command => ({ id: `page-${id}`, group: "Social", label, sub, lead: { kind: "icon", name }, keys, run: { kind: "page", id } });
    const about = focused && (focused.body.trim().split("\n")[0]?.slice(0, 60) || channelInfo[focused.channel].name);
    const list = [page("new", "New post", "plus", ["C"])];
    if (focused?.state === "drafted" && moves.admin) list.unshift(page("approve", "Approve post", "check", ["A"], about));
    if (focused?.state === "approved") list.unshift(page("posted", "Mark as posted", "check", ["P"], about));
    return { group: "Social", commands: list, hides: ["new-post"] };
  }, [live, focused, moves.admin]);
  useRegisterPageCommands(commands, (id) => {
    if (id === "new") begin();
    else if (focused && id === "approve") moves.approve(focused);
    else if (focused && id === "posted") moves.markPosted(focused);
  });

  const add = (
    <Button tone="primary" hint="C" onClick={begin} disabled={busy} aria-keyshortcuts="C" aria-label="New post" data-head-action>
      New<span className="pf-wide"> post</span>
    </Button>
  );
  return (
    <section className="pf-page" aria-label="Social">
      <header className="pf-head">
        <h1>Social</h1>
        <span className="pf-grow" />
        {live && add}
      </header>
      {!posts || posts.length === 0 ? (
        <div className="pf-notice">
          <StateNotice
            lead={<Icon name="social" />}
            title={posts ? "No posts yet" : "Social needs the database"}
            body={posts ? "Write one for LinkedIn, X or Instagram. An admin approves it, and one of us puts it up." : "Posts are kept in it, and there is no database here."}
            action={posts && add}
          />
        </div>
      ) : (
        <div className="pf-board" ref={board}>
          {states.map((state, i) => (
            <section key={state} aria-labelledby={`social-${state}`}>
              <h2 id={`social-${state}`}>
                <StatusGlyph state={socialGlyph[state]} />
                {stateLabel[state]} <span>{columns[i]?.length ?? 0}</span>
              </h2>
              {columns[i]?.map((p) => (
                <div key={p.id} data-row-id={p.id}>
                  <Card post={p} moves={moves} focused={p.id === focusId} todayIso={todayIso} />
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
      <PostedForm marking={moves.marking} onClose={moves.closeMarking} todayIso={todayIso} />
    </section>
  );
}

function Card({ post: p, moves, focused, todayIso }: { post: PostRecord; moves: Moves; focused: boolean; todayIso: string }) {
  const { name } = channelInfo[p.channel];
  const late = p.state === "approved" && p.goesOn !== null && p.goesOn < todayIso;
  const when = p.goesOn && (p.state === "posted" ? agoLabel(p.goesOn, todayIso) : dueLabel(p.goesOn, todayIso));
  const who = p.state === "drafted" ? p.by : (p.approvedBy ?? p.by);
  return (
    <article className="pf-post" data-focused={focused}>
      <Link href={`/admin/social/${p.id}`} prefetch={false}>
        <span className="pf-post-top">
          <strong>{name}</strong>
          {when && <span data-late={late || undefined}>{when}</span>}
        </span>
        <span className="pf-post-words" data-none={p.body.trim() ? undefined : ""}>
          {p.body.trim() || "No words yet"}
        </span>
        <span className="pf-post-foot">
          <Avatar initials={who.initials} />
          {p.state === "drafted" ? `Started by ${who.name}` : `Approved by ${who.name}`}
        </span>
      </Link>
      <PostMenu post={p} moves={moves} />
    </article>
  );
}
