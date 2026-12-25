"use client";

import { Menu } from "@base-ui/react/menu";
import { useRef, type Ref } from "react";
import { Button, IconButton } from "@/components/platform/button";
import { useSwap } from "@/components/platform/cursor";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { ActivityItem, Avatar, Kbd, PropRow } from "@/components/platform/primitives";
import { MorphGlyph, StatusGlyph } from "@/components/platform/status-glyph";
import { Composer, Message } from "@/components/platform/thread";
import { SwitchTabs } from "@/components/platform/view-tabs";
import { linksIn, nextStep, stepGlyph, stepLabel, steps, type Application, type Step } from "@/lib/applications/application";
import { firstName } from "@/lib/platform/format";
import { messageTime } from "@/lib/platform/inbox";
import type { Crew } from "@/lib/platform/pipeline";

export type Mode = "reply" | "note";

type Props = {
  application: Application;
  owner: Crew | undefined;
  me: string;
  nowIso: string;
  /** its place in the list, so the next one arrives from below */
  position: number;
  live: boolean;
  mayMove: boolean;
  mayDelete: boolean;
  /** what is being written, or null when the buttons show */
  mode: Mode | null;
  draft: string;
  onDraft: (text: string) => void;
  composer: Ref<HTMLTextAreaElement>;
  onWrite: (mode: Mode | null) => void;
  onSend: () => void;
  onRetry: (replyId: number) => void;
  onStep: (step: Step) => void;
  onTake: () => void;
  onPick: (what: "step" | "owner", anchor: Element) => void;
  onDelete: () => void;
  onClose: () => void;
};

