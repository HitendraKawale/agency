"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { removePersonAction, resetSignInAction, revokeAction, setAccessAction, signOutPersonAction } from "@/app/(platform)/admin/settings/actions";
import { Button } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { PassFace } from "@/components/platform/join/pass";
import { useRowMotion } from "@/components/platform/pipeline/use-list-motion";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useKey } from "@/components/platform/use-key";
import { SwitchTabs } from "@/components/platform/view-tabs";
import { accessLine, roleLabel, roles, type Access } from "@/lib/crew/access";
import { styleOf } from "@/lib/crew/pass";
import { agoLabel, daysBetween, firstName, istDate } from "@/lib/platform/format";
import type { CrewSettings, Invite, Member } from "@/lib/server/crew";
import type { Saved } from "@/lib/server/saved";
import { Can } from "./can";
import { SettingsHead } from "./head";
import { InviteDialog } from "./invite-dialog";
import { PeoplePage } from "./people-page";

const runsOut = (i: Invite, nowIso: string) => {
  const days = daysBetween(istDate(new Date(nowIso)), istDate(new Date(i.expiresIso)));
  return days <= 0 ? "runs out today" : days === 1 ? "runs out tomorrow" : `runs out in ${days} days`;
};
const seen = (m: Member, nowIso: string) =>
  !m.email ? "Has no email, so can't sign in" : m.lastSeenIso ? `Seen ${agoLabel(istDate(new Date(m.lastSeenIso)), istDate(new Date(nowIso))).toLowerCase()}` : m.hasSignedIn ? "Signed out" : "Hasn't signed in yet";
/** "You, seen today": one sentence, so only its start is a capital. */
const line = (parts: (string | null)[]) => {
  const said = parts.filter((p) => p !== null);
  const last = said.pop() ?? "";
  return [...said, said.length ? last.charAt(0).toLowerCase() + last.slice(1) : last].join(", ");
};
const FAILED = { ok: false as const, message: "Didn't save. Try again." };

/**
 * Settings, Crew. Everyone sees who is here and what they may do. An admin opens a person to change it, sign them out or
 * remove them, and invites people (C). Nobody changes their own, so the crew always has an admin.
 */
