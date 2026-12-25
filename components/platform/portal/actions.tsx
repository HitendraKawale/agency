"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { setInvoiceEmailAction } from "@/app/(platform)/c/[project]/invoices/actions";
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

/** One of the details a transfer needs, with a button that copies it. */
export function CopyRow({ label, value, copy = value }: { label: string; value: string; /** what is copied, when it isn't what is read */ copy?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="pf-c-copy">
      <dt>{label}</dt>
      <dd>{value}</dd>
      <Button tone="ghost" aria-label={copied ? `${label} copied` : `Copy ${label}`} onClick={() => void navigator.clipboard.writeText(copy).then(() => setCopied(true), () => {})}>
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

/**
 * C5's "Where invoices go": the address invoices are emailed to, with their contact copied in, and a field to change it.
 * `canChange` is false for the crew, who only look.
 */
export function InvoiceAddress({ projectId, email, contactEmail, canChange }: { projectId: string; /** "" sends to the contact */ email: string; contactEmail: string; canChange: boolean }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(email || contactEmail);
  const [saving, startSaving] = useTransition();
  const [said, setSaid] = useState<string | null>(null);
  if (editing) {
    return (
      <form
        className="pf-c-address"
        onSubmit={(e) => {
          e.preventDefault();
          setSaid(null);
          startSaving(async () => {
            const result = await setInvoiceEmailAction({ projectId, to: value }).catch(() => null);
            if (!result?.ok) return setSaid(result?.message ?? "Didn't save. Try again.");
            setEditing(false);
            setSaid("Saved. The next one goes there.");
          });
        }}
      >
        <Field tone="client" label="Email invoices to" type="email" inputMode="email" autoComplete="email" required maxLength={120} value={value} onChange={setValue} />
        {said && (
          <p className="pf-c-text" role="alert">
            {said}
          </p>
        )}
        <div className="pf-c-buttons">
          <Button size="md" tone="primary" type="submit" disabled={saving}>
            Save
          </Button>
          <Button
            size="md"
            tone="ghost"
            onClick={() => {
              setEditing(false);
              setSaid(null);
              setValue(email || contactEmail);
            }}
          >
            Cancel
          </Button>
        </div>
      </form>
    );
  }
  const to = email || contactEmail;
  const copy = contactEmail && contactEmail.toLowerCase() !== to.toLowerCase() ? `, with a copy to ${contactEmail}` : "";
  return (
    <>
      <p className="pf-c-text" aria-live="polite">
        We email them to {to}
        {copy}. {said && <span className="dim">{said}</span>}
      </p>
      {canChange && (
        <div className="pf-c-action">
          <Button size="md" onClick={() => setEditing(true)}>
            Change the address
          </Button>
        </div>
      )}
    </>
  );
}
