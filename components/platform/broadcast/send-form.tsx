"use client";

import { useState } from "react";
import { cancelBroadcastAction, sendBroadcastAction } from "@/app/(platform)/admin/broadcasts/actions";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { peopleCount, takes, whenLabel, type Person } from "@/lib/broadcasts/audience";
import { addDays, istDate } from "@/lib/platform/format";
import { notSaved } from "@/lib/server/saved";
import { drafts } from "./drafts";
import { PeopleList } from "./people-list";

/** the undo's own deadline: the first email can go 10 seconds after Send (UNDO_MS, lib/jobs/outbox.ts) */
const UNDO_FOR = 10_000;

/** Take it back while it hasn't started, from the toast or the page. */
export async function takeBack(id: number): Promise<void> {
  const result = await cancelBroadcastAction({ id }).catch(() => notSaved("Didn't cancel it. Try again."));
  toast(result.ok ? "It's a draft again. Nothing was sent." : result.message);
}

/** Send, which says exactly who it goes to first: now, or at a time in India. */
export function SendForm({ id, rev, subject, people, nowIso, open, onOpenChange }: { id: number; rev: number; subject: string; people: Person[]; nowIso: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const today = istDate(new Date(nowIso));
  const [later, setLater] = useState(false);
  const [day, setDay] = useState(addDays(today, 1));
  const [time, setTime] = useState("10:00");
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    const at = later ? new Date(`${day}T${time}:00+05:30`) : null;
    if (at && Number.isNaN(at.getTime())) return notSaved("Pick a day and a time.");
    if (at && at.getTime() <= Date.now()) return notSaved("That time has gone. Pick a later one.");
    const flushed = await drafts.flush(id);
    if (!flushed.ok) return flushed;
    const result = await sendBroadcastAction({ id, rev: drafts.revOf(id, rev), seen: people.map((p) => p.email), atIso: at?.toISOString() ?? null });
    return result.ok ? { ...result, atIso: at?.toISOString() ?? null } : result;
  };

  return (
    <FormDialog
      title={`Send to ${peopleCount(people.length)}?`}
      subtitle={subject}
      open={open}
      onOpenChange={onOpenChange}
      submit={later ? "Schedule" : `Send to ${people.length}`}
      onSubmit={send}
      onSaved={({ people: n, atIso }) => {
        if (atIso) toast(`Goes to ${peopleCount(n)} on ${whenLabel(atIso)}`, { undo: () => void takeBack(id) });
        else toast(`Sending to ${peopleCount(n)}`, { undo: () => void takeBack(id), ms: UNDO_FOR });
      }}
      error={error}
      onError={setError}
      foot={[later && "The first ones go within 15 minutes of that.", takes(people.length)].filter(Boolean).join(" ") || null}
    >
      <fieldset className="pf-bills">
        <legend>When</legend>
        <label>
          <input type="radio" name="when" checked={!later} onChange={() => setLater(false)} />
          <span>Now</span>
        </label>
        <label>
          <input type="radio" name="when" checked={later} onChange={() => setLater(true)} />
          <span>At a time</span>
        </label>
      </fieldset>
      {later && (
        <>
          <Field label="Day" type="date" value={day} onChange={setDay} />
          <Field label="Time in India" type="time" value={time} onChange={setTime} />
        </>
      )}
      <div className="pf-form-wide pf-cast-to">
        <PeopleList people={people} />
      </div>
    </FormDialog>
  );
}
