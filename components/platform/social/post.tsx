"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo } from "react";
import { savedWord, type Held } from "@/components/platform/autosave";
import { Button, ButtonLink } from "@/components/platform/button";
import { Choice } from "@/components/platform/choice";
import { Icon } from "@/components/platform/icon";
import { ActivityItem, Field, PropRow } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { useKey } from "@/components/platform/use-key";
import type { Command } from "@/lib/platform/commands";
import { agoLabel, istDate, shortDate } from "@/lib/platform/format";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { channelInfo, channels, lengthOf, MAX_LINK, MAX_WORDS, stateLabel, taggedLink, webAddress, type Channel } from "@/lib/social/channels";
import type { PostEvent, PostRecord } from "@/lib/social/load";
import type { Content } from "@/lib/social/write";
import { socialGlyph } from "./board";
import { posts } from "./drafts";
import { copy, PostedForm, PostMenu, useMoves } from "./use-moves";
import "./social.css";

const isChannel = (v: string): v is Channel => channels.some((c) => c === v);
const count = (n: number) => n.toLocaleString("en-IN");

/**
 * One post (A11). A draft is written here and saves itself; approving it (A) locks the words. Then someone copies the words
 * (W) and the link (L), opens the channel (O), puts it up by hand and marks it as posted (P).
 */
