"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { revokeAction } from "@/app/(platform)/admin/settings/actions";
import { Button } from "@/components/platform/button";
import { PassFace } from "@/components/platform/join/pass";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useKey } from "@/components/platform/use-key";
import { styleOf } from "@/lib/crew/pass";
import { agoLabel, daysBetween, istDate } from "@/lib/platform/format";
import type { CrewSettings, Invite, Member, MySignIn } from "@/lib/server/crew";
import type { BusinessData } from "@/lib/server/invoices";
import { BusinessSettings } from "./business-settings";
import { InviteDialog } from "./invite-dialog";
import { SignInSettings } from "./sign-in-settings";

const runsOut = (i: Invite, nowIso: string) => {
  const days = daysBetween(istDate(new Date(nowIso)), istDate(new Date(i.expiresIso)));
  return days <= 0 ? "Runs out today" : days === 1 ? "Runs out tomorrow" : `Runs out in ${days} days`;
};

/** Settings: the crew and the invites still out, how you sign in, and what our invoices say. C or the button invites someone. */
export function SettingsView({ members, invites: served, live, me, mine, github, business, inviting, nowIso }: CrewSettings & { mine: MySignIn | null; /** null without a database */ business: BusinessData | null; github: "linked" | "failed" | null; me: { id: string; name: string }; inviting: boolean; nowIso: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(inviting);
  const button = useRef<HTMLButtonElement>(null);
  const [, startTransition] = useTransition();
  const [invites, drop] = useOptimistic(served, (list, id: number) => list.filter((i) => i.id !== id));
  // Cmd K can ask for the invite while this page is already open
  const [asked, setAsked] = useState(inviting);
  if (asked !== inviting) {
    setAsked(inviting);
    if (inviting) setOpen(true);
  }
  useKey("c", (e) => {
    e.preventDefault();
    setOpen(true);
  }, []);
  const close = (next: boolean) => {
    setOpen(next);
    if (!next && inviting) router.replace("/admin/settings", { scroll: false });
  };
  const revoke = (i: Invite) =>
    startTransition(async () => {
      drop(i.id);
      const result = await revokeAction(i.id).catch(() => "failed" as const);
      if (result === "cancelled") toast("Invite cancelled", { about: i.claimedName ?? i.title ?? undefined });
      else toast(result === "closed" ? "Too late, that invite was already used or cancelled." : "Didn't cancel it. Try again.");
    });

  return (
    <section className="pf-page" aria-label="Settings">
      <header className="pf-head">
        <h1>Settings</h1>
        <span className="pf-grow" />
        <Button ref={button} tone="primary" hint="C" onClick={() => setOpen(true)}>
          Invite someone
        </Button>
      </header>
      <div className="pf-scroll">
        <div role="group" aria-label="Crew">
          <GroupHead label="Crew" count={members.length} />
          <ul className="pf-passes">
            {members.map((m) => (
              <li key={m.id}>
                <PassFace name={m.name} title={m.title} city={m.city} style={styleOf(m.pass, m.name)} />
                <p>
                  {m.email ?? "No email, can't sign in"}
                  {m.id === me.id && " · You"}
                </p>
                {live && m.email && <p className="dim">{seen(m, nowIso)}</p>}
              </li>
            ))}
          </ul>
        </div>
        {invites.length > 0 && (
          <div role="group" aria-label="Invited">
            <GroupHead label="Invited" count={invites.length} />
            {invites.map((i) => (
              <div key={i.id} className="lr" data-pf="ListRow">
                <span className="lrl">
                  <StatusGlyph state={i.claimedEmail ? "waiting" : "request"} />
                </span>
                <span className="lrt">{i.claimedName ?? i.title ?? "Someone new"}</span>
                <span className="lrsub">{i.claimedEmail ? `Has to open the link sent to ${i.claimedEmail}` : `Invited by ${i.invitedBy}, not filled in yet`}</span>
                <span className="lrsp" />
                <span className="pf-set-note">{runsOut(i, nowIso)}</span>
                <Button tone="ghost" onClick={() => revoke(i)} aria-label={`Cancel the invite for ${i.claimedName ?? i.title ?? "someone new"}`}>
                  Cancel
                </Button>
              </div>
            ))}
          </div>
        )}
        {mine && (
          <div role="group" aria-label="How you sign in">
            <GroupHead label="How you sign in" />
            <SignInSettings mine={mine} github={github} />
          </div>
        )}
        {business && (
          <div role="group" aria-label="Business" id="business">
            <GroupHead label="Business" />
            <BusinessSettings business={business} />
          </div>
        )}
      </div>
      <InviteDialog open={open} onOpenChange={close} live={live} opener={button} />
    </section>
  );
}

function GroupHead({ label, count }: { label: string; count?: number }) {
  return (
    <div className="gh" data-pf="GroupHeader">
      <span className="ghl">{label}</span>
      {count !== undefined && <span className="ghc">{count}</span>}
      <span className="ghs" />
    </div>
  );
}

const seen = (m: Member, nowIso: string) =>
  m.lastSeenIso ? `Seen ${agoLabel(istDate(new Date(m.lastSeenIso)), istDate(new Date(nowIso))).toLowerCase()}` : m.hasSignedIn ? "Signed out" : "Hasn't signed in yet";
