"use client";

import { useState } from "react";
import { Button } from "@/components/platform/button";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field } from "@/components/platform/primitives";
import { firstName } from "@/lib/platform/format";
import type { Task } from "@/lib/platform/project";
import { useProject } from "./project-provider";

/** as long as a bar can say it (lib/projects/desk-write.ts) */
const LONGEST = 80;

/** Work on the calendar: what it is, who does it and its days. `task` is the one to change, or a new one with no title. */
export function TaskForm({ task, isNew, onClose }: { task: Task; isNew: boolean; onClose: () => void }) {
  const { act, facts, theirs, them, person } = useProject();
  const [title, setTitle] = useState(task.title);
  const [who, setWho] = useState(task.who);
  const [from, setFrom] = useState(task.startIso);
  const [to, setTo] = useState(task.endIso);
  const [error, setError] = useState<string | null>(null);
  const crew = facts.people.filter((p) => (!p.off && !theirs(p.id)) || p.id === task.who);
  const save = async () => {
    const why = !title.trim() ? "Say what it is." : !who ? "Pick who does it." : !from || !to ? "Give it a first and a last day." : to < from ? "It ends before it starts." : null;
    if (why) return { ok: false as const, message: why };
    return act({ kind: "plan", task: { ...task, title: title.trim(), who, startIso: from, endIso: to, undated: undefined } }, isNew ? "On the calendar" : "Changed", true);
  };
  return (
    <FormDialog
      title={isNew ? "Add work" : "Change the work"}
      open
      onOpenChange={(o) => !o && onClose()}
      submit={isNew ? "Add it" : "Save"}
      onSubmit={save}
      also={isNew ? undefined : { label: "Take it off", onSubmit: () => act({ kind: "unplan", task: task.id }, `${task.title} is off the calendar`, true) }}
      error={error}
      onError={setError}
      foot={`${firstName(them.name)} sees it on their calendar.`}
    >
      {!isNew && (
        <div className="pf-form-wide">
          <Button
            size="md"
            onClick={() => {
              void act({ kind: "done", task: task.id, on: !task.doneIso }, task.doneIso ? `${task.title}, not done` : `${task.title}, done`);
              onClose();
            }}
          >
            {task.doneIso ? "It isn't done after all" : "It's done"}
          </Button>
        </div>
      )}
      <div className="pf-form-wide">
        <Field label="What" inputMode="text" autoComplete="off" maxLength={LONGEST} value={title} onChange={setTitle} />
      </div>
      <div className="fd pf-form-wide" data-pf="Field">
        <span className="fdl">Who</span>
        <span>
          <Choice name="Who" align="start" closeOnPick value={who} label={who ? person(who).name : "Pick someone"} options={crew.map((p) => ({ value: p.id, label: p.name }))} onChange={setWho} />
        </span>
      </div>
      <Field label="From" type="date" value={from} onChange={(v) => (setFrom(v), v > to && setTo(v))} />
      <Field label="To" type="date" value={to} onChange={setTo} />
    </FormDialog>
  );
}
