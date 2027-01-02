"use client";

// Telling the client how it is going: the one form for it, opened from the Overview, Activity, the status menu and U. It says who
// hears and when before it is posted. At risk and Late move the phase's end, and are emailed at once; the rest go in the digest.
import { useState } from "react";
import { Choice } from "@/components/platform/choice";
import { FormDialog } from "@/components/platform/form-dialog";
import { Field, TextArea } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { addDays, firstName, shortDate } from "@/lib/platform/format";
import { weekday } from "@/lib/platform/project";
import { cn } from "@/lib/utils";
import { healths, healthWord, MAX_UPDATE, updateProblem, type Health } from "@/lib/work/plan";
import { useProject } from "./project-provider";

/** The next of the two mornings the digest goes out on (lib/jobs/due.ts). */
const digestDay = (todayIso: string) => {
  const next = [1, 2, 3, 4, 5].map((n) => addDays(todayIso, n)).find((d) => [1, 4].includes(weekday(d)))!;
  return weekday(next) === 1 ? "Tuesday" : "Friday";
};

export function UpdateForm({ onClose }: { onClose: () => void }) {
  const { work, act, them, row, live, digest, todayIso } = useProject();
  const now = work?.phases.find((p) => p.state === "now") ?? work?.phases.at(-1);
  const [health, setHealth] = useState<Health>("ontrack");
  const [phaseId, setPhase] = useState(now?.id ?? "");
  const [body, setBody] = useState("");
  const [movedTo, setMovedTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!work || !now) return null;
  const phase = work.phases.find((p) => p.id === phaseId) ?? now;
  const name = firstName(them.name);
  const told = live && !row.sharedIso ? `${name} can't see this project yet, so nobody is told.` : health !== "ontrack" ? `We email ${name} at once.` : digest ? `${name} gets it in ${digestDay(todayIso)}'s email.` : `${name} sees it on their page. No email goes.`;
  const post = async () => {
    const update = { phaseId: phase.id, health, body: body.trim(), movedTo: health === "ontrack" ? null : movedTo || null };
    const why = updateProblem(work, update, todayIso);
    return why ? { ok: false as const, message: why } : act({ kind: "update", phase: phase.name, ...update }, "Update posted", true);
  };
  return (
    <FormDialog title={`Update ${name}`} open onOpenChange={(o) => !o && onClose()} submit="Post it" onSubmit={post} error={error} onError={setError} foot={told}>
      <div className="pf-form-wide flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="How it is going">
        {healths.map((h) => (
          <button key={h} type="button" role="radio" aria-checked={h === health} onClick={() => setHealth(h)} className={cn("flex h-8 items-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-colors duration-150 hover:duration-0 max-md:h-10", h === health ? "bg-raised-hover text-ink" : "text-faint hover:text-ink")}>
            <StatusGlyph state={h} />
            {healthWord[h]}
          </button>
        ))}
        <span className="ml-auto">
          <Choice name="Phase" closeOnPick value={phase.id} label={phase.name} options={work.phases.filter((p) => p.state !== "next" || p.id === phase.id).map((p) => ({ value: p.id, label: p.name }))} onChange={setPhase} />
        </span>
      </div>
      <div className="pf-form-wide">
        <TextArea label="What changed, and what happens next" value={body} onChange={setBody} maxLength={MAX_UPDATE} />
      </div>
      {health !== "ontrack" && (
        <div className="pf-form-wide">
          <Field label={`${phase.name} now ends${phase.endIso ? `, not ${shortDate(phase.endIso)}` : ""}`} type="date" value={movedTo} onChange={setMovedTo} />
        </div>
      )}
    </FormDialog>
  );
}