export function People({ members, invites: served, live, me, admin, inviting, nowIso }: CrewSettings & { me: string; admin: boolean; inviting: boolean; nowIso: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(inviting && admin);
  const button = useRef<HTMLButtonElement>(null);
  const [, start] = useTransition();
  const [invites, drop] = useOptimistic(served, (list, id: number) => list.filter((i) => i.id !== id));
  const list = useRef<HTMLDivElement>(null);
  useRowMotion(list, useMemo(() => [...members, ...invites], [members, invites]), "crew");
  // Cmd K can ask for the invite while this page is already open
  const [asked, setAsked] = useState(inviting);
  if (asked !== inviting) {
    setAsked(inviting);
    if (inviting && admin) setInviteOpen(true);
  }
  useKey(
    "c",
    (e) => {
      e.preventDefault();
      setInviteOpen(true);
    },
    [],
    admin,
  );
  const revoke = (i: Invite) =>
    start(async () => {
      drop(i.id);
      const result = await revokeAction(i.id).catch(() => "failed" as const);
      if (result === "cancelled") toast("Invite cancelled", { about: i.claimedName ?? i.title ?? undefined });
      else toast(result === "closed" ? "Too late, that invite was already used or cancelled." : "Didn't cancel it. Try again.");
    });

  return (
    <section className="pf-page" aria-label="Crew">
      <SettingsHead tab="crew">
        {admin && (
          <Button ref={button} tone="primary" hint="C" onClick={() => setInviteOpen(true)}>
            Invite someone
          </Button>
        )}
      </SettingsHead>
      <div className="pf-scroll">
        <div className="pf-set pf-crew" ref={list}>
          <section data-group-key="crew" aria-labelledby="crew-heading">
            <h2 id="crew-heading">
              Crew <span>{members.length}</span>
            </h2>
            <div className="pf-set-group">
              {members.map((m) => (
                <Person key={m.id} m={m} nowIso={nowIso} open={open === m.id} onOpen={() => setOpen((o) => (o === m.id ? null : m.id))} manage={admin && live && m.id !== me} you={m.id === me} />
              ))}
            </div>
          </section>
          {invites.length > 0 && (
            <section data-group-key="invited" aria-labelledby="invited-heading">
              <h2 id="invited-heading">
                Invited <span>{invites.length}</span>
              </h2>
              <div className="pf-set-group">
                {invites.map((i) => (
                  <div key={i.id} data-row-id={`invite-${i.id}`} className="pf-invited">
                    <StatusGlyph state={i.claimedEmail ? "waiting" : "request"} />
                    <div>
                      <strong>{i.claimedName ?? i.title ?? "Someone new"}</strong>
                      <p>
                        {i.claimedEmail ? `Has to open the link sent to ${i.claimedEmail}` : `Invited by ${i.invitedBy}, not filled in yet`}, {runsOut(i, nowIso)}
                      </p>
                    </div>
                    <Button tone="ghost" onClick={() => revoke(i)} aria-label={`Cancel the invite for ${i.claimedName ?? i.title ?? "someone new"}`}>
                      Cancel
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
      {admin && (
        <InviteDialog
          open={inviteOpen}
          onOpenChange={(next) => {
            setInviteOpen(next);
            if (!next && inviting) router.replace("/admin/settings/crew", { scroll: false });
          }}
          live={live}
          opener={button}
        />
      )}
    </section>
  );
}

function Person({ m, nowIso, open, onOpen, manage, you }: { m: Member; nowIso: string; open: boolean; onOpen: () => void; manage: boolean; you: boolean }) {
  const [access, show] = useOptimistic<Access, Access>(m, (_, next) => next);
  const [busy, start] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const remove = useRef<HTMLButtonElement>(null);
  const first = firstName(m.name);

  const change = (next: Access, was: Access = { role: access.role, can: access.can }, undo = true) =>
    start(async () => {
      show(next);
      const result = await setAccessAction({ id: m.id, role: next.role, can: next.can, was }).catch(() => FAILED);
      if (!result.ok) return void toast(result.message);
      if (next.role !== was.role) toast(next.role === "admin" ? `${first} is an admin` : `${first} is a member`, { undo: undo ? () => change(was, next, false) : undefined });
    });
  const act = (what: (id: string) => Promise<Saved>, said: string) =>
    start(async () => {
      const result = await what(m.id).catch(() => FAILED);
      toast(result.ok ? said : result.message);
    });

  const row = (
    <>
      <PassFace name={m.name} title={m.title} city={m.city} style={styleOf(m.pass, m.name)} />
      <span>
        <strong>{m.name}</strong>
        <small>{line([you ? "You" : null, m.title, seen(m, nowIso)])}</small>
      </span>
      <span className="pf-person-role" data-role={access.role}>
        {roleLabel[access.role]}
      </span>
    </>
  );
  return (
    <div className="pf-person" data-row-id={m.id} data-open={open}>
      <button type="button" className="pf-person-row" aria-expanded={open} aria-controls={`person-${m.id}`} onClick={onOpen}>
        {row}
        <span className="pf-person-turn">
          <Icon name="chevron" />
        </span>
      </button>
      <div className="pf-person-more" id={`person-${m.id}`} inert={!open}>
        <div>
          <div className="pf-person-body">
            <PassFace name={m.name} title={m.title} city={m.city} style={styleOf(m.pass, m.name)} />
            <div>
              {manage ? (
                <>
                  <SwitchTabs label={`What ${first} is`} className="pf-roles" active={access.role} onChange={(role) => role !== access.role && change({ role, can: access.can })} tabs={roles.map((r) => ({ id: r, label: roleLabel[r] }))} />
                  {access.role === "admin" ? <p className="pf-person-all">{first} can do everything here, and manages the crew with you.</p> : <Can can={access.can} onChange={(can) => change({ role: access.role, can })} />}
                  <div className="pf-person-acts">
                    <Button tone="ghost" disabled={busy} onClick={() => act(signOutPersonAction, `${first} is signed out everywhere`)}>
                      Sign out everywhere
                    </Button>
                    <Button tone="ghost" disabled={busy} onClick={() => act(resetSignInAction, `${first} signs in by email now, and nothing else`)}>
                      Lost their phone
                    </Button>
                    <Button ref={remove} tone="ghost" disabled={busy} onClick={() => setLeaving(true)}>
                      Remove from the crew
                    </Button>
                  </div>
                </>
              ) : (
                <p className="pf-person-all">
                  {accessLine(access)}.{you && access.role === "admin" ? " Another admin has to change yours." : ""}
                  {m.email && (
                    <>
                      <br />
                      {m.email}
                    </>
                  )}
                </p>
              )}
            </div>
            {manage && (
              <div className="pf-person-page">
                <h3>On the People page</h3>
                <PeoplePage id={m.id} page={m.page} live admin whose={first} />
              </div>
            )}
          </div>
        </div>
      </div>
      <Dialog.Root open={leaving} onOpenChange={setLeaving}>
        <Dialog.Portal>
          <div {...pfPortal}>
            <Dialog.Backdrop className="pf-scrim" />
            <Dialog.Popup className="pf-overlay pop pf-invite pf-app" data-pf-modal finalFocus={remove}>
              <div className="pf-invite-side">
                <Dialog.Title>Remove {first}?</Dialog.Title>
                <Dialog.Description>
                  They&apos;re signed out at once and can&apos;t come back without a new invite. {m.projects === 0 ? "" : m.projects === 1 ? "Their project goes back to nobody. " : `Their ${m.projects} projects go back to nobody. `}What they wrote stays.
                </Dialog.Description>
                <div className="pf-invite-act">
                  <Button
                    tone="primary"
                    onClick={() => {
                      setLeaving(false);
                      act(removePersonAction, `${first} is out of the crew`);
                    }}
                  >
                    Remove {first}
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
