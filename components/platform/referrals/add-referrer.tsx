"use client";

// Add a referrer (Doop frame "Z2"): the crew invite's window with their name and what they've brought, with a cut for each. It makes the
// link they join with, and stays open on it. The same window shows the link again for someone who hasn't joined.
import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { emailJoiningAction, startReferrerAction, stopJoiningEmailAction } from "@/app/(platform)/admin/referrals/actions";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { PassFace } from "@/components/platform/join/pass";
import { Field, ProjectIcon } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { day } from "@/lib/crew/pass";
import { firstName, formatRupees } from "@/lib/platform/format";
import { DEFAULT_CUT, type Linkable, type ReferrerRecord } from "@/lib/referrals/share";
import { notSaved } from "@/lib/server/saved";
import { CutField } from "./cut";
import { LinkPicker, type Pick } from "./link-picker";

export type Made = { id: string; name: string; url: string; untilIso: string };
type Chosen = Pick & { pct: number };

export function AddReferrer({ open, onOpenChange, linkable, referrers, live, link, onOpenPerson, opener }: { open: boolean; onOpenChange: (open: boolean) => void; linkable: Linkable[]; referrers: ReferrerRecord[]; live: boolean; /** show this link instead of the form */ link: Made | null; onOpenPerson: (id: string) => void; opener: RefObject<HTMLButtonElement | null> }) {
  const [name, setName] = useState("");
  const [naming, setNaming] = useState(true); // a short name brings the card all the way once its field is left
  const [picks, setPicks] = useState<Chosen[]>([]);
  const [past, setPast] = useState(false);
  const [made, setMade] = useState<Made | null>(null);
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const shown = link ?? made;
  const first = firstName(name.trim());
  // every client gets a link at handover, so whoever is being added is often here already
  const same = name.trim().length > 2 ? referrers.find((r) => r.name.toLowerCase() === name.trim().toLowerCase()) : undefined;
  const paid = picks.reduce((n, p) => n + p.paidPaise, 0);
  const chosen = new Set(picks.map((p) => p.id));

  const reset = () => {
    setName("");
    setNaming(true);
    setPicks([]);
    setPast(false);
    setMade(null);
    setState({ busy: false, error: null });
  };
  const make = async (e: FormEvent) => {
    e.preventDefault();
    if (state.busy) return;
    if (!name.trim()) return setState({ busy: false, error: "They need a name." });
    setState({ busy: true, error: null });
    const result = await startReferrerAction({ name, past, picks: picks.map((p) => ({ kind: p.kind, id: p.id, pct: p.pct })) }).catch(() => notSaved());
    if (!result.ok) return setState({ busy: false, error: result.message });
    setState({ busy: false, error: null });
    setMade({ id: result.id, name: name.trim(), url: result.url, untilIso: result.untilIso });
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => (o || !state.busy) && onOpenChange(o)} onOpenChangeComplete={(o) => !o && reset()}>
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="pf-scrim" />
          <Dialog.Popup className="pf-overlay pop pf-invite pf-ref-add" data-pf-modal finalFocus={opener}>
            <div className="pf-invite-pass">
              <PassFace name={firstName((shown?.name ?? name).trim())} title="Referrer" style="black" unnamed="Name" whole={Boolean(shown) || !naming} label="Their card" />
            </div>
            <div className="pf-invite-side">
              <div className="pf-invite-close">
                <Dialog.Close render={<IconButton icon="close" label="Close" keys={["Esc"]} />} />
              </div>
              {shown ? (
                <Send key={shown.url} made={shown} onAgain={link ? null : reset} />
              ) : (
                <>
                  <Dialog.Title>Add a referrer</Dialog.Title>
                  <Dialog.Description>You get a link to send them. They add their own email, photo and card.</Dialog.Description>
                  <form onSubmit={(e) => void make(e)}>
                    <div onBlur={() => setNaming(false)}>
                      <Field label="Their name" inputMode="text" autoFocus autoComplete="off" value={name} onChange={(v) => (setNaming(true), setName(v.slice(0, 80)), setState({ busy: false, error: null }))} />
                    </div>
                    {same && (
                      <p className="pf-ref-same">
                        {same.name} is a referrer already.{" "}
                        <button type="button" onClick={() => onOpenPerson(same.id)}>
                          Open {firstName(same.name)}
                        </button>
                      </p>
                    )}
                    <div className="pf-ref-brought">
                      <span className="fdl">Projects they brought, and their cut of each</span>
                      {picks.map((p) => (
                        <div key={p.id} className="pf-ref-project">
                          <ProjectIcon src={p.icon} />
                          <span>
                            {p.name} <small>{p.about}</small>
                          </span>
                          <CutField now value={p.pct} label={`the cut of ${p.name}`} onChange={(n) => setPicks((all) => all.map((x) => (x.id === p.id ? { ...x, pct: n } : x)))} />
                          <IconButton icon="close" label={`Remove ${p.name}`} onClick={() => setPicks((all) => all.filter((x) => x.id !== p.id))} />
                        </div>
                      ))}
                      <LinkPicker linkable={linkable} chosen={chosen} onPick={(p) => setPicks((all) => [...all, { ...p, pct: DEFAULT_CUT }])} />
                    </div>
                    {paid > 0 && (
                      <p className="pf-ref-same">
                        {past ? `${first || "They"} also get a cut of the ${formatRupees(paid)} already paid. ` : `Only what's paid from today counts. `}
                        <button type="button" aria-pressed={past} onClick={() => setPast(!past)}>
                          {past ? "Count from today instead" : `Count the ${formatRupees(paid)} already paid too`}
                        </button>
                      </p>
                    )}
                    {(state.error || !live) && <p role="alert">{live ? state.error : "There's no database here, so nobody can be added."}</p>}
                    <div className="pf-invite-act">
                      <Button tone="primary" type="submit" disabled={state.busy || !live}>
                        {state.busy ? "Making it" : "Make the link"}
                      </Button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The link, ready to go: WhatsApp with the message written, copied, or emailed 10 s later. */
function Send({ made: m, onAgain }: { made: Made; onAgain: (() => void) | null }) {
  const first = firstName(m.name);
  const [copied, setCopied] = useState(false);
  const [to, setTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const link = useRef<HTMLInputElement>(null);
  const text = `Hey ${first}, here's your way into Blank. You get a cut of what everyone you send us pays. ${m.url}`;
  // ready to paste as soon as it is made
  useEffect(() => {
    void navigator.clipboard.writeText(m.url).then(
      () => setCopied(true),
      () => {},
    );
  }, [m.url]);
  const copy = async () => {
    // a browser that refuses leaves the link selected, to be copied by hand
    const ok = await navigator.clipboard.writeText(m.url).then(
      () => true,
      () => false,
    );
    setCopied(ok);
    if (!ok) link.current?.select();
  };
  const email = async (e: FormEvent) => {
    e.preventDefault();
    if (sending || !to?.trim()) return;
    setSending(true);
    const result = await emailJoiningAction({ referrerId: m.id, to }).catch(() => notSaved("Didn't send. Try again."));
    setSending(false);
    if (!result.ok) return setError(result.message);
    setTo(null);
    const undo = () => void stopJoiningEmailAction(result.key).catch(() => notSaved()).then((r) => toast(r.ok ? "Not sent" : r.message));
    toast(`Emailing ${first} the link`, { about: to.trim(), undo, ms: 10_000 });
  };
  return (
    <>
      <Dialog.Title>Send {first} this</Dialog.Title>
      <Dialog.Description>
        {copied ? "It's copied. " : ""}It&apos;s only for {first}: whoever joins with it first gets this account. It works once, until {day(m.untilIso)}.
      </Dialog.Description>
      <input ref={link} className="pf-invite-link" readOnly value={m.url} aria-label="Joining link" onFocus={(e) => e.currentTarget.select()} />
      <div className="pf-invite-act pf-ref-send">
        <a className="btn" data-pf="Button" data-tone="primary" data-size="sm" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          <span>Open WhatsApp</span>
        </a>
        <Button onClick={() => void copy()}>{copied ? "Copied" : "Copy link"}</Button>
        {to === null && <Button onClick={() => setTo("")}>Email it</Button>}
        {onAgain && (
          <Button tone="ghost" onClick={onAgain}>
            Add another
          </Button>
        )}
      </div>
      {to !== null && (
        <form className="pf-ref-email" onSubmit={(e) => void email(e)}>
          <Field label={`${first}'s email`} type="email" inputMode="email" autoFocus autoComplete="off" value={to} onChange={(v) => (setTo(v), setError(null))} />
          <Button tone="primary" type="submit" disabled={sending || !to.trim()}>
            {sending ? "Sending" : "Send it"}
          </Button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </>
  );
}