/** One application beside the list: who they are, what they wrote, what we said to them and among ourselves. */
export function ApplicantPeek({ application: a, owner, me, nowIso, position, live, mayMove, mayDelete, mode, draft, onDraft, composer, onWrite, onSend, onRetry, onStep, onTake, onPick, onDelete, onClose }: Props) {
  const body = useRef<HTMLDivElement>(null);
  useSwap(body, String(a.id), position);
  const to = firstName(a.name);
  const next = nextStep[a.step];
  const links = linksIn(a.links);
  return (
    <aside className="pf-peek-col" aria-label={`${a.name}, application`}>
      <div className="pf-peek-top" data-sheet-grab>
        <MorphGlyph state={stepGlyph[a.step]} />
        {mayMove ? (
          <button type="button" className="pf-prop-edit" aria-label={`Step: ${stepLabel[a.step]}. Change`} onClick={(e) => onPick("step", e.currentTarget)}>
            {stepLabel[a.step]}
          </button>
        ) : (
          stepLabel[a.step]
        )}
        <span className="pf-grow" />
        {(mayMove || mayDelete) && (
          <Menu.Root>
            <Menu.Trigger render={<IconButton icon="more" label="More" />} />
            <Menu.Portal>
              <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
                <Menu.Popup className="pf-pop pop pop-menu">
                  {mayMove && a.ownerId !== me && (
                    <Menu.Item className="menu-item" onClick={onTake}>
                      <span className="grow">Take it</span>
                      <Kbd k="I" />
                    </Menu.Item>
                  )}
                  {mayMove &&
                    steps
                      .filter((s) => s !== a.step)
                      .map((s) => (
                        <Menu.Item key={s} className="menu-item" onClick={() => onStep(s)}>
                          <span className="grow">{s === "closed" ? "Close" : `Move to ${stepLabel[s]}`}</span>
                        </Menu.Item>
                      ))}
                  {mayDelete && (
                    <>
                      <Menu.Separator className="pf-menu-gap" />
                      <Menu.Item className="menu-item" onClick={onDelete}>
                        <span className="grow">Delete application</span>
                      </Menu.Item>
                    </>
                  )}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        )}
        <IconButton icon="close" label="Close" keys={["Esc"]} onClick={onClose} />
      </div>

      <div className="pf-peek-body pf-applicant" ref={body} key={a.id}>
        <div className="pf-peek-title">
          <h2>{a.name}</h2>
          <p>{a.role}</p>
        </div>
        <div className="pf-peek-props">
          <PropRow label="Applied">{messageTime(a.atIso, nowIso)}</PropRow>
          <PropRow label="Email">
            <a className="pf-quiet-link" href={`mailto:${a.email}`}>
              {a.email}
            </a>
          </PropRow>
          <PropRow label="Links">
            {links.length === 0 ? (
              <span className="dim">None</span>
            ) : (
              <span className="pf-applicant-links">
                {links.map((l, i) =>
                  l.href ? (
                    <a key={i} className="pf-quiet-link" href={l.href} target="_blank" rel="noopener noreferrer nofollow">
                      {l.label}
                    </a>
                  ) : (
                    <span key={i}>{l.label}</span>
                  ),
                )}
              </span>
            )}
          </PropRow>
          <PropRow label="Owner">
            {mayMove ? (
              <button type="button" className="pf-prop-edit" aria-label={`Owner: ${owner?.name ?? "nobody"}. Change`} onClick={(e) => onPick("owner", e.currentTarget)}>
                <Owner owner={owner} />
              </button>
            ) : (
              <Owner owner={owner} />
            )}
          </PropRow>
        </div>

        <section>
          <h3>In their words</h3>
          <p className="pf-applicant-words">{a.body}</p>
        </section>

        {a.replies.length > 0 && (
          <section>
            <h3>Replies</h3>
            <ol>
              {a.replies.map((r) => (
                <li key={r.id}>
                  <Message
                    state={r.state}
                    initials={r.author.initials}
                    author={r.author.name}
                    when={messageTime(r.atIso, nowIso)}
                    body={r.body}
                    verdict={r.state === "failed" ? "Not sent" : undefined}
                    action={r.state === "failed" && mayMove && <Button onClick={() => onRetry(r.id)}>Try again</Button>}
                  />
                </li>
              ))}
            </ol>
          </section>
        )}

        {a.notes.length > 0 && (
          <section>
            <h3>Crew notes</h3>
            <ol>
              {a.notes.map((n) => (
                <ActivityItem key={n.id} initials={n.author.initials} action={n.author.name} when={messageTime(n.atIso, nowIso)} quote={n.body} />
              ))}
            </ol>
          </section>
        )}
      </div>

      {live && mode === null && (
        <div className="pf-peek-foot">
          <Button hint="N" onClick={() => onWrite("note")}>
            Crew note
          </Button>
          {mayMove && next && <Button onClick={() => onStep(next)}>Move to {stepLabel[next]}</Button>}
          {mayMove && (
            <Button tone="primary" hint="R" onClick={() => onWrite("reply")}>
              Reply
            </Button>
          )}
        </div>
      )}
      {live && mode !== null && (
        <div className="pf-applicant-write">
          <div>
            <SwitchTabs
              label="Write"
              className="pf-tabs"
              active={mode}
              onChange={onWrite}
              tabs={[...(mayMove ? [{ id: "reply" as const, label: `Reply to ${to}` }] : []), { id: "note" as const, label: "Crew note" }]}
            />
            <IconButton icon="close" label="Stop writing" onClick={() => onWrite(null)} />
          </div>
          <Composer
            ref={composer}
            tone={mode === "note" ? "note" : "crew"}
            label={mode === "note" ? "Crew note" : `Reply to ${to}`}
            placeholder={mode === "note" ? `Write a note ${to} never sees` : `Write to ${a.email}`}
            value={draft}
            onChange={onDraft}
            onSend={onSend}
          />
        </div>
      )}
    </aside>
  );
}

function Owner({ owner }: { owner: Crew | undefined }) {
  if (!owner) return <span className="dim">Nobody has it</span>;
  return (
    <>
      <Avatar initials={owner.initials} />
      {owner.name}
    </>
  );
}

/** Set step (S): New, Talking, Offer, Closed, the current one ticked. */
export function StepPicker({ onClose, anchor, current, onPick }: { onClose: () => void; anchor: Element | null; current: Step; onPick: (step: Step) => void }) {
  return (
    <Menu.Root open onOpenChange={(o) => !o && onClose()}>
      <Menu.Portal>
        <Menu.Positioner anchor={anchor} side="bottom" align="start" sideOffset={6} collisionPadding={8} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu" aria-label="Set step">
            <Menu.RadioGroup value={current} onValueChange={(v) => onPick(steps.find((s) => s === v) ?? current)}>
              {steps.map((s) => (
                <Menu.RadioItem key={s} value={s} className="option">
                  <StatusGlyph state={stepGlyph[s]} />
                  <span className="grow">{stepLabel[s]}</span>
                  <Menu.RadioItemIndicator>
                    <Icon name="check" />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
