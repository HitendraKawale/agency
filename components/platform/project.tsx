import { Menu } from "@base-ui/react/menu";
import type { ReactNode, Ref } from "react";
import { shortDate } from "@/lib/platform/format";
import { phaseGlyph, updateLimit, type Milestone, type Phase, type ProjectUpdate } from "@/lib/platform/client";
import { lifecycleSteps, type LifecycleEntry } from "@/lib/platform/lifecycle";
import { itemProgress, type ProjectScopeItem } from "@/lib/platform/scope";
import { Button } from "./button";
import { pfPortal } from "./fonts";
import { Icon } from "./icon";
import { StatusGlyph, type GlyphState } from "./status-glyph";
import { health as healthWords } from "./thread";

// The pieces a project is told with, on the crew's Client page (A3) and the client's Project page (C2):
// what is waiting, and the phases with their milestones. The markup is the Doop components'.

/** One thing waiting on someone, with its one action. `crew` is the admin size, raised on the work area. */
export function WaitingCard({
  tone,
  glyph,
  title,
  body,
  action,
}: {
  tone: "client" | "crew";
  glyph: GlyphState;
  title: string;
  body: string;
  action: ReactNode;
}) {
  return (
    <article className="wc" data-pf="WaitingCard" data-tone={tone}>
      <div className="wct">
        <span className="wcg">
          <StatusGlyph state={glyph} />
        </span>
        <h3>{title}</h3>
      </div>
      <p className="wcb">{body}</p>
      <div className="wca">{action}</div>
    </article>
  );
}

/**
 * One of the ten lifecycle steps: its number, glyph, name, one fact and a date. `crew` is the admin size; the
 * client's Project page uses `client`, with the step's client name ("Your account") and the client's `fact`.
 */
export function LifecycleStep({ entry, number, tone, fact }: { entry: LifecycleEntry; number: number; tone: "crew" | "client"; fact?: string }) {
  const step = lifecycleSteps.find((s) => s.id === entry.id);
  const name = tone === "client" && step && "clientName" in step ? step.clientName : step?.name;
  return (
    <li className="lc" data-pf="LifecycleStep" data-state={entry.state} data-tone={tone} aria-current={entry.state === "now" ? "step" : undefined}>
      <span className="lcn">{number}</span>
      <span className="lcg">
        <StatusGlyph state={entry.glyph} />
      </span>
      <span className="lct">{name}</span>
      <span className="lcf">{fact ?? entry.fact}</span>
      <span className="lcd">{entry.dateIso && shortDate(entry.dateIso)}</span>
    </li>
  );
}

/**
 * One service or non-negotiable in a project's scope: the header row opens and closes its points. The count is
 * done of total; the glyph is done when every point is, active when some are, an empty ring when none are.
 */
