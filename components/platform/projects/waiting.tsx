"use client";

// What needs someone now: ours first, each with the one button that deals with it, then what the client has.
import { useState, type ReactNode } from "react";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink } from "@/components/platform/button";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import type { WaitingItem } from "@/lib/platform/client";
import { Body } from "./panel";
import { useProject } from "./project-provider";

export function Waiting({ tabs }: { tabs: ReactNode }) {
  const { overview } = useProject();
  const { onUs, onClient } = overview;
  return (
    <Body>
      <div className="mb-6 flex min-h-8 items-center">{tabs}</div>
      <div className="grid max-w-[820px] gap-9 text-[13px]">
        <Group title="Needs us" items={onUs} />
        <Group title={`Waiting on ${overview.shortName}`} items={onClient} />
        {onUs.length + onClient.length === 0 && (
          <p className="flex items-center gap-2.5 px-2 text-faint">
            <StatusGlyph state="done" />
            Nothing is waiting on anyone.
          </p>
        )}
      </div>
    </Body>
  );
}

function Group({ title, items }: { title: string; items: WaitingItem[] }) {
  const { row, open, writes, answer, tasks, act } = useProject();
  const may = useMay("projects");
  const [sent, setSent] = useState<readonly string[]>([]);
  if (!items.length) return null;
  return (
    <div>
      <h2 className="mb-1 px-2 text-[15px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
      <ul>
        {items.map((i) => {
          const said = open.find((o) => o.id === i.id);
          const late = tasks.find((t) => `late-${t.id}` === i.id);
          return (
            <li key={i.id} className="flex items-start gap-3 rounded-lg px-2 py-2.5 transition-colors duration-150 hover:bg-overlay hover:duration-0">
              <span className="pt-[3px]">
                <StatusGlyph state={i.glyph} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{i.title}</span>
                <span className="mt-0.5 line-clamp-2 text-pretty max-md:line-clamp-3 leading-[18px] text-faint">{i.body}</span>
              </span>
              {late && may && <Button onClick={() => void act({ kind: "done", task: late.id, on: true }, `${late.title}, done`)}>Done</Button>}
              {said && writes && <Button onClick={() => answer(said)}>Answer</Button>}
              {!said && i.action && "href" in i.action && <ButtonLink href={i.action.href}>{i.action.label}</ButtonLink>}
              {i.action && "sent" in i.action && (
                <Button
                  disabled={sent.includes(i.id)}
                  onClick={() => {
                    setSent([...sent, i.id]);
                    toast(i.action && "sent" in i.action ? i.action.sent : "Sent", { about: row.name, undo: () => setSent((s) => s.filter((x) => x !== i.id)) });
                  }}
                >
                  {sent.includes(i.id) ? "Sent" : i.action.label}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
