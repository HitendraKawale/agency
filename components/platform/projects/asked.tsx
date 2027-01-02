"use client";

// What was asked about one part of the contract, and what was answered, under the part itself. Both sides have it. While the
// contract waits for a signature it is open, since the answer may be what they are waiting for; once it is signed it folds away.
import { useState } from "react";
import { Button } from "@/components/platform/button";
import { agoLabel, firstName } from "@/lib/platform/format";
import type { Desk } from "@/lib/platform/desk";
import { Pieces } from "./pieces";
import { useProject } from "./project-provider";
import { Words } from "./words";

export function Asked({ talk, settled, onMore }: { talk: Desk["said"]; /** the contract is signed */ settled: boolean; /** writes about the same thing again */ onMore?: () => void }) {
  const { side, person, yours, lead, open: waiting, answer, writes, todayIso } = useProject();
  const last = talk.at(-1);
  const waits = talk.filter((m) => waiting.some((w) => w.id === m.id));
  const [picked, setOpen] = useState<boolean | null>(null);
  if (!last) return null;
  const open = picked ?? (!settled || waits.length > 0);
  const nameOf = (who: string) => (yours(who) ? "You" : firstName(person(who).name));
  if (!open)
    return (
      <button type="button" aria-expanded={false} onClick={() => setOpen(true)} className="mt-1 flex min-h-8 items-center text-[13px] text-faint underline decoration-ink-4 underline-offset-4 transition-colors duration-150 hover:text-ink max-md:min-h-11">
        {`${nameOf(last.who)} ${last.by === talk[0]!.by && talk.length === 1 ? "asked" : "answered"}, ${agoLabel(last.iso, todayIso).toLowerCase()}`}
      </button>
    );
  return (
    <div className="mt-2.5 rounded-xl bg-raised p-3.5 text-[13px]">
      <ol className="grid gap-3.5">
        {talk.map((m) => (
          <li key={m.id}>
            <p className="flex items-baseline gap-2 text-faint">
              <span className="font-medium text-ink-2">{nameOf(m.who)}</span>
              <time dateTime={m.iso} className="tabular-nums">{m.iso === todayIso ? m.time : agoLabel(m.iso, todayIso)}</time>
            </p>
            {m.text && <Words text={m.text} className="mt-0.5 text-[14px] leading-5 text-ink-1" />}
            {m.pieces.length > 0 && <div className="mt-2"><Pieces pieces={m.pieces} /></div>}
          </li>
        ))}
      </ol>
      {(waits.length > 0 || onMore || settled) && (
        <p className="mt-2 flex min-h-8 flex-wrap items-center gap-x-3 text-faint">
          {waits.length > 0 && side === "client" && <span className="mr-auto">{lead ? `${lead.name} has it` : "We have it"}</span>}
          {waits.length > 0 && side === "crew" && writes && <Button tone="primary" onClick={() => answer(waits.at(-1)!)}>Answer</Button>}
          {onMore && <button type="button" onClick={onMore} className="min-h-8 font-medium text-ink-2 underline decoration-ink-4 underline-offset-4 transition-colors duration-150 hover:text-ink max-md:min-h-11">{waits.length > 0 ? "Add to it" : "Ask more"}</button>}
          {settled && waits.length === 0 && <Button tone="ghost" onClick={() => setOpen(false)}>Fold</Button>}
        </p>
      )}
    </div>
  );
}
