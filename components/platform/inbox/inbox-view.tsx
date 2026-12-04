"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { Button, ButtonLink, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Avatar, Kbd } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { Composer, EventLine, Message, UpdatePost } from "@/components/platform/thread";
import { acknowledge } from "@/lib/platform/fake-server";
import {
  buildInbox,
  duration,
  inboxViews,
  messageTime,
  rowMeta,
  type InboxData,
  type InboxItem,
  type InboxView as View,
  type Person,
  type Thread,
  type ThreadEntry,
} from "@/lib/platform/inbox";

type Crew = { id: string; name: string; initials: string };
type Mode = "reply" | "note";
type Basis = "price" | "fix";

/**
 * A1 Inbox. One list for every channel, grouped by what each item needs, beside the thread of the item under
 * the cursor. J and K move; R replies and N writes a crew note; P prices a message and F marks it a fix at no
 * charge, each against a line of the accepted proposal; I takes an item nobody has.
 *
 * Writes are optimistic: a message shows "Sending" until the server confirms it. Until M1 the server is
 * lib/platform/fake-server.ts, so nothing here survives a reload.
 */
export function InboxView({ data, view, me, crew }: { data: InboxData; view: View; me: string; crew: Crew[] }) {
  const [items, setItems] = useState(data.items);
  const [threads, setThreads] = useState(() => new Map(data.threads.map((t) => [t.id, t])));
  const [focusId, setFocusId] = useState<string | null>(null);
  const [threadOpen, setThreadOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("reply");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [basisMenu, setBasisMenu] = useState<Basis | null>(null);
  const [flash, setFlash] = useState<Record<string, number>>({});
  const changeSeq = useRef(7);
  const localSeq = useRef(0);
  const composer = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLDivElement>(null);

  const meCrew = crew.find((c) => c.id === me);
  const author: Person = { name: meCrew?.name ?? "Crew", initials: meCrew?.initials ?? "" };

  // the cursor rests on the first item until someone moves it; it falls back there when its item leaves the view
  const firstVisible = buildInbox(items, view, me)[0]?.items[0]?.id ?? null;
  const groups = useMemo(() => buildInbox(items, view, me, focusId ?? undefined), [items, view, me, focusId]);
  const order = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const focused = order.find((i) => i.id === focusId) ?? order.find((i) => i.id === firstVisible);
  const thread = focused ? threads.get(focused.threadId) : undefined;
  const focusedEntry = thread?.entries.find((e) => e.id === focused?.messageId);
  const canBasis = !!thread && thread.basis.length > 0 && focusedEntry?.kind === "message" && !focusedEntry.crew && focusedEntry.state === "sent";
  const canWrite = !!focused && focused.kind !== "event";

  const bump = (k: string) => setFlash((f) => ({ ...f, [k]: (f[k] ?? 0) + 1 }));

  const move = (delta: 1 | -1) => {
    if (!focused) return;
    const at = order.findIndex((i) => i.id === focused.id);
    const next = order[Math.min(order.length - 1, Math.max(0, at + delta))];
    if (next) setFocusId(next.id);
    setMode("reply");
  };

  // keep the cursor's row in view, and show the newest entry of the thread it opens
  useEffect(() => {
    if (focused) document.querySelector(`[data-item-id="${CSS.escape(focused.id)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focused]);
  const entryCount = thread?.entries.length ?? 0;
  useEffect(() => {
    body.current?.scrollTo({ top: body.current.scrollHeight });
  }, [thread?.id, entryCount]);

  const patchThread = (id: string, fn: (t: Thread) => Thread) =>
    setThreads((m) => {
      const t = m.get(id);
      return t ? new Map(m).set(id, fn(t)) : m;
    });
  const patchEntry = (threadId: string, entryId: string, fn: (e: ThreadEntry) => ThreadEntry) =>
    patchThread(threadId, (t) => ({ ...t, entries: t.entries.map((e) => (e.id === entryId ? fn(e) : e)) }));
  const patchItem = (id: string, patch: Partial<InboxItem>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  const write = (m: Mode) => {
    if (!canWrite) return;
    setMode(m);
    bump(m === "reply" ? "R" : "N");
    // the key that opened the composer must not land in it
    requestAnimationFrame(() => composer.current?.focus());
  };

  const send = () => {
    if (!focused || !thread) return;
    // pin the cursor here, so the item stays in view once it is answered
    setFocusId(focused.id);
    const text = (drafts[thread.id] ?? "").trim();
    if (!text) return;
    const id = `local-${++localSeq.current}`;
    const atIso = new Date().toISOString();
    const entry: ThreadEntry =
      mode === "note"
        ? { kind: "note", id, author, atIso, body: text, state: "sending" }
        : { kind: "message", id, author, crew: true, atIso, body: text, state: "sending" };
    patchThread(thread.id, (t) => ({ ...t, entries: [...t.entries, entry] }));
    setDrafts((d) => ({ ...d, [thread.id]: "" }));
    const itemId = focused.id;
    void acknowledge().then(() => {
      patchEntry(thread.id, id, (e) => (e.kind === "message" || e.kind === "note" ? { ...e, state: "sent" } : e));
      // a crew reply counts as an answer; a note does not
      if (mode === "reply") patchItem(itemId, { answered: true });
    });
  };

  const applyBasis = (kind: Basis, line: string) => {
    if (!focused || !thread || !focusedEntry) return;
    setBasisMenu(null);
    setFocusId(focused.id);
    if (kind === "fix") {
      patchEntry(thread.id, focusedEntry.id, (e) => (e.kind === "message" ? { ...e, state: "fix", verdict: `Fix, no charge · covered by ${line}` } : e));
      const itemId = focused.id;
      void acknowledge().then(() => patchItem(itemId, { answered: true }));
    } else {
      const ch = ++changeSeq.current;
      patchEntry(thread.id, focusedEntry.id, (e) => (e.kind === "message" ? { ...e, state: "priced", verdict: `Change CH-${ch} · to price, not in ${line}` } : e));
    }
  };

  const openBasis = (kind: Basis) => {
    if (!canBasis) return;
    bump(kind === "price" ? "P" : "F");
    setBasisMenu(kind);
  };

  const take = () => {
    if (!focused || focused.ownerId !== null) return;
    bump("I");
    setFocusId(focused.id);
    // taking it starts the owner's clock: 4 working hours, counted here as 4 hours until working hours exist
    patchItem(focused.id, { ownerId: me, replyByIso: new Date(Date.parse(data.nowIso) + 4 * 3_600_000).toISOString() });
  };

  const on = basisMenu === null;
  useKey("j, down", () => move(1), on, [order, focused]);
  useKey("k, up", () => move(-1), on, [order, focused]);
  useKey("r", () => write("reply"), on, [focused, canWrite]);
  useKey("n", () => write("note"), on, [focused, canWrite]);
  useKey("p", () => openBasis("price"), on, [canBasis]);
  useKey("f", () => openBasis("fix"), on, [canBasis]);
  useKey("i", take, on, [focused]);

  const owner = focused?.ownerId ? crew.find((c) => c.id === focused.ownerId) : undefined;
  const replyIn = focused?.replyByIso && !focused.answered ? duration(Date.parse(focused.replyByIso) - Date.parse(data.nowIso)) : null;
  const firstName = focused?.sender?.name.split(" ")[0] ?? "";

  return (
    <>
      <section className="pf-page pf-inbox-list" data-thread-open={threadOpen ? "true" : "false"} aria-label="Inbox">
        <header className="pf-head">
          <h1>Inbox</h1>
          {inboxViews.map((v) => {
            const n = v.id === "spam" ? items.filter((i) => i.spam).length : 0;
            return (
              <Link key={v.id} href={v.id === "mine" ? "/admin/inbox" : `/admin/inbox?view=${v.id}`} scroll={false} className="vt" data-pf="ViewTab" data-active={view === v.id ? "true" : "false"} aria-current={view === v.id ? "page" : undefined}>
                {n > 0 ? `${v.label} ${n}` : v.label}
              </Link>
            );
          })}
        </header>
        <div className="pf-scroll" role="listbox" aria-label="Inbox items">
          {groups.length === 0 ? (
            <p className="pf-empty">Nothing here.</p>
          ) : (
            groups.map((g) => (
              <div key={g.id} role="group" aria-label={g.label}>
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
                    focused={i.id === focused?.id}
                    owner={view === "everyone" && i.ownerId !== me ? crew.find((c) => c.id === i.ownerId) : undefined}
                    meta={rowMeta(i, data.nowIso)}
                    onPick={() => {
                      setFocusId(i.id);
                      setMode("reply");
                      setThreadOpen(true);
                    }}
                  />
                ))}
              </div>
            ))
          )}
        </div>
      </section>

      {focused && thread && (
        <section className="pf-thread" data-thread-open={threadOpen ? "true" : "false"} aria-label={`${thread.title}, ${thread.label}`}>
          <div className="pf-thread-head">
            <span className="pf-back">
              <IconButton icon="close" label="Back to the inbox" onClick={() => setThreadOpen(false)} />
            </span>
            <span className="t">{thread.title}</span>
            <span className="l">{thread.label}</span>
            <span className="pf-grow" />
            {focused.ownerId === null ? (
              <Button onClick={take} hint="I" flash={flash.I}>
                Take it
              </Button>
            ) : (
              <span className="k">
                {owner && <Avatar initials={owner.initials} />}
                {focused.ownerId === me ? "Yours" : `${owner?.name ?? "Crew"}'s`}
                {replyIn && ` · reply in ${replyIn}`}
                {focused.answered && " · answered"}
              </span>
            )}
          </div>

          <div className="pf-thread-body" ref={body}>
            {thread.entries.map((e) => {
              const entry = <Entry key={e.id} entry={e} nowIso={data.nowIso} />;
              if (e.id !== focused.messageId || e.kind !== "message" || e.crew || focused.answered) return entry;
              return (
                <div key={e.id} className="pf-focus-msg">
                  <Entry entry={e} nowIso={data.nowIso} />
                  <div className="pf-keys">
                    {canBasis && (
                      <>
                        <BasisMenu kind="price" lines={thread.basis} open={basisMenu === "price"} onOpenChange={(o) => setBasisMenu(o ? "price" : null)} onPick={(l) => applyBasis("price", l)} flash={flash.P} />
                        <BasisMenu kind="fix" lines={thread.basis} open={basisMenu === "fix"} onOpenChange={(o) => setBasisMenu(o ? "fix" : null)} onPick={(l) => applyBasis("fix", l)} flash={flash.F} />
                      </>
                    )}
                    <button type="button" className="k" onClick={() => write("reply")}>
                      <Kbd k="R" flash={flash.R} />
                      Reply
                    </button>
                    <button type="button" className="k" onClick={() => write("note")}>
                      <Kbd k="N" flash={flash.N} />
                      Crew note
                    </button>
                  </div>
                </div>
              );
            })}
            {thread.pipelineId && (
              <p>
                <ButtonLink href={`/admin/pipeline?peek=${thread.pipelineId}`}>Open in Pipeline</ButtonLink>
              </p>
            )}
          </div>

          {canWrite && (
            <div className="pf-thread-foot">
              <div className="pf-tabs" role="tablist" aria-label="Write">
                <button type="button" role="tab" aria-selected={mode === "reply"} className="vt" data-pf="ViewTab" data-active={mode === "reply" ? "true" : "false"} onClick={() => setMode("reply")}>
                  Reply to {firstName}
                </button>
                <button type="button" role="tab" aria-selected={mode === "note"} className="vt" data-pf="ViewTab" data-active={mode === "note" ? "true" : "false"} onClick={() => setMode("note")}>
                  Crew note
                </button>
              </div>
              <Composer
                ref={composer}
                tone={mode === "note" ? "note" : "crew"}
                label={mode === "note" ? "Crew note" : `Reply to ${firstName}`}
                placeholder={mode === "note" ? "Write a note the client never sees" : "Write a reply"}
                value={drafts[thread.id] ?? ""}
                onChange={(v) => setDrafts((d) => ({ ...d, [thread.id]: v }))}
                onSend={send}
              />
            </div>
          )}
        </section>
      )}
    </>
  );
}

