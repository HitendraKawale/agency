"use client";

import { useState } from "react";
import { addDecisionAction } from "@/app/(platform)/admin/decisions/actions";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, TextArea } from "@/components/platform/primitives";
import { AGENCY, LIMITS, type About, type Decision } from "@/lib/decisions/decision";

/** What a decision is about: the agency, or a project. "" is the agency. */
export function AboutChoice({ projects, value, onChange }: { projects: readonly About[]; value: About | null; onChange: (about: About | null) => void }) {
  const all = value && !projects.some((p) => p.id === value.id) ? [value, ...projects] : projects;
  return (
    <Choice
      name="About"
      align="start"
      closeOnPick
      value={value?.id ?? ""}
      label={value?.name ?? AGENCY}
      options={[{ value: "", label: AGENCY }, ...all.map((p) => ({ value: p.id, label: p.name }))]}
      onChange={(id) => onChange(all.find((p) => p.id === id) ?? null)}
    />
  );
}

/**
 * New decision (C): a title, what it is about and why it came up; the rest is written on its page. With `replaces` it is
 * the newer version of that one, which stays in force until this is decided.
 */
export function NewDecision({ projects, replaces, open, onOpenChange, onAdded }: { projects: readonly About[]; replaces?: Decision; open: boolean; onOpenChange: (open: boolean) => void; onAdded: (id: number) => void }) {
  const [title, setTitle] = useState("");
  const [about, setAbout] = useState<About | null>(replaces?.project ?? null);
  const [context, setContext] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <FormDialog
      title={replaces ? "Replace with a newer one" : "New decision"}
      subtitle={replaces ? `"${replaces.title}" stays in force until the new one is decided` : undefined}
      open={open}
      onOpenChange={onOpenChange}
      submit="Open decision"
      onSubmit={() =>
        addDecisionAction({ words: { title, context, decided: "", consequences: "" }, projectId: about?.id ?? null, ...(replaces && { replaces: { id: replaces.id, rev: replaces.rev } }) })
      }
      onSaved={({ id }) => {
        setTitle("");
        setContext("");
        onAdded(id);
      }}
      error={error}
      onError={setError}
    >
      <div className="pf-form-wide">
        <Field label="What needs deciding" inputMode="text" required maxLength={LIMITS.title} autoComplete="off" value={title} onChange={setTitle} />
      </div>
      <div className="fd pf-form-wide" data-pf="Field">
        <span className="fdl">About</span>
        <span>
          <AboutChoice projects={projects} value={about} onChange={setAbout} />
        </span>
      </div>
      <TextArea label="Why it came up" maxLength={LIMITS.context} value={context} onChange={setContext} />
    </FormDialog>
  );
}
