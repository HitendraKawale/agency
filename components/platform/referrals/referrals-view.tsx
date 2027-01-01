"use client";

// Referrers (Doop frame "Z1"), built as the crew's own page is: a row for each person, which opens where it is. Everything
// about someone is in their row: the projects they brought with their cut of each, their link, their details, and delete.
import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useMemo, useOptimistic, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { answerInviteAction, deleteReferrerAction, editReferrerAction, endReferrerAction, joiningLinkAction, linkProjectsAction, setCutAction, undoCreditAction, undoInviteAnswerAction, unlinkProjectAction } from "@/app/(platform)/admin/referrals/actions";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { PassFace } from "@/components/platform/join/pass";
import { Field, ProjectIcon, StateNotice, TextArea } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { styleOf } from "@/lib/crew/pass";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { MAX_REFERRER_NOTE, type ReferrerDetails } from "@/lib/referrals/details";
import type { WaitingInvite } from "@/lib/referrals/invite";
import type { ReferralsData } from "@/lib/referrals/load";
import { DEFAULT_CUT, earned, linkText, linkUrl, type Linkable, type ReferrerRecord } from "@/lib/referrals/share";
import { notSaved, type Saved } from "@/lib/server/saved";
import { AddReferrer, type Made } from "./add-referrer";
import { CutField } from "./cut";
import { LinkPicker, type Pick } from "./link-picker";
import "@/components/platform/settings/settings.css";
import "./referrals.css";

type Props = ReferralsData & { invites: WaitingInvite[]; live: boolean; initialPeek?: string; initialNew?: boolean };

/** "Lumen Clinics, Kestrel Freight and 2 more" */
const names = (all: string[]) => (all.length > 3 ? `${all.slice(0, 2).join(", ")} and ${all.length - 2} more` : new Intl.ListFormat("en-GB").format(all));
const brought = (r: ReferrerRecord) => {
  const clients = [...new Set(r.projects.map((p) => p.clientName))];
  return clients.length ? `Sent ${names(clients)}` : "Nobody sent yet";
};
const undoCredit = (auditIds: number[]) => () =>
  void undoCreditAction(auditIds)
    .catch(() => notSaved())
    .then((r) => toast(r.ok ? "Put back" : r.message));

export function ReferralsView({ referrers, linkable, invites, live, initialPeek, initialNew = false }: Props) {
  const router = useRouter();
  useRefresh(live);
  const [open, setOpen] = useState<string | null>(initialPeek ?? null);
  const [adding, setAdding] = useState<{ open: boolean; link: Made | null }>({ open: initialNew && live, link: null });
  // Cmd K and the Source menu can ask for the window while this page is already open
  const [asked, setAsked] = useState(initialNew);
  if (asked !== initialNew) {
    setAsked(initialNew);
    if (initialNew && live) setAdding({ open: true, link: null });
  }
  const button = useRef<HTMLButtonElement>(null);
  const joined = referrers.filter((r) => r.email || r.endedIso);
  const waiting = referrers.filter((r) => !joined.includes(r));
  const list = useRef<HTMLDivElement>(null);
  useRowMotion(list, useMemo(() => [...referrers, ...invites], [referrers, invites]), "referrers");
  const add = () => setAdding({ open: true, link: null });
  useKey("c", (e: KeyboardEvent) => (e.preventDefault(), add()), [], live);
  const commands = useMemo(() => (live ? { group: "Referrers", commands: [{ id: "page-add", group: "Referrers", label: "Add a referrer", lead: { kind: "icon" as const, name: "plus" as const }, keys: ["C"], run: { kind: "page" as const, id: "add" } }], hides: [] } : null), [live]);
  useRegisterPageCommands(commands, (id) => id === "add" && add());

  const send = async (r: ReferrerRecord) => {
    const result = await joiningLinkAction(r.id).catch(() => notSaved("Didn't get the link. Try again."));
    if (!result.ok) return toast(result.message);
    setAdding({ open: true, link: { id: r.id, name: r.name, url: result.url, untilIso: result.untilIso } });
  };

  return (
    <section className="pf-page pf-refs" aria-label="Referrers">
      <header className="pf-head">
        <h1>Referrers</h1>
        <span className="pf-grow" />
        {live && (
          <Button ref={button} tone="primary" hint="C" onClick={add} aria-keyshortcuts="C" data-head-action>
            Add a referrer
          </Button>
        )}
      </header>
      <div className="pf-scroll">
        {referrers.length === 0 && invites.length === 0 ? (
          <div className="pf-notice">
            <StateNotice lead={<Icon name="referral" />} title="No referrers yet" body="Someone who sends you a client gets a cut of what that client pays, and you set it for each project. Add them and send them their link." action={live && <Button onClick={add}>Add a referrer</Button>} />
          </div>
        ) : (
          <div className="pf-set pf-crew" ref={list}>
            {invites.length > 0 && (
              <Group title="Asking to join" count={invites.length}>
                {invites.map((i) => (
                  <Asking key={i.id} invite={i} />
                ))}
              </Group>
            )}
            {joined.length > 0 && (
              <Group title="Referrers" quiet count={joined.length}>
                {joined.map((r) => (
                  <Person key={r.id} r={r} linkable={linkable} live={live} open={open === r.id} onOpen={() => setOpen((o) => (o === r.id ? null : r.id))} onSend={() => void send(r)} />
                ))}
              </Group>
            )}
            {waiting.length > 0 && (
              <Group title="Not joined yet" count={waiting.length}>
                {waiting.map((r) => (
                  <Person key={r.id} r={r} linkable={linkable} live={live} open={open === r.id} onOpen={() => setOpen((o) => (o === r.id ? null : r.id))} onSend={() => void send(r)} />
                ))}
              </Group>
            )}
          </div>
        )}
      </div>
      <AddReferrer
        open={adding.open}
        link={adding.link}
        onOpenChange={(next) => {
          setAdding((a) => ({ ...a, open: next }));
          if (!next && initialNew) router.replace("/admin/referrals", { scroll: false });
        }}
        onOpenPerson={(id) => {
          setAdding({ open: false, link: null });
          setOpen(id);
        }}
        linkable={linkable}
        referrers={referrers}
        live={live}
        opener={button}
      />
    </section>
  );
}

