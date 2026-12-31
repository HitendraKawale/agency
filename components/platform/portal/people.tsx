"use client";

// The People page in /c (Doop frames "P1 People" and "P2 Add someone"): the client's people with their profile pictures, or
// initials until they give one, and the crew with their own cards. The main contact adds someone in the /c sheet (pf-ask) and takes people
// off; everyone else, and the crew looking as the client, only reads it. Writes go through ./people/actions.ts.
import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { addPersonAction, removePersonAction } from "@/app/(platform)/c/[project]/people/actions";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { PassFace } from "@/components/platform/join/pass";
import { Avatar, Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { styleOf } from "@/lib/crew/pass";
import { shortDate } from "@/lib/platform/format";
import type { ProjectPeople } from "@/lib/server/people";

/** "Priya Shetty" is PS, as the platform's avatars write it. */
const initials = (name: string) =>
  name
    .replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");

type Props = { projectId: string; project: string; clientName: string; people: ProjectPeople; /** the signed-in client's address; null for the crew looking */ me: string | null };

/** Their profile picture, or their initials until they give one. */
function Face({ photo, name }: { photo: string | null; name: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return photo ? <img src={photo} alt="" className="pf-c-person-photo" /> : <Avatar initials={initials(name)} size="lg" />;
}

function Row({ lead, name, meta, right }: { lead: React.ReactNode; name: string; meta: string; right?: React.ReactNode }) {
  return (
    <div className="pf-c-person">
      <span className="pf-c-person-lead">{lead}</span>
      <span className="pf-c-person-words">
        <span className="pf-c-person-name">{name}</span>
        <span className="pf-c-person-meta">{meta}</span>
      </span>
      {right}
    </div>
  );
}

export function People({ projectId, project, clientName, people, me }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const isContact = me !== null && people.contact.email?.trim().toLowerCase() === me;
  const first = form.name.trim().split(/\s+/)[0];

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    start(async () => {
      const done = await addPersonAction({ projectId, ...form }).catch(() => ({ ok: false as const, message: "You're offline. Try again once you're connected." }));
      if (!done.ok) return setError(done.message);
      toast(`We've emailed ${first ?? "them"} a way in`);
      setOpen(false);
      setForm({ name: "", email: "" });
      router.refresh();
    });
  };
  const remove = (email: string, name: string) =>
    start(async () => {
      const done = await removePersonAction({ projectId, email }).catch(() => ({ ok: false as const, message: "You're offline. Try again once you're connected." }));
      toast(done.ok ? `${name} is off the project` : done.message);
      if (done.ok) router.refresh();
    });

  return (
    <>
      <section className="pf-c-section pf-c-first" aria-label={clientName}>
        <h2 className="pf-c-h">
          {clientName} <span>{1 + people.added.length}</span>
        </h2>
        <div className="pf-c-people">
          <Row lead={<Face photo={people.contact.photo} name={people.contact.name} />} name={people.contact.name} meta={isContact ? "You, main contact" : "Main contact"} />
          {people.added.map((p) => (
            <Row
              key={p.email}
              lead={<Face photo={p.photo} name={p.name} />}
              name={p.name}
              meta={`${p.email === me ? "You. " : ""}${p.email}, added on ${shortDate(p.addedIso)}`}
              right={
                isContact ? (
                  <Button size="md" tone="ghost" disabled={busy} onClick={() => remove(p.email, p.name)}>
                    Remove
                  </Button>
                ) : undefined
              }
            />
          ))}
        </div>
        {isContact && (
          <Dialog.Root open={open} onOpenChange={(o) => (setOpen(o), setError(null))}>
            <div className="pf-c-person-add">
              <Button size="md" tone="primary" onClick={() => setOpen(true)}>
                Add someone
              </Button>
            </div>
            <Dialog.Portal>
              <div {...pfPortal}>
                <Dialog.Backdrop className="pf-scrim pf-ask-scrim" />
                <Dialog.Popup className="pf-ask pf-c-person-sheet">
                  <span className="pf-ask-grab" aria-hidden />
                  <div className="pf-ask-head">
                    <Dialog.Title className="pf-c-icon-title">Add someone to {project}</Dialog.Title>
                    <IconButton icon="close" label="Close" onClick={() => setOpen(false)} />
                  </div>
                  <Dialog.Description className="pf-c-icon-what">They can do everything you can: read it, write to us, approve work and sign. Only you can add or remove people.</Dialog.Description>
                  <form className="pf-c-person-form" onSubmit={add}>
                    <Field tone="client" label="Their name" name="name" inputMode="text" autoComplete="off" required value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v.slice(0, 60) }))} />
                    <Field tone="client" label="Their email" name="email" inputMode="email" autoComplete="off" required value={form.email} onChange={(v) => setForm((f) => ({ ...f, email: v.slice(0, 254) }))} />
                    <p className="pf-ask-then" role={error ? "alert" : undefined} data-error={error ? "" : undefined}>
                      {error ?? `We email ${first || "them"} a link to the project. There's no password; they sign in with a code we send.`}
                    </p>
                    <div className="pf-c-person-do">
                      <Button size="md" tone="primary" type="submit" disabled={busy || !form.name.trim() || !form.email.trim()}>
                        {busy ? "Adding" : first ? `Add ${first}` : "Add them"}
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
        )}
      </section>
      {people.crew.length > 0 && (
        <section className="pf-c-section" aria-label="From Blank">
          <h2 className="pf-c-h">
            From Blank <span>{people.crew.length}</span>
          </h2>
          <div className="pf-c-people">
            {people.crew.map((c) => (
              <Row key={c.id} lead={<PassFace className="pf-c-person-card" name={c.name} title={c.title} city={c.city} style={styleOf(c.pass, c.name)} />} name={c.name} meta={c.owner ? "Runs the project" : (c.title ?? "Works on it")} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