export function ChecklistItem({ item, open, onToggle, tone = "crew" }: { item: ProjectScopeItem; open: boolean; onToggle: () => void; tone?: "crew" | "client" }) {
  const { done, total, glyph } = itemProgress(item);
  const id = `scope-${item.id}`;
  return (
    <li className="ck" data-pf="ChecklistItem" data-open={open ? "true" : "false"} data-tone={tone}>
      <button type="button" className="ckh" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <svg className="ckc" viewBox="0 0 24 24" aria-hidden>
          <path d="m9 6 6 6-6 6" />
        </svg>
        <span className="ckg">
          <StatusGlyph state={glyph} />
        </span>
        <span className="ckt">{item.name}</span>
        {total > 0 && (
          <span className="ckn">
            {done} of {total}
          </span>
        )}
        <span className="ckf">{item.note}</span>
      </button>
      <ul className="cki" id={id}>
        {item.points.map((p) => (
          <li key={p.label} className="cp" data-pf="ChecklistPoint" data-done={p.done ? "true" : "false"} data-tone={tone}>
            <span className="cpd" />
            <span className="cpl">
              {p.label}
              <span className="sr-only">{p.done ? ", done" : ", not done"}</span>
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

/** A milestone inside a phase. "Yours" marks a date that depends on the client. */
export function MilestoneRow({ label, dateIso, who }: Milestone) {
  return (
    <div className="ms" data-pf="MilestoneRow" data-who={who}>
      <span className="msd" />
      <span className="msl">{label}</span>
      <span className="msy">Yours</span>
      <span className="msdt">{dateIso ? shortDate(dateIso) : "No date yet"}</span>
    </div>
  );
}

/**
 * One proposal phase: glyph, name and dates; the current phase adds its note, progress and milestones. A proposal
 * passes `dates` in words, since a draft's phases may not have any yet.
 */
export function PhaseRow({ phase, dates }: { phase: Phase; dates?: undefined } | { phase: Omit<Phase, "startIso" | "endIso">; dates: string }) {
  const note = phase.note ?? (phase.state === "done" ? "Done" : undefined);
  return (
    <section className="ph" data-pf="PhaseRow" data-progress={phase.progress ?? "none"}>
      <div className="phh">
        <span className="phg">
          <StatusGlyph state={phaseGlyph(phase.state)} />
        </span>
        <h4>{phase.name}</h4>
        <span className="phd">{dates ?? `${shortDate(phase.startIso)} – ${shortDate(phase.endIso)}`}</span>
      </div>
      {note && <p className="phn">{note}</p>}
      <div className="phb">
        <span />
      </div>
      <div className="phm">
        {phase.milestones.map((m, i) => (
          <MilestoneRow key={`${i}-${m.label}`} {...m} />
        ))}
      </div>
    </section>
  );
}

type Health = ProjectUpdate["health"];

/**
 * Writing a phase update, Linear's project update: the health first, then a note of at most 280 characters,
 * who will see it, Cancel and Post. Cmd or Ctrl Enter posts and Escape cancels. Once 40 characters or
 * fewer are left, the count replaces the line saying who sees it.
 */
export function UpdateComposer({
  state,
  onState,
  phase,
  body,
  onBody,
  audience,
  onPost,
  onCancel,
  pick,
  extra,
  blocked = false,
  ref,
}: {
  state: Health;
  onState: (state: Health) => void;
  phase: string;
  body: string;
  onBody: (body: string) => void;
  audience: string;
  onPost: () => void;
  onCancel: () => void;
  /** picks the phase, in place of its name */
  pick?: ReactNode;
  /** under the note: the new end date At risk and Late need */
  extra?: ReactNode;
  /** something else is still missing */
  blocked?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}) {
  const left = updateLimit - body.length;
  const empty = body.trim() === "" || blocked;
  return (
    <form
      className="uc"
      data-pf="UpdateComposer"
      data-tone={healthWords[state].tone}
      aria-label="Post update"
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty) onPost();
      }}
    >
      <div className="uch">
        <Menu.Root>
          <Menu.Trigger className="ucs" aria-label={`Health, ${healthWords[state].word}`}>
            <span className="ucg">
              <StatusGlyph state={state} />
            </span>
            <span className="ucw">{healthWords[state].word}</span>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner side="bottom" align="start" sideOffset={6} {...pfPortal}>
              <Menu.Popup className="pf-pop pop pop-menu">
                <Menu.RadioGroup value={state} onValueChange={(v) => onState(v as Health)}>
                  {(Object.keys(healthWords) as Health[]).map((h) => (
                    <Menu.RadioItem key={h} value={h} className="option" closeOnClick>
                      <StatusGlyph state={h} />
                      <span className="grow">{healthWords[h].word}</span>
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
        {pick ?? <span className="ucp">{phase}</span>}
      </div>
      <textarea
        ref={ref}
        className="uct"
        rows={3}
        maxLength={updateLimit}
        placeholder="What changed, and what happens next"
        aria-label="Update"
        value={body}
        onChange={(e) => onBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            if (!empty) onPost();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      {extra}
      <div className="ucf">
        <span className="ucn" data-near={left <= 40 ? "" : undefined} aria-live="polite">
          {left <= 40 ? `${left} ${left === 1 ? "character" : "characters"} left` : audience}
        </span>
        <span className="ucx">
          <Button tone="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button tone="primary" type="submit" hint="⌘↵" disabled={empty}>
            Post
          </Button>
        </span>
      </div>
    </form>
  );
}
