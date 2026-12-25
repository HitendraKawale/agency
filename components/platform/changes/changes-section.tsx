"use client";

import type { ReactNode } from "react";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { changeGlyph, changeLine, changeTakes, inDays, type Change, type ChangePress } from "@/lib/changes/change";
import { formatRupees } from "@/lib/platform/format";
import "./changes.css";

/** A button for something done to a change; nothing for someone who may not do it. */
export function ChangeButton({ press, tone, onPress, busy, children }: { press: ChangePress; tone?: "quiet" | "ghost"; onPress: (press: ChangePress) => void; busy: boolean; children: ReactNode }) {
  const mine = { projects: useMay("projects"), clients: useMay("clients"), money: useMay("money") };
  return changeTakes[press.kind].every((a) => mine[a]) ? (
    <Button tone={tone} disabled={busy} onClick={() => onPress(press)}>
      {children}
    </Button>
  ) : null;
}

/** Every change on a signed project, newest first: what it is, where it stands, and what it isn't covered by. `open` is false on a paused or closed project. */
export function ChangesSection({ changes, them, open, onPress, onNew, busy }: { changes: Change[]; them: string; open: boolean; onPress: (press: ChangePress) => void; /** null for someone who may not price one */ onNew: (() => void) | null; busy: boolean }) {
  if (changes.length === 0) return null;
  return (
    <section className="pf-client-section" aria-label="Changes">
      <div className="pf-ch-head">
        <h3 className="pf-h">
          Changes <span>{changes.length}</span>
        </h3>
        {onNew && <Button onClick={onNew}>New change</Button>}
      </div>
      <ul className="pf-ch-list">
        {changes.map((c) => (
          <li key={c.id}>
            <StatusGlyph state={c.mailed === "failed" && c.state === "sent" ? "failed" : changeGlyph[c.state]} />
            <div>
              <p className="pf-ch-title">{c.title}</p>
              <p>
                {changeLine(c, them)}
                {c.mailed === "failed" && c.state === "sent" && ". Its email didn't send"}
              </p>
              <p className="dim">
                {c.days > 0 && `Moves the end by ${inDays(c.days)}. `}Not covered by {c.basis.charAt(0).toLowerCase() + c.basis.slice(1)}.
              </p>
            </div>
            {c.pricePaise !== null && <span className="mono">{formatRupees(c.pricePaise)}</span>}
            {open && (
              <span className="pf-ch-do">
                {c.state === "draft" && (
                  <>
                    <ChangeButton press={{ kind: "open", id: c.id }} onPress={onPress} busy={busy}>
                      Open
                    </ChangeButton>
                    {onNew && (
                      <Button tone="ghost" disabled={busy} onClick={() => onPress({ kind: "withdraw", id: c.id })}>
                        Delete
                      </Button>
                    )}
                  </>
                )}
                {c.state === "sent" && (
                  <>
                    {c.mailed === "failed" && (
                      <ChangeButton press={{ kind: "resend", id: c.id }} onPress={onPress} busy={busy}>
                        Try again
                      </ChangeButton>
                    )}
                    <ChangeButton press={{ kind: "withdraw", id: c.id }} tone="ghost" onPress={onPress} busy={busy}>
                      Withdraw
                    </ChangeButton>
                  </>
                )}
                {c.state === "accepted" && (
                  <ChangeButton press={{ kind: "done", id: c.id }} onPress={onPress} busy={busy}>
                    It&apos;s done
                  </ChangeButton>
                )}
                {(c.state === "declined" || c.state === "withdrawn") && (
                  <ChangeButton press={{ kind: "open", id: c.id }} tone="ghost" onPress={onPress} busy={busy}>
                    Price it again
                  </ChangeButton>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
