"use client";

// The home in /c (Doop frames "W6 /c home" and "W7 Invite someone"): their profile picture in the corner, their own card with
// Change photo and Change card,
// the projects shared with them, and for a referrer what they've earned, their link, the clients they sent us and the
// people they've invited. A card change posts to /sign-in/me, the same as their first visit.
import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { inviteAction } from "@/app/(platform)/c/actions";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { PassFace } from "@/components/platform/join/pass";
import { Avatar, Field, ProjectIcon } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { passStyles, styleLabel, type PassStyle } from "@/lib/crew/pass";
import type { Me } from "@/lib/people/person";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { wrongInvite } from "@/lib/referrals/invite-rules";
import type { Home as HomeData, HomeReferrals } from "@/lib/server/home";
import { saveMe, shrink } from "../people/shrink";
import { LinkRow } from "./parts";

const offline = "You're offline. Try again once you're connected.";
const initialsOf = (name: string) =>
  name
    .replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");

export function Home({ home }: { home: HomeData }) {
  const { me, projects, referrals } = home;
  return (
    <main className="pf-c-page">
      <header className="pf-c-top">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/platform/wordmark.svg" alt="Blank" />
        {me.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={me.photo} alt={me.fullName} className="pf-c-me-photo" />
        ) : (
          <Avatar initials={initialsOf(me.fullName)} size="lg" title={me.fullName} />
        )}
      </header>
      <MyCard me={me} />
      {projects.length > 0 && (
        <section className="pf-c-section">
          <h2 className="pf-c-h">
            Your projects <span>{projects.length}</span>
          </h2>
          <div className="pf-c-links pf-c-home-list">
            {projects.map((p) => (
              <LinkRow key={p.id} href={`/c/${p.id}`} label={p.name} meta={p.line} lead={<ProjectIcon src={p.icon} />} />
            ))}
          </div>
        </section>
      )}
      {referrals && <Referrals r={referrals} />}
    </main>
  );
}

