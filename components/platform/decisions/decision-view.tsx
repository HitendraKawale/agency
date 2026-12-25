"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { commentAction, decideAction, editDecisionAction, reopenDecisionAction } from "@/app/(platform)/admin/decisions/actions";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { MorphGlyph } from "@/components/platform/status-glyph";
import { Composer, Message } from "@/components/platform/thread";
import { toast } from "@/components/platform/toast";
import { useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { AGENCY, LIMITS, parts, stateGlyph, stateLabel, type About, type Comment, type Decision, type Words } from "@/lib/decisions/decision";
import type { Command } from "@/lib/platform/commands";
import { istDate, shortDate } from "@/lib/platform/format";
import { messageTime } from "@/lib/platform/inbox";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { wordmark } from "@/lib/platform/pdf/noir";
import type { Crew } from "@/lib/platform/pipeline";
import { notSaved } from "@/lib/server/saved";
import { AboutChoice, NewDecision } from "./new-decision";
import "./decisions.css";

type Draft = { words: Words; about: About | null; /** the version these words were started from */ rev: number };
const day = (iso: string) => {
  const d = istDate(new Date(iso));
  return `${shortDate(d)} ${d.slice(0, 4)}`;
};
const didntSave = () => notSaved("Didn't save. Check your connection and try again.");

/**
 * One decision (A14): the page as it was written, and what the crew said beside it. While it is open its author or an admin
 * edits it in place (E) and decides it (D); once decided it stays, and can be replaced by a newer one or opened again.
 */
export function DecisionView({ decision: d, projects, nowIso, me, editable }: { decision: Decision; projects: About[]; nowIso: string; me: Crew; /** its author, or an admin */ editable: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const [comments, addNow] = useOptimistic(d.comments, (all, c: Comment) => [...all, c]);
  const [text, setText] = useState("");
  const [replacing, setReplacing] = useState(false);
  const composer = useRef<HTMLTextAreaElement>(null);
  const title = useRef<HTMLTextAreaElement>(null);
  useRefresh(true);

  const canEdit = editable && d.state === "open";
  const canSettle = editable && d.state === "decided" && d.newer === null;
  const editing = draft !== null;

  const edit = () => {
    if (!canEdit || editing) return;
    setError(null);
    setDraft({ words: { title: d.title, context: d.context, decided: d.decided, consequences: d.consequences }, about: d.project, rev: d.rev });
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  };
  const dirty = draft !== null && (draft.about?.id !== d.project?.id || (["title", "context", "decided", "consequences"] as const).some((k) => draft.words[k] !== d[k]));
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [dirty]);

  const save = () => {
    if (!draft || saving) return;
    start(async () => {
      const result = await editDecisionAction({ id: d.id, rev: draft.rev, words: draft.words, projectId: draft.about?.id ?? null }).catch(didntSave);
      if (!result.ok) return setError(result.message);
      setError(null);
      setDraft(null);
    });
  };
  const reopen = (rev: number) =>
    start(async () => {
      const result = await reopenDecisionAction({ id: d.id, rev }).catch(didntSave);
      toast(result.ok ? "Open again" : result.message);
    });
  const settle = () => {
    if (!canEdit || editing || saving) return;
    if (!d.decided) {
      toast("Write what was decided first.");
      return edit();
    }
    start(async () => {
      const result = await decideAction({ id: d.id, rev: d.rev }).catch(didntSave);
      if (!result.ok) return toast(result.message);
      toast("Decided", { about: d.title, undo: () => reopen(result.rev) });
    });
  };
  const comment = () => {
    const body = text.trim();
    if (!body) return;
    setText("");
    start(async () => {
      addNow({ id: -1, author: me, body, atIso: new Date().toISOString() });
      const result = await commentAction({ id: d.id, body }).catch(didntSave);
      if (result.ok) return;
      setText((t) => (t.trim() ? t : body));
      toast(result.message);
    });
  };
  // a key must not land in the field it opens
  useKey("e", (e) => {
    e.preventDefault();
    edit();
  }, [d, editing], canEdit && !editing);
  useKey("d", (e) => {
    e.preventDefault();
    settle();
  }, [d, editing, saving], canEdit && !editing);
  useKey("m", (e) => {
    e.preventDefault();
    composer.current?.focus();
  }, []);
  useKey("escape", () => router.push("/admin/decisions"), [router], !editing);

  const commands = useMemo(() => {
    const command = (id: string, label: string, name: "file" | "check" | "plus" | "decision" | "mail", keys?: string[]): Command => ({ id: `page-${id}`, group: d.title, label, lead: { kind: "icon", name }, keys, run: { kind: "page", id } });
    const list: Command[] = [];
    if (canEdit) list.push(command("edit", "Edit", "file", ["E"]), command("decide", "Decide", "check", ["D"]));
    if (canSettle) list.push(command("replace", "Replace with a newer one", "plus"), command("reopen", "Open it again", "decision"));
    list.push(command("comment", "Comment", "mail", ["M"]));
    return { group: d.title, commands: list, hides: [] };
  }, [d.title, canEdit, canSettle]);
  useRegisterPageCommands(commands, (id) => {
    if (id === "edit") edit();
    else if (id === "decide") settle();
    else if (id === "replace") setReplacing(true);
    else if (id === "reopen") reopen(d.rev);
    else if (id === "comment") composer.current?.focus();
  });

  const set = (words: Partial<Words>) => setDraft((now) => now && { ...now, words: { ...now.words, ...words } });
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      save();
    }
  };

  return (
    <div className="pf-dec">
      <section className="pf-page">
        <header className="pf-head">
          <Link href="/admin/decisions" className="pf-crumb">
            Decisions
          </Link>
          <span className="pf-crumb-sep">
            <Icon name="chevron" />
          </span>
          <h1>{d.title}</h1>
          <span className="pf-grow" />
          {editing ? (
            <>
              <Button tone="ghost" onClick={() => (setDraft(null), setError(null))}>
                Cancel
              </Button>
              <Button tone="primary" hint="⌘↵" onClick={save} disabled={saving}>
                Save
              </Button>
            </>
          ) : (
            <>
              <span className="pf-dec-state">
                <MorphGlyph state={stateGlyph[d.state]} />
                {stateLabel[d.state]}
              </span>
              {canEdit && (
                <>
                  <Button hint="E" onClick={edit}>
                    Edit
                  </Button>
                  <Button tone="primary" hint="D" onClick={settle} disabled={saving}>
                    Decide
                  </Button>
                </>
              )}
              {canSettle && (
                <Menu.Root>
                  <Menu.Trigger render={<IconButton icon="more" label="More" />} />
                  <Menu.Portal>
                    <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
                      <Menu.Popup className="pf-pop pop pop-menu">
                        <Menu.Item className="menu-item" onClick={() => setReplacing(true)}>
                          <span className="grow">Replace with a newer one</span>
                        </Menu.Item>
                        <Menu.Item className="menu-item" onClick={() => reopen(d.rev)}>
                          <span className="grow">Open it again</span>
                        </Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>
              )}
            </>
          )}
        </header>
        {error && (
          <p className="pf-dec-error" role="alert">
            {error}
          </p>
        )}
        <div className="pf-dec-scroll">
          <article className="pf-dec-sheet" onKeyDown={editing ? keys : undefined}>
            <svg viewBox="0 0 1030 240" role="img" aria-label="Blank">
              <path d={wordmark} fillRule="evenodd" />
            </svg>
            {draft ? (
              <div className="pf-dec-about">
                <label>About</label>
                <AboutChoice projects={projects} value={draft.about} onChange={(about) => setDraft((now) => now && { ...now, about })} />
              </div>
            ) : (
              <div className="pf-dec-meta">
                <span>About: {d.project ? <Link href={`/admin/clients/${d.project.id}`}>{d.project.name}</Link> : AGENCY}</span>
                <span>
                  Opened by {d.author.name}, {day(d.atIso)}
                  {d.decidedIso && (
                    <>
                      <br />
                      Decided{d.decidedBy && ` by ${d.decidedBy}`}, {day(d.decidedIso)}
                    </>
                  )}
                </span>
              </div>
            )}
            {draft ? (
              <textarea ref={title} data-title="" rows={1} aria-label="Title" maxLength={LIMITS.title} value={draft.words.title} onChange={(e) => set({ title: e.target.value.replace(/\n/g, " ") })} />
            ) : (
              <h2>{d.title}</h2>
            )}
            {!draft && (d.newer !== null || d.older.length > 0) && (
              <section>
                {d.newer && (
                  <p>
                    {d.state === "replaced" ? "Replaced by " : "In force until this is decided: "}
                    <Link href={`/admin/decisions/${d.newer.id}`}>{d.newer.title}</Link>
                  </p>
                )}
                {d.older.map((o) => (
                  <p key={o.id}>
                    {d.state === "open" ? "Will replace " : "Replaces "}
                    <Link href={`/admin/decisions/${o.id}`}>{o.title}</Link>
                  </p>
                ))}
              </section>
            )}
            {/* once it is decided, a part nobody wrote is left out */}
            {parts.filter((p) => d.state === "open" || d[p.id]).map((p) => (
              <section key={p.id}>
                {draft ? (
                  <>
                    <label htmlFor={`d-${p.id}`}>{p.label}</label>
                    <textarea id={`d-${p.id}`} maxLength={LIMITS[p.id]} value={draft.words[p.id]} onChange={(e) => set({ [p.id]: e.target.value })} />
                  </>
                ) : (
                  <>
                    <h3>{p.label}</h3>
                    {d[p.id] ? <p>{d[p.id]}</p> : <p className="none">Not written yet</p>}
                  </>
                )}
              </section>
            ))}
          </article>
        </div>
      </section>

      <aside className="pf-dec-talk" aria-label="Comments">
        <h2>
          Comments <span>{comments.length || ""}</span>
        </h2>
        <div className="pf-dec-said">
          {comments.length === 0 && <p className="dim">Nobody has said anything yet.</p>}
          {comments.map((c) => (
            <Message key={c.id} state={c.id === -1 ? "sending" : "sent"} initials={c.author.initials} author={c.author.name} when={messageTime(c.atIso, nowIso)} body={c.body} />
          ))}
        </div>
        <div className="pf-dec-write">
          <Composer ref={composer} tone="crew" label="Comment" placeholder="Write a comment" value={text} onChange={setText} onSend={comment} />
        </div>
      </aside>

      {canSettle && <NewDecision key={d.rev} replaces={d} projects={projects} open={replacing} onOpenChange={setReplacing} onAdded={(id) => router.push(`/admin/decisions/${id}`)} />}
    </div>
  );
}