function Group({ title, count, quiet = false, children }: { title: string; count: number; /** the page is called this already */ quiet?: boolean; children: ReactNode }) {
  return (
    <section data-group-key={title} aria-label={title}>
      {!quiet && (
        <h2>
          {title} <span>{count}</span>
        </h2>
      )}
      <div className="pf-set-group">{children}</div>
    </section>
  );
}

/** Someone a referrer wants added too: who asked, what they said, and yes or no. */
function Asking({ invite: i }: { invite: WaitingInvite }) {
  const [busy, start] = useTransition();
  const by = firstName(i.by.name);
  const answer = (said: "yes" | "no") =>
    start(async () => {
      const result = await answerInviteAction({ id: i.id, answer: said }).catch(() => notSaved());
      if (!result.ok) return void toast(result.message);
      const undo = () => void undoInviteAnswerAction({ id: i.id }).catch(() => notSaved()).then((r) => toast(r.ok ? "Taken back" : r.message));
      toast(said === "yes" ? `Emailing ${i.name} their link` : `No thanks to ${i.name}. ${by} sees it on their home`, { about: i.email, undo, ms: 10_000 });
    });
  return (
    <div className="pf-invited" data-row-id={`invite-${i.id}`}>
      <StatusGlyph state="waiting" />
      <div>
        <strong>{i.name}</strong>
        <p>
          {i.by.name} asked on {shortDate(i.atIso)}
          {i.note && `: "${i.note}"`}
        </p>
        <p>
          {i.email}. {i.known}
        </p>
      </div>
      <Button tone="ghost" disabled={busy} onClick={() => answer("no")}>
        No thanks
      </Button>
      <Button tone="primary" disabled={busy} onClick={() => answer("yes")}>
        Say yes
      </Button>
    </div>
  );
}

