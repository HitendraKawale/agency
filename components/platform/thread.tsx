"use client";

import { Words } from "./projects/words";
import type { ReactNode, Ref } from "react";
import { Chip } from "./primitives";
import { StatusGlyph, type GlyphState } from "./status-glyph";

/**
 * One message in a thread, the Doop Message. `state` changes what shows under the body: "sending" adds
 * "· Sending" to the time until its email has gone; "failed" says so, with `action` to send it again; "fix" and "priced" show the verdict with a state dot;
 * "note" is a crew note on a tint, which is only ever rendered in /admin.
 */
export function Message({
  state,
  initials,
  author,
  when,
  body,
  anchor,
  verdict,
  action,
  children,
}: {
  state: "sent" | "sending" | "failed" | "fix" | "priced" | "note";
  initials: string;
  author: string;
  when: string;
  body: string;
  anchor?: string;
  verdict?: string;
  action?: ReactNode;
  /** what came with it: photos, files, a voice note */
  children?: ReactNode;
}) {
  return (
    <article className="msg" data-pf="Message" data-state={state}>
      <div className="mh">
        <span className="mav">{initials}</span>
        <span className="ma">{author}</span>
        <span className="mw">{when}</span>
        <span className="manc">{anchor && <Chip label={anchor} />}</span>
      </div>
      {body && <div className="mb"><Words text={body} /></div>}
      {children}
      {verdict && (
        <p className="mv">
          {verdict}
          {action}
        </p>
      )}
    </article>
  );
}

/** A phase update's health: its word and the tone that colours the word. */
export const health = {
  ontrack: { tone: "good", word: "On track" },
  atrisk: { tone: "attention", word: "At risk" },
  late: { tone: "bad", word: "Late" },
} as const;

/** A phase update: the health glyph and its word, the phase, a body of at most 280 characters. */
export function UpdatePost({
  state,
  phase,
  body,
  initials,
  author,
  when,
}: {
  state: keyof typeof health;
  phase: string;
  body: string;
  initials: string;
  author: string;
  when: string;
}) {
  return (
    <article className="up" data-pf="UpdatePost" data-tone={health[state].tone}>
      <div className="uph">
        <span className="upg">
          <StatusGlyph state={state} />
        </span>
        <span className="upw">{health[state].word}</span>
        <span className="upp">{phase}</span>
      </div>
      <p className="upb">{body}</p>
      <div className="upm">
        <span className="upav">{initials}</span>
        <span>{author}</span>
        <span className="upd">{when}</span>
      </div>
    </article>
  );
}

/** Something that happened, rather than something someone wrote: a payment, a bounce. */
export function EventLine({ glyph, text, when }: { glyph: GlyphState; text: string; when: string }) {
  return (
    <div className="pf-event">
      <StatusGlyph state={glyph} />
      <span>
        {text}
        <span className="dim"> · {when}</span>
      </span>
    </div>
  );
}

/**
 * The message box, two lines tall on purpose so it gets a message and not an essay (Linear video 04:30).
 * Enter adds a line; Cmd or Ctrl Enter sends. The send button only works with something to send.
 */
export function Composer({
  tone,
  placeholder,
  value,
  onChange,
  onSend,
  anchor,
  label,
  ref,
}: {
  tone: "client" | "crew" | "note";
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  anchor?: ReactNode;
  label: string;
  ref?: Ref<HTMLTextAreaElement>;
}) {
  const empty = value.trim() === "";
  return (
    <div className="cmp" data-pf="Composer" data-tone={tone}>
      <div className="cmpa">{anchor}</div>
      <div className="cmpf">
        <textarea
          ref={ref}
          className="cmpp pf-ta"
          rows={2}
          placeholder={placeholder}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              if (!empty) onSend();
            } else if (e.key === "Escape") {
              e.currentTarget.blur();
            }
          }}
        />
        <button type="button" className="cmps" aria-label="Send" disabled={empty} onClick={onSend}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M5 12h14" />
            <path d="m13 6 6 6-6 6" />
          </svg>
        </button>
      </div>
    </div>
  );
}
