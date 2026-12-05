"use client";

import { useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/platform/button";
import { Field } from "@/components/platform/primitives";
import { acknowledge } from "@/lib/platform/fake-server";

/**
 * A waiting card's one action on the client's side. A link goes where it says (an invoice opens as its PDF in a
 * new tab). An upload opens the file picker and shows what was sent at once, with "Sending" until the server has
 * it, the way the crew's sends work.
 */
export function PortalAction({ label, primary, href, external, upload }: { label: string; primary?: boolean; href?: string; external?: boolean; upload?: { sent: string } }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ count: number; sending: boolean } | null>(null);
  if (href) {
    return (
      <ButtonLink href={href} size="md" tone={primary ? "primary" : "quiet"} target={external ? "_blank" : undefined}>
        {label}
      </ButtonLink>
    );
  }
  if (state) {
    return (
      <p className="pf-sent pf-c-sent" aria-live="polite">
        {upload?.sent}, {state.count} {state.count === 1 ? "file" : "files"}
        {state.sending && <span className="dim"> · Sending</span>}
      </p>
    );
  }
  return (
    <>
      <Button size="md" tone={primary ? "primary" : "quiet"} onClick={() => input.current?.click()}>
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const count = e.target.files?.length ?? 0;
          if (!count) return;
          setState({ count, sending: true });
          void acknowledge().then(() => setState({ count, sending: false }));
        }}
      />
    </>
  );
}

/** C7's answer to a priced change: accept it, or not now. The answer shows at once with "Sending". */
export function ChangeAnswer({ newDate, notNow }: { newDate: string; notNow: string }) {
  const [answer, setAnswer] = useState<{ accepted: boolean; sending: boolean } | null>(null);
  const answerWith = (accepted: boolean) => {
    setAnswer({ accepted, sending: true });
    void acknowledge().then(() => setAnswer({ accepted, sending: false }));
  };
  if (answer) {
    return (
      <p className="pf-sent pf-c-sent" aria-live="polite">
        {answer.accepted ? `Accepted. Launch moves to ${newDate}.` : `Not now, so ${notNow}.`}
        {answer.sending && <span className="dim"> · Sending</span>}
      </p>
    );
  }
  return (
    <div className="pf-c-buttons">
      <Button size="md" tone="primary" onClick={() => answerWith(true)}>
        Accept the change
      </Button>
      <Button size="md" onClick={() => answerWith(false)}>
        Not now
      </Button>
    </div>
  );
}

/**
 * C5's "Where invoices go": the address invoices are emailed to, and a field to change it. A bounced address is
 * said plainly, since the crew's reminders are not reaching anyone.
 */
export function InvoiceAddress({ email, bounced }: { email: string; bounced: boolean }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(email);
  const [saved, setSaved] = useState<{ email: string; sending: boolean } | null>(null);
  const current = saved?.email ?? email;
  if (editing) {
    return (
      <form
        className="pf-c-address"
        onSubmit={(e) => {
          e.preventDefault();
          const next = value.trim();
          if (!next.includes("@")) return;
          setEditing(false);
          setSaved({ email: next, sending: true });
          void acknowledge().then(() => setSaved({ email: next, sending: false }));
        }}
      >
        <Field tone="client" label="Email invoices to" unit="" value={value} onChange={setValue} inputMode="text" />
        <div className="pf-c-buttons">
          <Button size="md" tone="primary" type="submit">
            Save
          </Button>
          <Button size="md" tone="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }
  return (
    <>
      <p className="pf-c-text" aria-live="polite">
        We email them to {current}
        {saved ? (
          <>
            . {saved.sending ? <span className="dim">Saving</span> : "The next one goes there."}
          </>
        ) : bounced ? (
          ", and our last email there bounced."
        ) : (
          "."
        )}
      </p>
      <div className="pf-c-action">
        <Button size="md" onClick={() => setEditing(true)}>
          Change the address
        </Button>
      </div>
    </>
  );
}