export function PostView({ post, history, todayIso }: { post: PostRecord; history: PostEvent[]; todayIso: string }) {
  const router = useRouter();
  const moves = useMoves();
  const served = useMemo<Held<Content>>(() => ({ content: { channel: post.channel, body: post.body, link: post.link, goesOn: post.goesOn }, rev: post.rev, state: null }), [post.channel, post.body, post.link, post.goesOn, post.rev]);
  const { held, edit } = posts.useAutosaved(post.id, served, useCallback(() => router.refresh(), [router]));
  const now = { ...post, ...held.content };
  const { channel, body, link, goesOn } = held.content;
  const { state } = post;
  const drafting = state === "drafted";
  const { name, limit, open } = channelInfo[channel];
  const length = lengthOf(now);
  const tagged = taggedLink(now);

  const copyWords = () => body.trim() && copy(body.trim(), "the words");
  const copyLink = () => tagged && copy(tagged, "the link");
  const openChannel = () => void window.open(open, "_blank", "noreferrer");
  const press = (f: () => void) => (e: KeyboardEvent) => {
    e.preventDefault();
    f();
  };
  const ready = state === "approved";
  useKey("a", press(() => moves.approve(now)), [now, moves], drafting && moves.admin);
  useKey("w", press(copyWords), [body]);
  useKey("l", press(copyLink), [tagged]);
  useKey("o", press(openChannel), [open], ready);
  useKey("p", press(() => moves.markPosted(now)), [now, moves], ready);

  const commands = useMemo(() => {
    const group = "This post";
    const page = (id: string, label: string, icon: "check" | "file" | "link" | "social", keys: string[]): Command => ({ id: `page-${id}`, group, label, lead: { kind: "icon", name: icon }, keys, run: { kind: "page", id } });
    const list: Command[] = [];
    if (drafting && moves.admin) list.push(page("approve", "Approve post", "check", ["A"]));
    if (ready) list.push(page("posted", "Mark as posted", "check", ["P"]));
    list.push(page("words", "Copy the words", "file", ["W"]), page("link", "Copy the link", "link", ["L"]));
    if (ready) list.push(page("open", `Open ${name}`, "social", ["O"]));
    return { group, commands: list, hides: [] };
  }, [drafting, ready, moves.admin, name]);
  useRegisterPageCommands(commands, (id) => {
    if (id === "approve") moves.approve(now);
    else if (id === "posted") moves.markPosted(now);
    else if (id === "words") copyWords();
    else if (id === "link") copyLink();
    else if (id === "open") openChannel();
  });

  const [address, tags] = tagged.split("?", 2);
  return (
    <div className="pf-client pf-social">
      <section className="pf-page" aria-label="Post">
        <header className="pf-head">
          <Link href="/admin/social" className="pf-crumb">
            Social
          </Link>
          <span className="pf-crumb-sep">
            <Icon name="chevron" />
          </span>
          <h1 className="pf-client-name">
            <span>{name} post</span>
          </h1>
          <span className="pf-grow" />
          {held.state && (
            <span className="pf-save" role={held.state === "failed" ? "alert" : "status"}>
              {savedWord[held.state]}
              {held.state === "failed" && (
                <Button tone="ghost" onClick={() => void posts.flush(post.id)}>
                  Try again
                </Button>
              )}
            </span>
          )}
          <PostMenu post={now} moves={moves} onRemoved={() => router.replace("/admin/social")} />
          {drafting && moves.admin && (
            <Button tone="primary" hint="A" onClick={() => moves.approve(now)} disabled={moves.busy} aria-keyshortcuts="A">
              Approve
            </Button>
          )}
          {ready && (
            <>
              <ButtonLink href={open} target="_blank" rel="noreferrer" prefetch={false} hint="O">
                Open {name}
              </ButtonLink>
              <Button tone="primary" hint="P" onClick={() => moves.markPosted(now)} disabled={moves.busy} aria-keyshortcuts="P">
                Mark as posted
              </Button>
            </>
          )}
          {state === "posted" && post.postedUrl && (
            <ButtonLink href={post.postedUrl} target="_blank" rel="noreferrer" prefetch={false}>
              See it on {name}
            </ButtonLink>
          )}
        </header>
        <div className="pf-client-body pf-social-body">
          <div className="pf-social-count">
            <h2 className="pf-h">
              Words
              <span data-over={length > limit || undefined}>
                {count(length)} of {count(limit)} characters{tagged && channel !== "instagram" && " with its link"}{length > limit && `, ${count(length - limit)} too many`}
              </span>
            </h2>
            <Button tone={ready ? "quiet" : "ghost"} hint="W" onClick={copyWords} disabled={!body.trim()} aria-keyshortcuts="W">
              Copy the words
            </Button>
          </div>
          {drafting ? (
            <textarea className="pf-social-words" aria-label="Words" autoFocus={!post.body} maxLength={MAX_WORDS} value={body} onChange={(e) => edit({ body: e.target.value })} />
          ) : (
            <p className="pf-social-words">{body}</p>
          )}
        </div>
      </section>

      <aside className="pf-peek-col pf-client-side" aria-label="About this post">
        <div className="pf-peek-props">
          <PropRow label="Status">
            <StatusGlyph state={socialGlyph[state]} />
            {stateLabel[state]}
          </PropRow>
          <PropRow label="Channel">{drafting ? <Choice name="Channel" align="start" closeOnPick value={channel} label={name} options={channels.map((c) => ({ value: c, label: channelInfo[c].name }))} onChange={(v) => isChannel(v) && edit({ channel: v })} /> : name}</PropRow>
          {state === "posted" && <PropRow label="Went up">{goesOn && shortDate(goesOn)}</PropRow>}
          {post.approvedBy && <PropRow label="Approved by">{post.approvedBy.name}</PropRow>}
          {drafting && !moves.admin && <PropRow label="Next">An admin approves it</PropRow>}
        </div>
        {state !== "posted" && (
          <section className="pf-side-section">
            <Field label="Goes up on" type="date" value={goesOn ?? ""} onChange={(v) => edit({ goesOn: v || null })} />
          </section>
        )}
        <section className="pf-side-section">
          {drafting && <Field label="Link" inputMode="text" autoComplete="off" maxLength={MAX_LINK} value={link} onChange={(v) => edit({ link: v })} />}
          {drafting && link.trim() && !webAddress(link) && <p className="pf-side-text">That isn&apos;t an address yet.</p>}
          {tagged ? (
            <>
              {!drafting && <h3 className="pf-h">Link</h3>}
              <p className="pf-social-link">
                {address?.replace("https://", "")}
                {tags?.split("&").map((t, i) => (
                  <span key={t}>
                    {i ? "&" : "?"}
                    {t}
                  </span>
                ))}
              </p>
              <span>
                <Button tone={ready ? "quiet" : "ghost"} hint="L" onClick={copyLink} aria-keyshortcuts="L">
                  Copy the link
                </Button>
              </span>
            </>
          ) : (
            !drafting && <p className="pf-side-text dim">No link</p>
          )}
        </section>
        <section className="pf-side-section">
          <h3 className="pf-h">Activity</h3>
          <ol className="pf-feed">
            {history.map((h) => (
              <ActivityItem key={`${h.atIso} ${h.text}`} initials={h.initials} action={h.text} when={agoLabel(istDate(new Date(h.atIso)), todayIso)} />
            ))}
          </ol>
        </section>
      </aside>
      <PostedForm marking={moves.marking} onClose={moves.closeMarking} todayIso={todayIso} />
    </div>
  );
}