/** A single-key shortcut for the inbox. Off while a menu has the keyboard, and never inside a text field. */
function useKey(combo: string, fn: () => void, enabled: boolean, deps: unknown[]) {
  useHotkeys(
    combo,
    (e) => {
      e.preventDefault();
      fn();
    },
    { enabled, enableOnFormTags: false },
    deps,
  );
}

function InboxRow({ item, focused, owner, meta, onPick }: { item: InboxItem; focused: boolean; owner: Crew | undefined; meta: string; onPick: () => void }) {
  return (
    <div className="lr" data-pf="ListRow" data-item-id={item.id} data-state="rest" data-focused={focused ? "true" : "false"} role="option" aria-selected={focused} onClick={onPick}>
      <span className="lrs" />
      <span className="lrl">{item.sender ? <Avatar initials={item.sender.initials} /> : item.glyph && <StatusGlyph state={item.glyph} />}</span>
      <span className="lrt">{item.title}</span>
      <span className="lrsub">{item.line}</span>
      <span className="lrsp" />
      <span className="lrr">{owner && <Avatar initials={owner.initials} title={owner.name} />}</span>
      <span className="lrm">{meta}</span>
    </div>
  );
}

function Entry({ entry: e, nowIso }: { entry: ThreadEntry; nowIso: string }) {
  switch (e.kind) {
    case "update":
      return <UpdatePost state={e.health} phase={e.phase} body={e.body} initials={e.author.initials} author={e.author.name} when={messageTime(e.atIso, nowIso)} />;
    case "message":
      return <Message state={e.state} initials={e.author.initials} author={e.author.name} when={messageTime(e.atIso, nowIso)} body={e.body} anchor={e.anchor} verdict={e.verdict} />;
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
