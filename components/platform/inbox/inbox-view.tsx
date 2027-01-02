"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useMemo, useOptimistic, useReducer, useRef, useState, useTransition, type ReactNode } from "react";
import { noteAction, openedAction, replyAction, retryReplyAction, spamAction, undoReplyAction } from "@/app/(platform)/admin/inbox/actions";
import { editProjectAction } from "@/app/(platform)/admin/pipeline/actions";
import { fixAction } from "@/app/(platform)/admin/clients/[id]/changes";
import { useMay } from "@/components/platform/access";
import { ChangeForm } from "@/components/platform/changes/change-form";
import { useChanges } from "@/components/platform/changes/use-changes";
import { Button, ButtonLink, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Avatar, Kbd, StateNotice } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { SidePanel } from "@/components/platform/side-panel";
import { useIsPhone, useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { Cursor, useSwap } from "@/components/platform/cursor";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { LinkTabs, SwitchTabs } from "@/components/platform/view-tabs";
import { FixForm } from "@/components/platform/fix-form";
import { pressAction, undoPressAction } from "@/app/(platform)/admin/projects/[id]/press";
import { Composer, EventLine, Message, UpdatePost } from "@/components/platform/thread";
import { Icon } from "@/components/platform/icon";
import { Pieces } from "@/components/platform/projects/pieces";
import { toast } from "@/components/platform/toast";
import { useMyWork, WorkGroup } from "./my-work";
import { fixReply } from "@/lib/changes/change";
import type { Command, CommandLead } from "@/lib/platform/commands";
import { onInteractive } from "@/lib/platform/keys";
import { table } from "@/lib/platform/motion";
import { acknowledge } from "@/lib/platform/fake-server";
import { firstName, istDate } from "@/lib/platform/format";
import { cn } from "@/lib/utils";
import {
  applyToInbox,
  buildInbox,
  duration,
  inboxViews,
  messageTime,
  rowMeta,
  type InboxChange,
  type InboxData,
  type InboxItem,
  type InboxView as View,
  isPressing,
  type MyWork,
  type Person,
  type ThreadEntry,
} from "@/lib/platform/inbox";
import { useRegisterPageCommands, type PageCommands } from "@/lib/platform/page-commands";
import type { Crew } from "@/lib/platform/pipeline";
import type { Saved } from "@/lib/server/saved";

type Mode = "reply" | "note";
type Basis = "price" | "fix";

/** How long a request is open before it counts as being read. */
const READING_MS = 1500;

/**
 * A1 Inbox. One list for every channel, grouped by what each item needs. Opening an item (click, Space or Enter)
 * brings its thread in beside the list, and it follows the cursor until Escape closes it. J and K move; R replies
 * and N writes a crew note; I takes an item nobody has; spam is in the thread's More menu and Cmd K. P prices a
 * message as a change (lib/changes) and F answers that it is a fix at no charge, each against a line of the accepted
 * proposal, so they show only on threads that have one.
 *
 * Writes show at once. On Postgres (`data.live`) they are saved, and one the server refuses rolls back with a
 * toast; a reply can be undone until its email goes. The fixtures keep theirs on this page only, and a pretend
 * server (lib/platform/fake-server.ts) confirms them.
 */
export function InboxView({ data: served, work: servedWork, view, me, initialItem }: { data: InboxData; /** my own unfinished work, listed in Mine */ work: MyWork[]; view: View; me: string; /** from ?item=, the item whose thread is open on arrival */ initialItem?: string }) {
  const mayReply = useMay("clients");
  const mayTake = useMay("projects");
  const mayPrice = useMay("money");
  const [local, commitLocal] = useReducer(applyToInbox, served);
  const [data, applyNow] = useOptimistic(served.live ? served : local, applyToInbox);
  const { items, crew } = data;
  const [saving, startSaving] = useTransition();
  const [focusId, setFocusId] = useState<string | null>(initialItem ?? null);
  const [threadOpen, setThreadOpen] = useState(initialItem !== undefined);
  const phone = useIsPhone();
  // on a phone the list slides back in, but only when you come back to it, never on arrival
  const [returned, setReturned] = useState(false);
  const [mode, setMode] = useState<Mode>(mayReply ? "reply" : "note");
  // a reply and a crew note are two drafts: a note half-written must never turn up in the box that goes to the client
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [basisMenu, setBasisMenu] = useState<Basis | null>(null);
  const [flash, setFlash] = useState<Record<string, number>>({});
  const changeSeq = useRef(7);
  const localSeq = useRef(0);
  const composer = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLDivElement>(null);

  const { work, finish } = useMyWork(servedWork, served.live, view === "mine");
  const router = useRouter();

  const meCrew = crew.find((c) => c.id === me);
  const author: Person = { name: meCrew?.name ?? "Crew", initials: meCrew?.initials ?? "" };

  // the cursor rests on the first item until someone moves it; it falls back there when its item leaves the view
  const firstVisible = buildInbox(items, view, me)[0]?.items[0]?.id ?? null;
  const groups = useMemo(() => buildInbox(items, view, me, focusId ?? undefined), [items, view, me, focusId]);
  const order = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  // a piece of my work has no thread: under the cursor it opens its project, and X finishes it
  const onWork = work.find((w) => w.id === focusId) ?? (firstVisible === null ? work[0] : undefined);
  const focused = onWork ? undefined : (order.find((i) => i.id === focusId) ?? order.find((i) => i.id === firstVisible));
  // my work stands after who waits for a reply, and before what nobody has
  const before = groups.filter((g) => g.id === "broken" || g.id === "reply");
  const rowIds = [...before.flatMap((g) => g.items.map((i) => i.id)), ...work.map((w) => w.id), ...groups.filter((g) => !before.includes(g)).flatMap((g) => g.items.map((i) => i.id))];
  const cursorId = onWork?.id ?? focused?.id;
  const thread = focused ? data.threads.find((t) => t.id === focused.threadId) : undefined;
  const focusedEntry = thread?.entries.find((e) => e.id === focused?.messageId);
  const signed = thread?.signed;
  const canBasis = !!thread && (thread.basis.length > 0 || Boolean(signed?.lines.length && focused?.messageId?.startsWith("message-"))) && focusedEntry?.kind === "message" && !focusedEntry.crew && focusedEntry.state === "sent" && !focused?.answered;
  const canPrice = canBasis && mayPrice;
  const canFix = canBasis && mayReply;
  const draftKey = `${mode}:${thread?.id ?? ""}`;
  const canWrite = !!focused && focused.kind !== "event" && !focused.spam;

  const bump = (k: string) => setFlash((f) => ({ ...f, [k]: (f[k] ?? 0) + 1 }));

  const close = () => {
    setThreadOpen(false);
    setReturned(true);
  };

  const move = (delta: 1 | -1) => {
    if (cursorId === undefined) return;
    const next = rowIds[Math.min(rowIds.length - 1, Math.max(0, rowIds.indexOf(cursorId) + delta))];
    if (next) setFocusId(next);
    setMode(mayReply ? "reply" : "note");
  };

  const reading = useRef<HTMLDivElement>(null);
  useSwap(reading, focused?.id, focused ? order.indexOf(focused) : 0);

  const scroller = useRef<HTMLDivElement>(null);
  useRowMotion(scroller, order, view);

  // keep the cursor's row in view, and show the newest entry of the thread it opens
  const focusedId = cursorId;
  useEffect(() => {
    if (focusedId) scroller.current?.querySelector(`[data-row-id="${CSS.escape(focusedId)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focusedId]);
  const entryCount = thread?.entries.length ?? 0;
  useEffect(() => {
    body.current?.scrollTo({ top: body.current.scrollHeight });
  }, [thread?.id, entryCount, threadOpen]);

  // a reply's email goes 10 seconds after it is sent; look again until it says sent, or not sent
  useRefresh(served.live && served.threads.some((t) => t.entries.some((e) => e.kind === "message" && e.state === "sending")));

  // the page of whoever sent a request says who is reading it: the first of us to have it open for a moment, not in passing
  const unread = threadOpen && mayReply && focused?.stored?.unopened && !focused.spam ? focused.stored.requestId : null;
  useEffect(() => {
    if (unread === null) return;
    const timer = setTimeout(() => void openedAction({ requestId: unread }).catch(() => undefined), READING_MS);
    return () => clearTimeout(timer);
  }, [unread]);

  /** Show `change` now and save it. The fixtures only wait their pretend round trip and keep it on this page. */
  const commit = (change: InboxChange, save: () => Promise<Saved>, onRefused?: () => void) =>
    startSaving(async () => {
      applyNow(change);
      if (!served.live) {
        await acknowledge();
        startTransition(() => commitLocal("state" in change && change.state === "sending" ? { ...change, state: "sent" } : change));
        return;
      }
      const result = await save().catch(() => ({ ok: false as const, message: "Didn't save. Try again." }));
      if (result.ok) return;
      toast(result.message);
      onRefused?.();
    });

  const write = (m: Mode) => {
    if (!canWrite || (m === "reply" && !mayReply)) return;
    setThreadOpen(true);
    setMode(m);
    bump(m === "reply" ? "R" : "N");
    // the key that opened the composer must not land in it; and a panel still coming in must not be scrolled to it
    requestAnimationFrame(() => composer.current?.focus({ preventScroll: true }));
  };

  /** put words back in a composer, unless something new has been typed there */
  const restore = (key: string, text: string) => setDrafts((d) => (d[key]?.trim() ? d : { ...d, [key]: text }));

  const undo = (messageId: number, threadId: string) =>
    startSaving(async () => {
      const result = await undoReplyAction({ messageId }).catch(() => ({ ok: false as const, message: "Didn't undo. Try again." }));
      if (!result.ok) return void toast(result.message);
      setMode("reply");
      restore(`reply:${threadId}`, result.body);
    });

  const send = () => {
    if (!focused || !thread) return;
    // pin the cursor here, so the item stays in view once it is answered
    setFocusId(focused.id);
    const text = (drafts[draftKey] ?? "").trim();
    if (!text) return;
    setDrafts((d) => ({ ...d, [draftKey]: "" }));
    const { stored } = focused;
    commit(
      { kind: mode, itemId: focused.id, entryId: `local-${++localSeq.current}`, body: text, author, atIso: new Date().toISOString(), state: "sending" },
      async () => {
        if (!stored) return { ok: true };
        if (mode === "note") return noteAction({ projectId: stored.projectId, body: text });
        const result = await replyAction({ projectId: stored.projectId, body: text, after: stored.lastMessageId });
        if (result.ok) toast(`Sending your reply to ${to}`, { undo: () => undo(result.messageId, thread.id), ms: 10_000 });
        return result;
      },
      () => restore(draftKey, text),
    );
  };

  // P on a stored message: the form with its price, about the message that was under the cursor when it opened
  const [pricing, setPricing] = useState<{ open: boolean; key: number; about: { projectId: string; name: string; title: string; messageId: number; body: string; signed: NonNullable<typeof signed> } } | null>(null);
  const priceIt = () => {
    const messageId = Number(focusedEntry?.id.replace(/^message-/, ""));
    if (!focused?.stored || !signed || focusedEntry?.kind !== "message" || !Number.isInteger(messageId)) return;
    const about = { projectId: focused.stored.projectId, name: firstName(focusedEntry.author.name), title: focused.title, messageId, body: focusedEntry.body, signed };
    setFocusId(focused.id);
    // closed by accident, it still has what was typed for the same message
    setPricing((p) => ({ open: true, key: p?.about.messageId === messageId ? p.key : (p?.key ?? 0) + 1, about }));
  };
  const { saved: changeSaved } = useChanges(pricing?.about.title ?? "", pricing?.about.name ?? "");

  /** F on a stored message: a reply that says which line it is in, with the reply's own Undo. */
  const fixIt = (label: string) => {
    const line = signed?.lines.find((l) => l.label === label);
    if (!focused?.stored || !thread || !line) return;
    const { projectId, lastMessageId } = focused.stored;
    commit({ kind: "reply", itemId: focused.id, entryId: `local-${++localSeq.current}`, body: fixReply(line), author, atIso: new Date().toISOString(), state: "sending" }, async () => {
      const result = await fixAction({ projectId, lineId: line.id, after: lastMessageId });
      if (result.ok) toast(`Sending your reply to ${to}`, { undo: () => undo(result.messageId, thread.id), ms: 10_000 });
      return result;
    });
  };

  // X on what is broken: the form with what we changed, about the message that was under the cursor when it opened
  const [fixing, setFixing] = useState<{ open: boolean; item: InboxItem; title: string; them: string } | null>(null);
  const canMend = mayReply && Boolean(focused?.broken && focused.stored) && !focused?.answered;
  const mend = () => {
    if (!canMend || !focused) return;
    bump("X");
    setFocusId(focused.id);
    setFixing({ open: true, item: focused, title: focusedEntry?.kind === "message" && focusedEntry.body ? focusedEntry.body : focused.line, them: firstName(focused.sender?.name ?? focused.title) });
  };
  const sayFixed = async (item: InboxItem, them: string, note: string): Promise<Saved> => {
    const { stored, broken } = item;
    if (!stored || !broken) return { ok: false, message: "Didn't save. Try again." };
    const result = await pressAction({ projectId: stored.projectId, act: { kind: "fixed", problem: `m${broken.messageId}`, ...(note && { note }) }, seen: { rev: stored.rev, lastReply: stored.lastMessageId } });
    if (!result.ok) return result;
    const { undo: back } = result;
    toast(`Telling ${them} it's fixed`, {
      ms: 10_000,
      undo: () =>
        startSaving(async () => {
          const r = await undoPressAction({ projectId: stored.projectId, undo: back }).catch(() => ({ ok: false as const, message: "Didn't undo. Try again." }));
          if (!r.ok) toast(r.message);
        }),
    });
    return { ok: true };
  };

  const applyBasis = (kind: Basis, line: string) => {
    if (!focused || !focusedEntry) return;
    setBasisMenu(null);
    setFocusId(focused.id);
    if (focused.stored) return fixIt(line);
    const verdict = kind === "fix" ? `Fix, no charge · covered by ${line}` : `Change CH-${++changeSeq.current} · to price, not in ${line}`;
    commit({ kind: "verdict", itemId: focused.id, state: kind === "fix" ? "fix" : "priced", verdict }, async () => ({ ok: true }));
  };

  const openBasis = (kind: Basis) => {
    if (kind === "price" ? !canPrice : !canFix) return;
    bump(kind === "price" ? "P" : "F");
    if (kind === "price" && focused?.stored) return priceIt();
    // its menu opens beside the message, so the thread has to have arrived
    setThreadOpen(true);
    setTimeout(() => setBasisMenu(kind), threadOpen ? 0 : table.peek);
  };

  const take = () => {
    if (!mayTake || !focused || focused.ownerId !== null || focused.spam) return;
    bump("I");
    setFocusId(focused.id);
    const { stored } = focused;
    // the fixtures start the owner's clock, 4 hours; stored requests have no reply clock yet
    const replyByIso = stored ? null : new Date(Date.parse(data.nowIso) + 4 * 3_600_000).toISOString();
    commit({ kind: "take", itemId: focused.id, ownerId: me, replyByIso }, async () =>
      stored ? editProjectAction({ projectId: stored.projectId, rev: stored.rev, change: { kind: "owner", ownerId: me } }) : { ok: true },
    );
  };

  const setSpam = (item: InboxItem, spam: boolean) => {
    if (!mayReply || !canSpam(item)) return;
    const requestId = item.stored?.requestId;
    // the item leaves this view, so the cursor goes to the one after it
    const at = order.findIndex((i) => i.id === item.id);
    const next = order[at + 1] ?? order[at - 1];
    setFocusId(next?.id ?? null);
    // beside the list the thread shows the next one; on a phone it covers the list, so that comes back
    if (phone || !next) close();
    commit({ kind: "spam", itemId: item.id, spam }, async () => {
      const result: Saved = requestId ? await spamAction({ requestId, spam }) : { ok: true };
      if (result.ok) toast(spam ? "Marked as spam" : "Put back in the Inbox", { undo: () => setSpam(item, !spam) });
      return result;
    });
  };

  const resend = (messageId: number) =>
    startSaving(async () => {
      const result = await retryReplyAction({ messageId }).catch(() => ({ ok: false as const, message: "Didn't send. Try again." }));
      if (!result.ok) toast(result.message);
    });

  const on = basisMenu === null;
  useInboxKey("j, down", () => move(1), [order, cursorId, work], on);
  useInboxKey("k, up", () => move(-1), [order, cursorId, work], on);
  useInboxKey("r", () => write("reply"), [focused, canWrite], on && mayReply);
  useInboxKey("n", () => write("note"), [focused, canWrite], on);
  useInboxKey("p", () => openBasis("price"), [canPrice], on);
  useInboxKey("f", () => openBasis("fix"), [canFix], on);
  useInboxKey("x", () => (onWork ? mayTake && finish(onWork) : mend()), [focused, canMend, onWork], on);
  useInboxKey("i", take, [focused], on);
  useKey(
    "space, enter",
    (e) => {
      if (onInteractive()) return;
      e.preventDefault();
      if (onWork) router.push(workHref(onWork));
      else if (threadOpen) close();
      else if (thread) setThreadOpen(true);
    },
    [threadOpen, thread, onWork],
    on,
  );
  useKey("escape", close, [], on && threadOpen);

  // Cmd K: what the thread's keys and More menu do, for the item under the cursor
  const title = focused && focused.kind !== "event" ? focused.title : null;
  const senderName = focused?.sender?.name ?? "";
  const to = firstName(senderName);
  const isSpam = focused?.spam ?? false;
  const unclaimed = mayTake && focused?.ownerId === null;
  const spammable = mayReply && focused ? canSpam(focused) : false;
  const pageCommands = useMemo(() => (title === null ? null : itemCommands(title, senderName, isSpam, unclaimed, spammable, mayReply, canPrice, canFix, canMend)), [title, senderName, isSpam, unclaimed, spammable, mayReply, canPrice, canFix, canMend]);
  useRegisterPageCommands(pageCommands, (id) => {
    if (id === "reply" || id === "note") write(id);
    else if (id === "price" || id === "fix") openBasis(id);
    else if (id === "mend") mend();
    else if (id === "take") take();
    else if (id === "spam" && focused) setSpam(focused, !focused.spam);
  });

  const owner = focused?.ownerId ? crew.find((c) => c.id === focused.ownerId) : undefined;
  const late = Boolean(focused?.replyByIso && !focused.answered && focused.replyByIso < data.nowIso);
  const replyIn = focused?.replyByIso && !focused.answered ? duration(Date.parse(focused.replyByIso) - Date.parse(data.nowIso)) : null;

  return (
    <div className="pf-inbox">
      <section className="pf-page pf-inbox-list" data-returned={returned} data-thread-open={threadOpen && thread ? "true" : "false"} aria-label="Inbox">
        <header className="pf-head">
          <h1>Inbox</h1>
          <LinkTabs
            label="Views"
            active={view}
            tabs={inboxViews.map((v) => {
              const n = v.id === "spam" ? items.filter((i) => i.spam).length : 0;
              return { id: v.id, label: n > 0 ? `${v.label} ${n}` : v.label, href: v.id === "mine" ? "/admin/inbox" : `/admin/inbox?view=${v.id}` };
            })}
          />
        </header>
        <div className="pf-scroll" ref={scroller} role="listbox" aria-label="Inbox items">
          <Cursor at={cursorId !== undefined ? `[data-row-id="${cursorId}"]` : null} shape={view} />
          {groups.length === 0 && work.length === 0 ? (
            <div className="pf-notice">
              {view === "spam" ? (
                <StateNotice lead={<Icon name="inbox" />} title="No spam" body="Requests you mark as spam are kept here, and can be put back." />
              ) : (
                <StateNotice lead={<Icon name="inbox" />} title={view === "mine" ? "Nothing needs you today" : "Nothing to answer"} body="Requests, what clients write, and your own work that has started show here until they are done." />
              )}
            </div>
          ) : (
            [...before, ...(work.length ? [null] : []), ...groups.filter((g) => !before.includes(g))].map((g) => g === null ? <WorkGroup key="work" work={work} focusedId={onWork?.id} may={mayTake} todayIso={istDate(new Date(data.nowIso))} onFinish={finish} /> : (
              <div key={g.id} data-group-key={g.id} role="group" aria-label={g.label}>
                <div className="gh" data-pf="GroupHeader">
                  <span className="ghg">
                    <StatusGlyph state={g.glyph} />
                  </span>
                  <span className="ghl">{g.label}</span>
                  <span className="ghc">{g.items.length}</span>
                  <span className="ghs" />
                </div>
                {g.items.map((i) => (
                  <InboxRow
                    key={i.id}
                    item={i}
                    project={data.threads.find((t) => t.id === i.threadId)?.title ?? i.title}
                    pressing={isPressing(i, data.nowIso)}
                    focused={i.id === focused?.id}
                    owner={view === "everyone" && i.ownerId !== me ? crew.find((c) => c.id === i.ownerId) : undefined}
                    meta={rowMeta(i, data.nowIso)}
                    onPick={() => {
                      setFocusId(i.id);
                      setMode(mayReply ? "reply" : "note");
                      setThreadOpen(true);
                    }}
                  />
                ))}
              </div>
            ))
          )}
        </div>
      </section>

      <SidePanel open={threadOpen && thread !== undefined} kind="thread">
        {focused && thread && (
        <section className="pf-thread" data-thread-open={threadOpen ? "true" : "false"} aria-label={`${thread.title}, ${thread.label}`}>
          <div className="pf-thread-head">
            <span className="pf-back">
              <IconButton icon="close" label="Back to the inbox" onClick={close} />
            </span>
            {thread.pipelineId ? <Link href={`/admin/projects/${thread.pipelineId}`} className="t underline decoration-transparent underline-offset-4 transition-colors duration-150 hover:decoration-ink-3">{thread.title}</Link> : <span className="t">{thread.title}</span>}
            <span className="l">{thread.label}</span>
            <span className="pf-grow" />
            {focused.spam ? (
              mayReply && <Button onClick={() => setSpam(focused, false)}>Not spam</Button>
            ) : focused.ownerId === null && mayTake ? (
              <Button onClick={take} hint="I" flash={flash.I}>
                Take it
              </Button>
            ) : (
              <span className="k">
                {owner && <Avatar initials={owner.initials} />}
                {focused.ownerId === me ? "Yours" : focused.ownerId === null ? "Nobody has it" : `${owner?.name ?? "Crew"}'s`}
                {late ? " · late" : replyIn && ` · reply in ${replyIn}`}
                {focused.answered && " · answered"}
              </span>
            )}
            {mayReply && !focused.spam && focused.kind !== "event" && canSpam(focused) && (
              <Menu.Root>
                <Menu.Trigger render={<IconButton icon="more" label="More" />} />
                <Menu.Portal>
                  <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
                    <Menu.Popup className="pf-pop pop pop-menu">
                      <Menu.Item className="menu-item" onClick={() => setSpam(focused, true)}>
                        Mark as spam
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            )}
            <span className="pf-thread-close">
              <IconButton icon="close" label="Close" keys={["Esc"]} onClick={close} />
            </span>
          </div>

          <div className="pf-thread-body" ref={body}>
            <div className="pf-thread-entries" ref={reading}>
            {thread.entries.map((e) => {
              const messageId = e.kind === "message" && e.state === "failed" ? e.messageId : undefined;
              const entry = (
                <Entry
                  key={e.id}
                  entry={e}
                  nowIso={data.nowIso}
                  verdict={messageId !== undefined && focused.stored ? `Not sent to ${focused.stored.email}` : undefined}
                  action={
                    e.kind === "message" && e.state === "priced" && focused.stored ? changeLink(focused.stored.projectId) : messageId !== undefined && mayReply && (
                      <Button onClick={() => resend(messageId)} disabled={saving}>
                        Try again
                      </Button>
                    )
                  }
                />
              );
              if (e.id !== focused.messageId || e.kind !== "message" || e.crew || focused.answered || focused.spam) return entry;
              return (
                <div key={e.id} className="pf-focus-msg">
                  <Entry entry={e} nowIso={data.nowIso} action={e.state === "priced" && focused.stored && changeLink(focused.stored.projectId)} />
                  <div className="pf-keys">
                    {canMend && (
                      <button type="button" className="k" onClick={mend}>
                        <Kbd k="X" flash={flash.X} />
                        Mark it fixed
                      </button>
                    )}
                    {canPrice &&
                      (focused.stored ? (
                        <button type="button" className="k" onClick={() => openBasis("price")}>
                          <Kbd k="P" flash={flash.P} />
                          Price this
                        </button>
                      ) : (
                        <BasisMenu kind="price" lines={thread.basis} open={basisMenu === "price"} onOpenChange={(o) => setBasisMenu(o ? "price" : null)} onPick={(l) => applyBasis("price", l)} flash={flash.P} />
                      ))}
                    {canFix && <BasisMenu kind="fix" lines={signed ? [...new Set(signed.lines.map((l) => l.label))] : thread.basis} open={basisMenu === "fix"} onOpenChange={(o) => setBasisMenu(o ? "fix" : null)} onPick={(l) => applyBasis("fix", l)} flash={flash.F} />}
                    {mayReply && (
                      <button type="button" className="k" onClick={() => write("reply")}>
                        <Kbd k="R" flash={flash.R} />
                        Reply
                      </button>
                    )}
                    <button type="button" className="k" onClick={() => write("note")}>
                      <Kbd k="N" flash={flash.N} />
                      Crew note
                    </button>
                  </div>
                </div>
              );
            })}
            </div>
          </div>

          {canWrite && (
            <div className="pf-thread-foot">
              <SwitchTabs
                label="Write"
                className="pf-tabs"
                active={mode}
                onChange={setMode}
                tabs={[
                  ...(mayReply ? [{ id: "reply" as const, label: `Reply to ${to}` }] : []),
                  { id: "note", label: "Crew note" },
                ]}
              />
              <Composer
                ref={composer}
                tone={mode === "note" ? "note" : "crew"}
                label={mode === "note" ? "Crew note" : `Reply to ${to}`}
                placeholder={mode === "note" ? "Write a note the client never sees" : focused.stored ? `Write to ${focused.stored.email}` : "Write a reply"}
                value={drafts[draftKey] ?? ""}
                onChange={(v) => setDrafts((d) => ({ ...d, [draftKey]: v }))}
                onSend={send}
              />
            </div>
          )}
        </section>
        )}
      </SidePanel>
      {fixing && <FixForm key={fixing.item.broken?.messageId} about={fixing} open={fixing.open} onOpenChange={(open) => setFixing((f) => f && { ...f, open })} onFix={(note) => sayFixed(fixing.item, fixing.them, note)} />}
      {pricing && (
        <ChangeForm
          key={pricing.key}
          projectId={pricing.about.projectId}
          them={pricing.about.name}
          lines={pricing.about.signed.lines}
          ends={pricing.about.signed.ends}
          message={{ id: pricing.about.messageId, body: pricing.about.body }}
          open={pricing.open}
          onOpenChange={(open) => setPricing((p) => p && { ...p, open })}
          onSaved={(done) => {
            // the next one starts empty, even about the same message
            setPricing((p) => p && { ...p, open: false, key: p.key + 1 });
            changeSaved(done);
          }}
        />
      )}
    </div>
  );
}

/** A priced message's change is on its client's page: a draft to go on with, or what became of it. */
const changeLink = (projectId: string) => (
  <ButtonLink tone="ghost" href={`/admin/clients/${projectId}`}>
    Open client
  </ButtonLink>
);

/** Only a request can be spam: not a project we added by hand, nor a client writing from /c. */
const canSpam = (item: InboxItem) => item.spam || !item.stored || (item.stored.requestId !== null && item.kind === "request");

function itemCommands(group: string, sender: string, spam: boolean, unclaimed: boolean, spammable: boolean, mayReply: boolean, canPrice: boolean, canFix: boolean, canMend: boolean): PageCommands {
  const command = (id: string, label: string, lead: CommandLead, keys?: string[]): Command => ({ id: `page-${id}`, group, label, lead, keys, run: { kind: "page", id } });
  if (spam && !mayReply) return { group, hides: [], commands: [] };
  if (spam) return { group, hides: [], commands: [command("spam", "Not spam", { kind: "icon", name: "inbox" })] };
  const commands = [...(mayReply ? [command("reply", `Reply to ${firstName(sender)}`, { kind: "icon", name: "mail" }, ["R"])] : []), command("note", "Crew note", { kind: "icon", name: "file" }, ["N"])];
  if (canMend) commands.push(command("mend", "Mark it fixed", { kind: "icon", name: "check" }, ["X"]));
  if (canPrice) commands.push(command("price", "Price this", { kind: "icon", name: "decision" }, ["P"]));
  if (canFix) commands.push(command("fix", "Fix, no charge", { kind: "icon", name: "check" }, ["F"]));
  if (unclaimed) commands.push(command("take", "Take it", { kind: "icon", name: "user" }, ["I"]));
  if (spammable) commands.push(command("spam", "Mark as spam", { kind: "icon", name: "close" }));
  return { group, hides: [], commands };
}

/** The key does this and nothing else: no letter lands in the composer it opens, no arrow scrolls the list. */
function useInboxKey(combo: string, fn: () => void, deps: unknown[], enabled: boolean) {
  useKey(
    combo,
    (e) => {
      e.preventDefault();
      fn();
    },
    deps,
    enabled,
  );
}

const workHref = (w: MyWork) => `/admin/projects/${w.projectId}/calendar?view=list`;

function InboxRow({ item, project, pressing, focused, owner, meta, onPick }: { item: InboxItem; /** whose project it is about */ project: string; /** late, or nearly */ pressing: boolean; focused: boolean; owner: Crew | undefined; meta: string; onPick: () => void }) {
  return (
    <div className="lr" data-pf="ListRow" data-row-id={item.id} data-state="rest" data-focused={focused ? "true" : "false"} role="option" aria-selected={focused} onClick={onPick}>
      <span className="lrs" />
      <span className="lrl">{item.broken ? <StatusGlyph state={item.broken.blocking ? "failed" : "atrisk"} /> : item.sender ? <Avatar initials={item.sender.initials} /> : item.glyph && <StatusGlyph state={item.glyph} />}</span>
      {/* who, and which project: neither says it alone */}
      <span className="lrt">{item.kind === "event" || !item.sender || item.sender.name === project ? item.title : `${firstName(item.sender.name)}, ${project}`}</span>
      <span className="lrsub">{item.broken?.blocking ? `Can't use the site. ${item.line}` : item.line}</span>
      <span className="lrsp" />
      <span className="lrr">{owner && <Avatar initials={owner.initials} title={owner.name} />}</span>
      <span className={cn("lrm", pressing && "text-state-attention!")}>{meta}</span>
    </div>
  );
}

function Entry({ entry: e, nowIso, verdict, action }: { entry: ThreadEntry; nowIso: string; verdict?: string; action?: ReactNode }) {
  switch (e.kind) {
    case "update":
      return <UpdatePost state={e.health} phase={e.phase} body={e.body} initials={e.author.initials} author={e.author.name} when={messageTime(e.atIso, nowIso)} />;
    case "message":
      return <Message state={e.state} initials={e.author.initials} author={e.author.name} when={messageTime(e.atIso, nowIso)} body={e.body} anchor={e.anchor} verdict={verdict ?? e.verdict} action={action}>{e.pieces && e.pieces.length > 0 && <div className="mt-2"><Pieces pieces={e.pieces} /></div>}</Message>;
    case "note":
      return <Message state={e.state === "sending" ? "sending" : "note"} initials={e.author.initials} author={e.author.name} when={messageTime(e.atIso, nowIso)} body={e.body} />;
    case "event":
      return <EventLine glyph={e.glyph} text={e.text} when={messageTime(e.atIso, nowIso)} />;
  }
}

/**
 * P and F: a fix or a price must point at a line of the accepted proposal (debate result, change requests).
 * The menu opens from its key hint, and the key opens it too.
 */
function BasisMenu({ kind, lines, open, onOpenChange, onPick, flash }: { kind: Basis; lines: string[]; open: boolean; onOpenChange: (o: boolean) => void; onPick: (line: string) => void; flash?: number }) {
  return (
    <Menu.Root open={open} onOpenChange={onOpenChange}>
      <Menu.Trigger className="k">
        <Kbd k={kind === "price" ? "P" : "F"} flash={flash} />
        {kind === "price" ? "Price this" : "Fix, no charge"}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" sideOffset={6} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu">
            <Menu.Group>
              <Menu.GroupLabel className="pf-menu-label">{kind === "price" ? "Not in" : "Covered by"}</Menu.GroupLabel>
              {lines.map((l) => (
                <Menu.Item key={l} className="menu-item" onClick={() => onPick(l)}>
                  {l}
                </Menu.Item>
              ))}
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
