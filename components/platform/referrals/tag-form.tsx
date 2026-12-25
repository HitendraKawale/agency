"use client";

import { useState } from "react";
import { tagProjectAction } from "@/app/(platform)/admin/referrals/actions";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { firstName } from "@/lib/platform/format";
import type { ReferrerRecord, Taggable } from "@/lib/referrals/share";
import { notSaved } from "@/lib/server/saved";

/** Tag a project to someone, or take them off it, and say so with an Undo. */
export async function tag({ projectId, from, to, said, about }: { projectId: string; from: string | null; to: string | null; said: string; about: string }) {
  const result = await tagProjectAction({ projectId, from, to }).catch(() => notSaved());
  toast(result.ok ? said : result.message, { about: result.ok ? about : undefined, undo: result.ok ? () => void tag({ projectId, from: to, to: from, said: "Put back", about }) : undefined });
  return result;
}

/** Tag a request (T): say that `referrer` brought one that came in some other way. What is typed narrows the list. */
export function TagForm({ referrer: r, projects, open, onOpenChange }: { referrer: ReferrerRecord; projects: Taggable[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [find, setFind] = useState("");
  const [id, setId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // nobody refers themselves
  const theirs = projects.filter((p) => p.clientId !== r.clientId);
  const words = find.trim().toLowerCase();
  const shown = theirs.filter((p) => p.label.toLowerCase().includes(words));
  // one left is the one they mean
  const picked = shown.find((p) => p.id === id) ?? (shown.length === 1 ? shown[0] : undefined);
  const save = async () => (picked ? tag({ projectId: picked.id, from: null, to: r.id, said: `Tagged to ${r.name}`, about: picked.label }) : notSaved("Pick the one they sent."));
  return (
    <FormDialog title={`Who did ${firstName(r.name)} send?`} open={open} onOpenChange={onOpenChange} submit="Tag it" onSubmit={save} error={error} onError={setError} foot="Whatever this client asks for later counts too.">
      <div className="pf-form-wide">
        <Field label="Find a request" inputMode="text" autoComplete="off" value={find} onChange={setFind} />
      </div>
      <fieldset className="pf-bills pf-ref-list" aria-label="Requests">
        {shown.map((p) => (
          <label key={p.id}>
            <input type="radio" name="request" checked={picked?.id === p.id} onChange={() => setId(p.id)} />
            <span>{p.label}</span>
          </label>
        ))}
        {shown.length === 0 && <p className="pf-ref-none">{theirs.length ? "No request by that name" : "Every request already has a referrer"}</p>}
      </fieldset>
    </FormDialog>
  );
}