function Person({ r, linkable, live, open, onOpen, onSend }: { r: ReferrerRecord; linkable: Linkable[]; live: boolean; open: boolean; onOpen: () => void; onSend: () => void }) {
  const first = firstName(r.name);
  const face = { name: first, title: r.clientId ? "Client and referrer" : "Referrer", style: r.pass ? styleOf(r.pass, r.name) : ("black" as const), label: `${r.name}'s card` };
  const [busy, start] = useTransition();
  // what was just set shows until the page has it back
  const [cuts, showCut] = useOptimistic<Record<string, number>, { id: string; pct: number }>({}, (all, c) => ({ ...all, [c.id]: c.pct }));
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState<(Pick & { pct: number }) | null>(null);
  const [leaving, setLeaving] = useState<"delete" | "end" | null>(null);
  const remove = useRef<HTMLButtonElement>(null);
  const total = earned(r);
  const linked = useMemo(() => new Set(r.projects.map((p) => p.id)), [r.projects]);
  // nobody refers themselves
  const offered = useMemo(() => linkable.filter((p) => p.clientId !== r.clientId), [linkable, r.clientId]);
  const manage = live && !r.endedIso;

  const cut = (projectId: string, next: number) =>
    start(async () => {
      showCut({ id: projectId, pct: next });
      const result = await setCutAction({ referrerId: r.id, projectId, pct: next }).catch(() => notSaved());
      if (!result.ok) toast(result.message);
    });
  const link = (p: Pick & { pct: number }, past = false) =>
    start(async () => {
      setAsk(null);
      const result = await linkProjectsAction({ referrerId: r.id, past, pct: p.pct, picks: [{ kind: p.kind, id: p.id }] }).catch(() => notSaved());
      toast(result.ok ? `Linked to ${first}` : result.message, result.ok ? { about: p.name, undo: undoCredit(result.auditIds) } : undefined);
    });
  const unlink = (projectId: string, name: string) =>
    start(async () => {
      const result = await unlinkProjectAction({ referrerId: r.id, projectId }).catch(() => notSaved());
      toast(result.ok ? `Not ${first}'s any more` : result.message, result.ok ? { about: name, undo: undoCredit(result.auditIds) } : undefined);
    });
  const end = (ended: boolean) =>
    start(async () => {
      const result = await endReferrerAction({ id: r.id, ended }).catch(() => notSaved());
      toast(result.ok ? (ended ? `${first}'s link stopped. What they brought still counts` : `${first}'s link works again`) : result.message);
    });
  const copy = () =>
    void navigator.clipboard.writeText(linkUrl(r.id)).then(
      () => toast("Copied", { about: linkText(r.id) }),
      () => toast(`Couldn't copy it. It is ${linkText(r.id)}`),
    );

  const about = r.endedIso ? `Ended on ${shortDate(r.endedIso)}. ${brought(r)}` : r.email ? brought(r) : `Hasn't joined${r.projects.length ? `. ${brought(r)}` : ""}`;
  return (
    <div className="pf-person" data-row-id={r.id} data-open={open}>
      <button type="button" className="pf-person-row pf-ref-person" aria-expanded={open} aria-controls={`ref-${r.id}`} onClick={onOpen}>
        <PassFace {...face} />
        <span>
          <strong>{r.name}</strong>
          <small>{about}</small>
        </span>
        <span className="pf-ref-earned">{total > 0 ? `Earned ${formatRupees(total)}` : ""}</span>
        <span className="pf-person-turn">
          <Icon name="chevron" />
        </span>
      </button>
      <div className="pf-person-more" id={`ref-${r.id}`} inert={!open}>
        <div>
          <div className="pf-person-body">
            <PassFace {...face} />
            <div>
              {!r.email && manage && (
                <div className="pf-ref-join">
                  <p>
                    {r.link ? `The joining link works until ${shortDate(r.link.untilIso)}.` : `${first} has no joining link that works.`}
                    {r.link?.clash && ` Someone tried it with ${r.link.clash}'s email, who is a referrer already. If they're the same person, delete this one and link the projects there.`}
                  </p>
                  <Button tone="primary" onClick={onSend}>
                    Send the joining link
                  </Button>
                </div>
              )}
              <div className="pf-ref-brought">
                <span className="fdl">{r.projects.length ? "Projects, and their cut of what's left after costs" : "Projects they brought"}</span>
                {r.projects.map((p) => (
                  <div key={p.id} className="pf-ref-project">
                    <ProjectIcon src={p.icon} />
                    <span>
                      <a href={`/admin/pipeline?peek=${p.id}`}>{p.name}</a> {p.name !== p.clientName && <small>{p.clientName}</small>}
                    </span>
                    <span className="mono" data-none={p.earnedPaise ? undefined : ""}>
                      {formatRupees(p.earnedPaise)}
                    </span>
                    <CutField value={cuts[p.id] ?? p.pct} label={`${first}'s cut of ${p.name}`} disabled={!manage} onChange={(n) => cut(p.id, n)} />
                    {live && <IconButton icon="close" label={`Unlink ${p.name}`} onClick={() => unlink(p.id, p.name)} />}
                  </div>
                ))}
                {ask && (
                  <div className="pf-ref-ask" role="group" aria-label={`Link ${ask.name}`}>
                    <div className="pf-ref-project">
                      <ProjectIcon src={ask.icon} />
                      <span>
                        {ask.name} <small>{ask.about}</small>
                      </span>
                      <CutField now value={ask.pct} label={`${first}'s cut of ${ask.name}`} onChange={(pct) => setAsk((a) => a && { ...a, pct })} />
                      <IconButton icon="close" label="Cancel" onClick={() => setAsk(null)} />
                    </div>
                    <p>
                      {formatRupees(ask.paidPaise)} is paid already. Does {first} get a cut of that too?
                    </p>
                    <Button autoFocus onClick={() => link(ask)}>
                      Only from today
                    </Button>
                    <Button onClick={() => link(ask, true)}>Count it too</Button>
                  </div>
                )}
                {manage && <LinkPicker linkable={offered} chosen={linked} onPick={(p) => (p.paidPaise > 0 ? setAsk : link)({ ...p, pct: DEFAULT_CUT })} />}
              </div>
              {editing ? (
                <Details r={r} onDone={() => setEditing(false)} />
              ) : (
                (r.email || r.note) && (
                  <p className="pf-person-all">
                    {[r.email && `${r.email}${r.joinedIso ? `, joined on ${shortDate(r.joinedIso)}` : ""}`, r.note].filter(Boolean).join(". ")}
                  </p>
                )
              )}
              {live && (
                <div className="pf-person-acts">
                  {!r.endedIso && (
                    <Button tone="ghost" onClick={copy}>
                      Copy the link they share
                    </Button>
                  )}
                  {!editing && (
                    <Button tone="ghost" onClick={() => setEditing(true)}>
                      Edit details
                    </Button>
                  )}
                  {r.endedIso && (
                    <Button tone="ghost" disabled={busy} onClick={() => end(false)}>
                      Start again
                    </Button>
                  )}
                  {!(r.endedIso && r.payouts.length > 0) && (
                    <Button ref={remove} tone="ghost" disabled={busy} onClick={() => setLeaving(r.payouts.length ? "end" : "delete")}>
                      Delete
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <Dialog.Root open={leaving !== null} onOpenChange={(o) => !o && setLeaving(null)}>
        <Dialog.Portal>
          <div {...pfPortal}>
            <Dialog.Backdrop className="pf-scrim" />
            <Dialog.Popup className="pf-overlay pop pf-invite pf-app" data-pf-modal finalFocus={remove}>
              <div className="pf-invite-side">
                <Dialog.Title>{r.payouts.length ? `${first} has been paid before` : `Delete ${first}?`}</Dialog.Title>
                <Dialog.Description>
                  {r.payouts.length
                    ? `We keep a record of that, so ${first} can't be deleted. Ending stops the link and keeps the record.`
                    : `Their link stops and they can't sign in as a referrer. ${r.projects.length ? `The projects stay, linked to nobody${total > 0 ? `, and the ${formatRupees(total)} ${first} earned goes with them` : ""}. ` : ""}This can't be undone.`}
                </Dialog.Description>
                <div className="pf-invite-act">
                  <Button
                    tone="primary"
                    onClick={() => {
                      setLeaving(null);
                      if (r.payouts.length) return end(true);
                      start(async () => {
                        const result = await deleteReferrerAction(r.id).catch(() => notSaved());
                        toast(result.ok ? `${first} is deleted` : result.message);
                      });
                    }}
                  >
                    {r.payouts.length ? `End ${first}` : `Delete ${first}`}
                  </Button>
                  <Dialog.Close render={<Button tone="ghost">Keep them</Button>} />
                </div>
              </div>
            </Dialog.Popup>
          </div>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

/** Their name, email and a note, changed where they are. */
function Details({ r, onDone }: { r: ReferrerRecord; onDone: () => void }) {
  const [from] = useState<ReferrerDetails>(() => ({ name: r.name, email: r.email, clientId: r.clientId, takes: r.takes, note: r.note }));
  const [to, setTo] = useState(from);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const set = (patch: Partial<ReferrerDetails>) => (setError(null), setTo((d) => ({ ...d, ...patch })));
  const save = (e: FormEvent) => {
    e.preventDefault();
    start(async () => {
      const result: Saved = await editReferrerAction({ id: r.id, from, to }).catch(() => notSaved());
      if (!result.ok) return setError(result.message);
      onDone();
    });
  };
  return (
    <form className="pf-ref-details" onSubmit={save}>
      <Field label="Name" inputMode="text" autoFocus required maxLength={80} autoComplete="off" value={to.name} onChange={(name) => set({ name })} />
      <Field label="Email" type="email" inputMode="email" maxLength={120} autoComplete="off" value={to.email} onChange={(email) => set({ email })} />
      <TextArea label="Note, only the crew sees it" maxLength={MAX_REFERRER_NOTE} value={to.note} onChange={(note) => set({ note })} />
      {error && <p role="alert">{error}</p>}
      <div>
        <Button tone="primary" type="submit" disabled={busy}>
          Save
        </Button>
        <Button tone="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