/** Their card at rest, and the two ways to change it. */
function MyCard({ me }: { me: Me }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [picking, setPicking] = useState(false);
  const [style, setStyle] = useState<PassStyle>(me.style);
  const send = (form: FormData, done: string) =>
    start(async () => {
      const saved = await saveMe<Me>(form);
      if ("error" in saved) return void toast(saved.error);
      toast(done);
      router.refresh();
    });
  const photo = async (f: File | undefined) => {
    if (!f) return;
    const small = await shrink(f);
    if (!small) return void toast("That isn't a photo we can read. Use a JPG, PNG or WebP.");
    const form = new FormData();
    form.append("photo", new File([small], "photo.jpg", { type: "image/jpeg" }));
    send(form, "Your photo is changed");
  };
  const pick = (e: FormEvent) => {
    e.preventDefault();
    const form = new FormData();
    form.append("pass", style);
    setPicking(false);
    send(form, `Your card is ${styleLabel[style]} now`);
  };
  return (
    <section className="pf-c-section pf-c-first pf-c-me">
      <div className="pf-c-me-card">
        <PassFace name={me.name} title={me.role} style={me.style} label={`Your card: ${me.name}, ${me.role}`} />
      </div>
      <div className="pf-c-me-do">
        <Button size="md" tone="ghost" disabled={busy} onClick={() => file.current?.click()}>
          {me.photo ? "Change photo" : "Add a photo"}
        </Button>
        <Button size="md" tone="ghost" disabled={busy} onClick={() => setPicking(true)}>
          Change card
        </Button>
        <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void photo(e.target.files?.[0])} />
      </div>
      <Dialog.Root open={picking} onOpenChange={setPicking}>
        <Dialog.Portal>
          <div {...pfPortal}>
            <Dialog.Backdrop className="pf-scrim pf-ask-scrim" />
            <Dialog.Popup className="pf-ask pf-c-person-sheet">
              <span className="pf-ask-grab" aria-hidden />
              <div className="pf-ask-head">
                <Dialog.Title className="pf-c-icon-title">Pick your card</Dialog.Title>
                <IconButton icon="close" label="Close" onClick={() => setPicking(false)} />
              </div>
              <form onSubmit={pick}>
                <div role="radiogroup" aria-label="Your card" className="pf-c-me-picks">
                  {passStyles.map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={s === style} onClick={() => setStyle(s)} className="pf-c-me-pick">
                      <PassFace name={me.name} title={me.role} style={s} label={`${styleLabel[s]} card`} />
                      <span>{styleLabel[s]}</span>
                    </button>
                  ))}
                </div>
                <div className="pf-c-person-do">
                  <Button size="md" tone="primary" type="submit">
                    Use {styleLabel[style]}
                  </Button>
                  <Button size="md" tone="ghost" onClick={() => setPicking(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            </Dialog.Popup>
          </div>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

/** What they've earned, their link to send on, and how each person they sent is doing. */
function Referrals({ r }: { r: HomeReferrals }) {
  const url = `https://www.${r.link}`;
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void navigator.clipboard.writeText(url).then(
      () => setCopied(true),
      () => toast(`Couldn't copy it. It is ${r.link}`),
    );
  return (
    <>
      <section className="pf-c-section">
        <h2 className="pf-c-h">Your referrals</h2>
        <p className="pf-c-big">You&apos;ve earned {formatRupees(r.earnedPaise)}</p>
        <div className="pf-c-share">
          <h3>Know someone who needs us?</h3>
          <p>Send them your link. You get a cut of what they pay us, for as long as they stay.</p>
          <p className="pf-c-share-link">{r.link}</p>
          <div>
            <a className="btn" data-pf="Button" data-tone="primary" data-size="md" href={`https://wa.me/?text=${encodeURIComponent(`These are the people I'd trust with your site or app: ${url}`)}`} target="_blank" rel="noopener noreferrer">
              <span>Share on WhatsApp</span>
            </a>
            <Button size="md" onClick={copy}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
        </div>
      </section>
      {r.sent.length > 0 && (
        <section className="pf-c-section">
          <h2 className="pf-c-h">
            People you sent <span>{r.sent.length}</span>
          </h2>
          {r.sent.map((c) => (
            <div key={c.clientId} className="pf-c-sent-one">
              <div>
                <ProjectIcon src={c.icon} />
                <strong>{c.name}</strong>
                <span className="mono" data-none={c.sharePaise ? undefined : ""}>
                  {c.sharePaise ? formatRupees(c.sharePaise) : "Nothing yet"}
                </span>
              </div>
              <div className="pf-c-stages" aria-hidden>
                {[1, 2, 3, 4, 5].map((n) => (
                  <i key={n} data-at={n === c.stage ? "now" : n < c.stage ? "past" : undefined} />
                ))}
              </div>
              <p>{c.line}</p>
            </div>
          ))}
        </section>
      )}
      <section className="pf-c-section">
        <h2 className="pf-c-h">Know someone else who&apos;d refer people?</h2>
        <Invite />
        {r.invites.map((i) => (
          <p key={i.id} className="pf-c-small">
            {i.answer === null
              ? `You invited ${i.name} on ${shortDate(i.atIso)}. They get their own link once our crew says yes.`
              : i.answer === "yes"
                ? `${i.name} has their own link now. You invited them on ${shortDate(i.atIso)}.`
                : `Our crew said no to inviting ${i.name} this time.`}
          </p>
        ))}
      </section>
    </>
  );
}

/** W7: their name, their email and how they know them, sent to our crew. */
function Invite() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const first = form.name.trim().split(/\s+/)[0];
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const wrong = wrongInvite(form);
    if (wrong) return setError(wrong);
    start(async () => {
      const done = await inviteAction(form).catch(() => ({ ok: false as const, message: offline }));
      if (!done.ok) return setError(done.message);
      toast(`We've asked our crew about ${first ?? "them"}`);
      setOpen(false);
      setForm({ name: "", email: "", note: "" });
      router.refresh();
    });
  };
  return (
    <Dialog.Root open={open} onOpenChange={(o) => (setOpen(o), setError(null))}>
      <div className="pf-c-me-invite">
        <Button size="md" tone="quiet" onClick={() => setOpen(true)}>
          Invite someone
        </Button>
      </div>
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="pf-scrim pf-ask-scrim" />
          <Dialog.Popup className="pf-ask pf-c-person-sheet">
            <span className="pf-ask-grab" aria-hidden />
            <div className="pf-ask-head">
              <Dialog.Title className="pf-c-icon-title">Invite someone to refer people</Dialog.Title>
              <IconButton icon="close" label="Close" onClick={() => setOpen(false)} />
            </div>
            <Dialog.Description className="pf-c-icon-what">They get their own link and card, and a cut of what the people they send us pay. Our crew says yes first.</Dialog.Description>
            <form className="pf-c-person-form" onSubmit={send}>
              <Field tone="client" label="Their name" name="name" inputMode="text" autoComplete="off" required value={form.name} onChange={(v) => (setForm((f) => ({ ...f, name: v.slice(0, 80) })), setError(null))} />
              <Field tone="client" label="Their email" name="email" inputMode="email" autoComplete="off" required value={form.email} onChange={(v) => (setForm((f) => ({ ...f, email: v.slice(0, 120) })), setError(null))} />
              <Field tone="client" label="How you know them (for our crew)" name="note" inputMode="text" autoComplete="off" value={form.note} onChange={(v) => setForm((f) => ({ ...f, note: v.slice(0, 300) }))} />
              <p className="pf-ask-then" role={error ? "alert" : undefined} data-error={error ? "" : undefined}>
                {error ?? `We email ${first || "them"} once the crew says yes. Nothing goes to ${first ? "them" : "anyone"} before that.`}
              </p>
              <div className="pf-c-person-do">
                <Button size="md" tone="primary" type="submit" disabled={busy || !form.name.trim() || !form.email.trim()}>
                  {busy ? "Sending" : "Send to our crew"}
                </Button>
                <Button size="md" tone="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
