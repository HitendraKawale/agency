"use client";

// What can be done on a project from anywhere in it: the command menu's own group for it, and the keys that do the same. The
// work that is left is only listed once something is typed ("done sms"), so the menu opens short.
import { useMemo, useState } from "react";
import { useMay } from "@/components/platform/access";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { useKey } from "@/components/platform/use-key";
import type { Command } from "@/lib/platform/commands";
import { daysWord } from "@/lib/platform/desk";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { daysLate, sections, type SectionId, type Task } from "@/lib/platform/project";
import { UNTITLED } from "@/lib/projects/doc-text";
import { onlyLink } from "@/lib/projects/link-name";
import type { Saved } from "@/lib/server/saved";
import { useDocs } from "./docs";
import { useKeep } from "./keep";
import { useProject } from "./project-provider";
import { TaskForm } from "./task-form";

export function ProjectCommands({ section, onStatus }: { section: SectionId; onStatus: () => void }) {
  const { row, live, writes, write, to, work, postUpdate, tasks, team, leadId, person, facts, theirs, act, href, todayIso, liveIso, resources } = useProject();
  const plans = useMay("projects");
  const { create } = useDocs();
  const priced = useMay("money");
  const [adding, setAdding] = useState<Task | null>(null);
  const [linking, setLinking] = useState(false);
  const add = () => setAdding({ id: `new-${crypto.randomUUID()}`, who: team[0] ?? "", title: "", startIso: todayIso, endIso: todayIso, kind: "work" });
  // the days show once there is a launch day to plan towards
  const mayAdd = plans && (liveIso !== null || tasks.length > 0 || work !== null);
  const writeTo = () => write({ title: `Write to ${to}`, placeholder: "" });
  const updates = work !== null;
  const mayLook = !live || Boolean(row.sharedIso);
  const left = useMemo(() => (plans ? tasks.filter((t) => t.kind === "work" && !t.doneIso).sort((a, b) => a.endIso.localeCompare(b.endIso)) : []), [plans, tasks]);

  const page = useMemo(() => {
    const on = (id: string, label: string, icon: Extract<Command["lead"], { kind: "icon" }>["name"], keys?: string[], keywords?: string): Command => ({ id: `page-${id}`, group: row.name, label, lead: { kind: "icon", name: icon }, keys, keywords, run: { kind: "page", id } });
    const commands: Command[] = [
      ...(writes ? [on("write", `Write to ${to}`, "mail", ["W"], "message reply send")] : []),
      ...(updates ? [on("update", "Post an update", "broadcast", ["U"], "status health late on track at risk")] : []),
      ...(mayAdd ? [on("add", "Add work", "plus", ["N"], "task calendar plan")] : []),
      ...(plans ? [on("doc", "Write a document", "file", ["D"], "resource notes page wiki details"), on("keep", "Keep a link", "link", ["L"], "resource paste save"), on("status", "Change status", "pipeline", ["S"], "step pause close")] : []),
      ...sections.filter((s) => s.id !== section && (priced || (s.id !== "money" && s.id !== "contract"))).map((s): Command => ({ id: `page-${s.id}`, group: row.name, label: `Open ${s.label}`, lead: { kind: "icon", name: "arrow" }, keys: [s.key], keywords: s.id === "contract" ? "proposal signature" : s.id === "calendar" ? "calendar tasks days plan" : undefined, run: { kind: "go", href: href(s.id) } })),
      ...(mayLook ? [{ id: "page-see", group: row.name, label: `See it as ${to}`, lead: { kind: "icon", name: "user" }, keywords: "client view", run: { kind: "go", href: `/c/${row.id}` } } satisfies Command, on("copy", `Copy ${to}'s link`, "link", undefined, "share url")] : []),
      ...resources.filter((r) => r.doc).map((r): Command => ({ id: `page-${r.id}`, group: "Work", label: r.label || UNTITLED, sub: "Document", lead: { kind: "icon", name: "file" }, run: { kind: "go", href: `/admin/projects/${row.id}/docs/${r.doc!.id}` } })),
      ...left.map((t): Command => ({ id: `page-done-${t.id}`, group: "Work", label: `Mark done: ${t.title}`, sub: `${person(t.who).name}${daysLate(t, todayIso) ? `, ${daysWord(daysLate(t, todayIso))} late` : ""}`, lead: { kind: "icon", name: "check" }, keywords: "finish task complete", run: { kind: "page", id: `done:${t.id}` } })),
      ...(plans ? facts.people.filter((p) => !p.off && !theirs(p.id) && p.id !== leadId).map((p): Command => ({ id: `page-lead-${p.id}`, group: "Work", label: `${p.name} leads it`, lead: { kind: "icon", name: "user" }, keywords: "change lead owner give assign", run: { kind: "page", id: `lead:${p.id}` } })) : []),
    ];
    return { group: row.name, hides: [`client-${row.id}`], commands };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `person`, `theirs` and `href` are made anew each time and say the same
  }, [row.id, row.name, writes, to, updates, mayAdd, plans, priced, section, mayLook, left, resources, facts.people, leadId, todayIso]);

  useRegisterPageCommands(page, (id) => {
    const [what, which] = [id.slice(0, id.indexOf(":") + 1), id.slice(id.indexOf(":") + 1)];
    const task = what === "done:" ? tasks.find((t) => t.id === which) : undefined;
    if (id === "write") writeTo();
    else if (id === "update") postUpdate();
    else if (id === "add") add();
    else if (id === "doc") void create();
    else if (id === "keep") setLinking(true);
    else if (id === "status") onStatus();
    else if (id === "copy") void navigator.clipboard.writeText(`${location.origin}/c/${row.id}`).then(() => toast("Copied. They sign in with their email."), () => toast("Your browser didn't let us copy it."));
    else if (task) void act({ kind: "done", task: task.id, on: true }, `${task.title}, done`);
    else if (what === "lead:") void act({ kind: "team", team: [which, ...team.filter((t) => t !== which)] }, `${person(which).name} leads it`);
  });
  const press = (fn: () => void) => (e: KeyboardEvent) => {
    // or the letter lands in the field it opens
    e.preventDefault();
    fn();
  };
  useKey("w", press(writeTo), [to], writes);
  useKey("u", press(postUpdate), [], work !== null);
  useKey("n", press(add), [team, todayIso], mayAdd);
  useKey("d", press(() => void create()), [], plans);
  useKey("l", press(() => setLinking(true)), [], plans);

  return (
    <>
      {adding && <TaskForm key={adding.id} task={adding} isNew onClose={() => setAdding(null)} />}
      {linking && <LinkForm onClose={() => setLinking(false)} />}
    </>
  );
}

function LinkForm({ onClose }: { onClose: () => void }) {
  const { link } = useKeep();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const keep = async (): Promise<Saved> => {
    const url = onlyLink(text);
    if (!url) return { ok: false, message: "Paste a link that starts with https://" };
    link(url);
    return { ok: true };
  };
  return (
    <FormDialog title="Keep a link" open onOpenChange={(o) => !o && onClose()} submit="Keep it" error={error} onError={setError} onSubmit={keep} foot="It goes in Resources, which only we see.">
      <div className="pf-form-wide">
        <Field label="Link" inputMode="text" value={text} onChange={setText} autoComplete="off" />
      </div>
    </FormDialog>
  );
}
