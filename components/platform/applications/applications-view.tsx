"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { changeApplicationAction, deleteApplicationAction, noteApplicationAction, replyApplicationAction, retryReplyAction, undoReplyAction } from "@/app/(platform)/admin/applications/actions";
import { useMay } from "@/components/platform/access";
import { Cursor } from "@/components/platform/cursor";
import { FormDialog } from "@/components/platform/form-dialog";
import { Icon } from "@/components/platform/icon";
import { MorphSheet } from "@/components/platform/morph-sheet";
import { OwnerPicker } from "@/components/platform/pipeline/owner-picker";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { Avatar, StateNotice } from "@/components/platform/primitives";
import { SidePanel } from "@/components/platform/side-panel";
import { MorphGlyph, StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useIsPhone, useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { LinkTabs } from "@/components/platform/view-tabs";
import { applyChange, groupsOf, stepGlyph, stepLabel, views, type Application, type ApplicationsData, type Change, type Note, type Reply, type View } from "@/lib/applications/application";
import type { Command } from "@/lib/platform/commands";
import { firstName } from "@/lib/platform/format";
import { rowTime } from "@/lib/platform/inbox";
import { onInteractive } from "@/lib/platform/keys";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { notSaved } from "@/lib/server/saved";
import { ApplicantPeek, StepPicker, type Mode } from "./peek";
import "./applications.css";

/** What shows before the server has answered. */
type Local = { id: number } & ({ change: Change } | { note: Note } | { reply: Reply });
const applyLocal = (all: Application[], l: Local): Application[] =>
  all.map((a) => {
    if (a.id !== l.id) return a;
    if ("change" in l) return applyChange(a, l.change);
    if ("note" in l) return { ...a, notes: [...a.notes, l.note] };
    return { ...a, step: a.step === "new" ? "talking" : a.step, ownerId: a.ownerId ?? l.reply.author.id, replies: [...a.replies, l.reply] };
  });

const didntSave = () => notSaved("Didn't save. Check your connection and try again.");

/** The key does this and nothing else: no letter lands in the composer it opens. */
function usePress(key: string, run: () => void, deps: unknown[], enabled: boolean) {
  useKey(key, (e) => {
    e.preventDefault();
    run();
  }, deps, enabled);
}

/**
 * A13 Applications: who has applied, by step. J and K move, Space opens one beside the list, N writes a crew note, R
 * replies by email, S sets the step, I takes it and A gives it to someone. Anyone in the crew reads and notes; the rest
 * takes "clients", and deleting is an admin's. A change shows at once and rolls back with a toast when it is refused.
 */
export function ApplicationsView({ data, view, me }: { data: ApplicationsData; view: View; me: string }) {
  const { crew, nowIso, live } = data;
  const mayMove = useMay("clients");
  const admin = useMay("people");
  const [all, applyNow] = useOptimistic(data.applications, applyLocal);
  const groups = useMemo(() => groupsOf(all, view, me), [all, view, me]);
  const order = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  const [, start] = useTransition();
  useRefresh(live);

  const [focusId, setFocusId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  // a reply and a note are two drafts, so a note half-written never turns up in the box that goes to them
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const focused = order.find((a) => a.id === focusId);

  useRowMotion(scroller, order, view);
  useEffect(() => {
    if (focusId) scroller.current?.querySelector(`[data-row-id="${focusId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);

  // the newest rev known of each, from the page or an edit's answer: two quick keys, or an Undo from an older toast
  const known = useRef(new Map<number, number>());
  useLayoutEffect(() => {
    for (const a of data.applications) known.current.set(a.id, Math.max(a.rev, known.current.get(a.id) ?? 0));
  }, [data.applications]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const change = (a: Application, to: Change, said: string, undo?: Change) =>
    start(async () => {
      applyNow({ id: a.id, change: to });
      const sent = queue.current.then(async () => {
        const result = await changeApplicationAction({ id: a.id, rev: known.current.get(a.id) ?? a.rev, change: to }).catch(didntSave);
        if (result.ok) known.current.set(a.id, result.rev);
        return result;
      });
      queue.current = sent;
      const result = await sent;
      if (!result.ok) return toast(result.message);
      toast(said, { about: a.name, undo: undo && (() => change(a, undo, "Put back")) });
    });
  const setStep = (a: Application, step: Application["step"]) => {
    if (live && mayMove && a.step !== step) change(a, { kind: "step", step }, `Moved to ${stepLabel[step]}`, { kind: "step", step: a.step });
  };
  const setOwner = (a: Application, ownerId: string | null) => {
    if (live && mayMove && a.ownerId !== ownerId) change(a, { kind: "owner", ownerId }, ownerId ? `Given to ${crew.find((c) => c.id === ownerId)?.name ?? "someone"}` : "Nobody has it", { kind: "owner", ownerId: a.ownerId });
  };

  const key = (m: Mode, id: number) => `${m}:${id}`;
  const restore = (m: Mode, id: number, text: string) => setDrafts((d) => (d[key(m, id)]?.trim() ? d : { ...d, [key(m, id)]: text }));
  const undoReply = (a: Application, replyId: number) =>
    start(async () => {
      const result = await undoReplyAction({ replyId }).catch(didntSave);
      if (!result.ok) return toast(result.message);
      restore("reply", a.id, result.body);
      setFocusId(a.id);
      setOpen(true);
      setMode("reply");
    });
  const send = (a: Application) => {
    const author = crew.find((c) => c.id === me);
    const body = (mode && drafts[key(mode, a.id)]?.trim()) || "";
    if (!mode || !body || !author) return;
    const entry = { id: -1, author, body, atIso: new Date().toISOString() };
    setDrafts((d) => ({ ...d, [key(mode, a.id)]: "" }));
    setMode(null);
    start(async () => {
      applyNow(mode === "note" ? { id: a.id, note: entry } : { id: a.id, reply: { ...entry, state: "sending" } });
      if (mode === "note") {
        const result = await noteApplicationAction({ id: a.id, body }).catch(didntSave);
        if (result.ok) return;
        restore(mode, a.id, body);
        return toast(result.message);
      }
      const result = await replyApplicationAction({ id: a.id, body, after: a.replies.at(-1)?.id ?? null }).catch(didntSave);
      if (result.ok) return toast(`Sending your reply to ${firstName(a.name)}`, { undo: () => undoReply(a, result.replyId), ms: 10_000 });
      restore(mode, a.id, body);
      toast(result.message);
    });
  };
  const retry = (replyId: number) =>
    start(async () => {
      const result = await retryReplyAction({ replyId }).catch(didntSave);
      if (!result.ok) toast(result.message);
    });

  const write = (m: Mode) => {
    if (!focused || !live || (m === "reply" && !mayMove)) return;
    setOpen(true);
    setMode(m);
    // the key that opened the composer must not land in it
    requestAnimationFrame(() => composer.current?.focus({ preventScroll: true }));
  };
  const show = (id: number) => {
    if (id !== focusId) setMode(null);
    setFocusId(id);
    setOpen(true);
  };
  const close = useCallback(() => {
    setOpen(false);
    setMode(null);
  }, []);
  const move = (delta: 1 | -1) => (e: KeyboardEvent) => {
    e.preventDefault();
    const at = order.findIndex((a) => a.id === focusId);
    const next = at === -1 ? (delta === 1 ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, at + delta));
    setMode(null);
    setFocusId(order[next]?.id ?? null);
  };

  // the step and the owner open beside what was pressed: the row, or the peek's own row
  const [picker, setPicker] = useState<{ what: "step" | "owner"; id: number; anchor: Element | null } | null>(null);
  const pick = (what: "step" | "owner", anchor?: Element) => {
    if (!focused || !live || !mayMove) return;
    setPicker({ what, id: focused.id, anchor: anchor ?? scroller.current?.querySelector(`[data-row-id="${focused.id}"] ${what === "step" ? ".lrl" : ".lrm"}`) ?? null });
  };
  const picking = picker && all.find((a) => a.id === picker.id);

  const [deleting, setDeleting] = useState<{ a: Application; open: boolean } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const on = picker === null;
  const canMove = on && live && mayMove && focused !== undefined;
  useKey("j, down", move(1), [order, focusId], on);
  useKey("k, up", move(-1), [order, focusId], on);
  useKey("space, enter", (e) => {
    if (onInteractive()) return;
    e.preventDefault();
    if (open && focused) close();
    else if (focused ?? order[0]) show((focused ?? order[0])?.id ?? 0);
  }, [open, focused, order], on);
  useKey("escape", () => {
    if (mode) setMode(null);
    else if (open) close();
    else setFocusId(null);
  }, [mode, open], on);
  usePress("n", () => write("note"), [focused], on && live);
  usePress("r", () => write("reply"), [focused], canMove);
  usePress("s", () => pick("step"), [focused], canMove);
  usePress("a", () => pick("owner"), [focused], canMove);
  usePress("i", () => focused && setOwner(focused, me), [focused], canMove);

  const name = focused?.name;
  const taken = focused?.ownerId === me;
  const commands = useMemo(() => {
    if (!name || !live) return null;
    const command = (id: string, label: string, icon: "mail" | "file" | "arrow" | "user" | "close", keys?: string[]): Command => ({ id: `page-${id}`, group: name, label, lead: { kind: "icon", name: icon }, keys, run: { kind: "page", id } });
    const list = [command("note", "Crew note", "file", ["N"])];
    if (mayMove) list.unshift(command("reply", `Reply to ${firstName(name)}`, "mail", ["R"]));
    if (mayMove) list.push(command("step", "Set step", "arrow", ["S"]));
    if (mayMove && !taken) list.push(command("take", "Take it", "user", ["I"]));
    if (mayMove) list.push(command("owner", "Set owner", "user", ["A"]));
    if (admin) list.push(command("delete", "Delete application", "close"));
    return { group: name, commands: list, hides: [] };
  }, [name, live, mayMove, taken, admin]);
  useRegisterPageCommands(commands, (id) => {
    if (!focused) return;
    if (id === "note" || id === "reply") write(id);
    else if (id === "step" || id === "owner") pick(id);
    else if (id === "take") setOwner(focused, me);
    else if (id === "delete") setDeleting({ a: focused, open: true });
  });

  // the column keeps who it showed while it closes
  const [last, setLast] = useState<number | null>(null);
  if (focused && focused.id !== last) setLast(focused.id);
  const shown = all.find((a) => a.id === (focused?.id ?? last));
  const phone = useIsPhone();
  const wanted = open && focused !== undefined;
  const row = useCallback(() => (focusId ? (scroller.current?.querySelector(`[data-row-id="${focusId}"]`) ?? null) : null), [focusId]);
  const peek = shown && (
    <ApplicantPeek
      application={shown}
      owner={crew.find((c) => c.id === shown.ownerId)}
      me={me}
      nowIso={nowIso}
      position={order.indexOf(shown)}
      live={live}
      mayMove={live && mayMove}
      mayDelete={live && admin}
      mode={mode}
      draft={mode ? (drafts[key(mode, shown.id)] ?? "") : ""}
      onDraft={(text) => mode && setDrafts((d) => ({ ...d, [key(mode, shown.id)]: text }))}
      composer={composer}
      onWrite={(m) => (m ? write(m) : setMode(null))}
      onSend={() => send(shown)}
      onRetry={retry}
      onStep={(step) => setStep(shown, step)}
      onTake={() => setOwner(shown, me)}
      onPick={pick}
      onDelete={() => setDeleting({ a: shown, open: true })}
      onClose={close}
    />
  );

  return (
    <>
      <section className="pf-page" aria-label="Applications">
        <header className="pf-head">
          <h1>Applications</h1>
          <LinkTabs label="Views" active={view} tabs={views.map((v) => ({ id: v.id, label: v.label, href: v.id === "all" ? "/admin/applications" : `/admin/applications?view=${v.id}` }))} />
        </header>
        <div className="pf-scroll" ref={scroller} role="listbox" aria-label="Applications">
          <Cursor at={focusId ? `[data-row-id="${focusId}"]` : null} shape={view} />
          {all.length === 0 ? (
            <div className="pf-notice">
              <StateNotice lead={<Icon name="application" />} title="No applications yet" body="They come from the form at /apply." />
            </div>
          ) : order.length === 0 ? (
            <p className="pf-empty">None of them are yours.</p>
          ) : (
            groups.map((g) => (
              <div key={g.step} data-group-key={g.step} role="group" aria-label={stepLabel[g.step]}>
                <div className="gh" data-pf="GroupHeader">
                  <span className="ghg">
                    <StatusGlyph state={stepGlyph[g.step]} />
                  </span>
                  <span className="ghl">{stepLabel[g.step]}</span>
                  <span className="ghc">{g.rows.length}</span>
                  <span className="ghs" />
                </div>
                {g.rows.map((a) => {
                  const owner = crew.find((c) => c.id === a.ownerId);
                  return (
                    <div key={a.id} className="lr" data-pf="ListRow" data-row-id={a.id} data-state="rest" data-focused={a.id === focusId ? "true" : "false"} role="option" aria-selected={a.id === focusId} onClick={() => show(a.id)}>
                      <span className="lrs" />
                      <span className="lrl">
                        <MorphGlyph state={stepGlyph[a.step]} />
                      </span>
                      <span className="lrt">{a.name}</span>
                      <span className="lrsub">{a.role}</span>
                      <span className="lrsp" />
                      <span className="lrr">{owner && <Avatar initials={owner.initials} title={owner.name} />}</span>
                      <span className="lrm">{rowTime(a.atIso, nowIso)}</span>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </section>

      <SidePanel open={wanted && !phone} kind="peek">
        {peek}
      </SidePanel>
      <MorphSheet open={wanted && phone} onClose={close} origin={row} label={shown?.name ?? "Application"}>
        {peek}
      </MorphSheet>

      {picker && picking && picker.what === "owner" && (
        <OwnerPicker
          open
          onOpenChange={(o) => !o && setPicker(null)}
          anchor={picker.anchor}
          crew={crew}
          current={picking.ownerId}
          onPick={(ownerId) => {
            setOwner(picking, ownerId);
            setPicker(null);
          }}
        />
      )}
      {picker && picking && picker.what === "step" && (
        <StepPicker
          onClose={() => setPicker(null)}
          anchor={picker.anchor}
          current={picking.step}
          onPick={(step) => {
            setStep(picking, step);
            setPicker(null);
          }}
        />
      )}
      {deleting && (
        <FormDialog
          title={`Delete ${deleting.a.name}'s application?`}
          open={deleting.open}
          onOpenChange={(o) => setDeleting({ ...deleting, open: o })}
          submit="Delete for good"
          onSubmit={() => deleteApplicationAction({ id: deleting.a.id })}
          onSaved={() => {
            close();
            setFocusId(null);
            toast("Application deleted");
          }}
          error={deleteError}
          onError={setDeleteError}
        >
          <p className="pf-form-note">What they sent, the crew notes and our replies go with it. A reply that hasn&apos;t gone yet won&apos;t. This can&apos;t be undone.</p>
        </FormDialog>
      )}
    </>
  );
}
