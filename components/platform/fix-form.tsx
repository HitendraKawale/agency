"use client";

// Saying that what a client told us is broken is mended, from the Inbox (X) and the project's Site page. What we changed goes
// in the email that tells them, and beside the problem on their own page.
import { useState } from "react";
import { FormDialog } from "@/components/platform/form-dialog";
import { TextArea } from "@/components/platform/primitives";
import type { Saved } from "@/lib/server/saved";

export type Fixing = { /** what they wrote */ title: string; /** who is told, by first name */ them: string };

/** Give it a `key` for each problem, so the next one starts empty. */
export function FixForm({ about, open, onOpenChange, onFix }: { about: Fixing; open: boolean; onOpenChange: (open: boolean) => void; onFix: (note: string) => Promise<Saved> }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <FormDialog title="Mark it fixed" subtitle={about.title.length > 140 ? `${about.title.slice(0, 139)}…` : about.title} open={open} onOpenChange={onOpenChange} submit={`Tell ${about.them}`} onSubmit={() => onFix(note.trim())} error={error} onError={setError} foot={`We ask ${about.them} if it works now.`}>
      <div className="col-span-full">
        <TextArea label="What did you change? (optional)" value={note} onChange={setNote} maxLength={1000} />
      </div>
    </FormDialog>
  );
}
