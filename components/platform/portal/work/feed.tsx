"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import { writeAction } from "@/app/(platform)/c/[project]/work";
import { Choice } from "@/components/platform/choice";
import { Composer, Message, UpdatePost } from "@/components/platform/thread";
import { istDate, shortDate } from "@/lib/platform/format";
import { messageTime } from "@/lib/platform/inbox";
import type { Said } from "@/lib/proposals/load";
import { MAX_MESSAGE, type WorkUpdate } from "@/lib/work/plan";
import "@/components/platform/client/work.css";

const PROJECT = "The project";

type Entry = { atIso: string } & ({ kind: "update"; update: WorkUpdate } | { kind: "said"; said: Said; sending?: boolean });

/** "Mon 30 Nov" */
const dayHead = (iso: string) => `${new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })} ${shortDate(iso)}`;

/**
 * The Messages page (C15): our updates and what everyone wrote, in one feed by day, and a box two lines tall to write in. What it
 * is about is picked beside it. `you` is the client when they are the one looking; the crew sees their name and can't write as them.
 */
export function Feed({ projectId, updates, said, anchors, about, you, canWrite, then, nowIso }: { projectId: string; updates: WorkUpdate[]; said: Said[]; anchors: string[]; about: string | null; you: { name: string; initials: string } | null; canWrite: boolean; /** what happens after they write */ then: string; nowIso: string }) {
  const [sent, addSent] = useOptimistic<Said[], Said>([], (list, m) => [...list, m]);
  const [, startSending] = useTransition();
  const [anchor, setAnchor] = useState(about ?? PROJECT);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  const entries: Entry[] = [
    ...updates.map((update): Entry => ({ kind: "update", update, atIso: update.atIso })),
    ...said.map((m): Entry => ({ kind: "said", said: m, atIso: m.atIso })),
    ...sent.map((m): Entry => ({ kind: "said", said: m, atIso: m.atIso, sending: true })),
  ].sort((a, b) => a.atIso.localeCompare(b.atIso));
  const days = Map.groupBy(entries, (e) => istDate(new Date(e.atIso)));

  const send = () => {
    const words = body.trim();
    if (!words || !you) return;
    setError(null);
    setBody("");
    startSending(async () => {
      const picked = anchor === PROJECT ? null : anchor;
      addSent({ id: -Date.now(), from: "client", name: you.name, initials: you.initials, kind: "message", anchor: picked, body: words, atIso: new Date().toISOString() });
      const result = await writeAction({ projectId, anchor: picked, body: words }).catch(() => ({ ok: false as const, message: "Didn't send. Try again." }));
      if (result.ok) return;
      setError(result.message);
      // unless they have started another
      setBody((now) => now || words);
    });
  };

  return (
    <>
      <div className="pf-c-feed">
        {entries.length === 0 && <p className="pf-c-text">Nothing here yet.</p>}
        {[...days].map(([day, list]) => (
          <section key={day} aria-label={dayHead(day)}>
            <h2>{dayHead(day)}</h2>
            {list.map((e) =>
              e.kind === "update" ? (
                <UpdatePost key={`u${e.update.id}`} state={e.update.health} phase={e.update.movedTo ? `${e.update.phase}, now ends ${shortDate(e.update.movedTo)}` : e.update.phase} body={e.update.body} initials={e.update.initials} author={e.update.author} when={messageTime(e.atIso, nowIso)} />
              ) : (
                <Message key={`m${e.said.id}`} state={e.sending ? "sending" : "sent"} initials={e.said.initials} author={e.said.from === "client" && you ? "You" : e.said.name} when={messageTime(e.atIso, nowIso)} body={e.said.body} anchor={e.said.anchor ?? undefined} />
              ),
            )}
          </section>
        ))}
      </div>
      {canWrite && (
        <div className="pf-c-write">
          <Composer
            ref={field}
            tone="client"
            label="Write to the crew"
            placeholder="Write to the crew"
            value={body}
            onChange={(text) => setBody(text.slice(0, MAX_MESSAGE))}
            onSend={send}
            anchor={<Choice value={anchor} label={anchor} name="About" align="start" closeOnPick options={[PROJECT, ...anchors].map((a) => ({ value: a, label: a }))} onChange={setAnchor} />}
          />
          <p className="pf-ask-then" role={error ? "alert" : undefined} data-error={error ? "" : undefined}>
            {error ?? then}
          </p>
        </div>
      )}
    </>
  );
}
