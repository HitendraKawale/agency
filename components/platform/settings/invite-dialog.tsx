"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, useState, type FormEvent, type RefObject } from "react";
import { inviteAction } from "@/app/(platform)/admin/settings/actions";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { PassFace } from "@/components/platform/join/pass";
import { Field } from "@/components/platform/primitives";
import { usual, type Ability } from "@/lib/crew/access";
import { burnt } from "@/lib/crew/pass";
import { Can } from "./can";

type Made = { url: string; until: string };

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/** Make a blank pass for someone: what they do is printed on it, the link is copied, and their name is left to them. */
export function InviteDialog({ open, onOpenChange, live, opener }: { open: boolean; onOpenChange: (open: boolean) => void; live: boolean; /** gets the focus back */ opener: RefObject<HTMLButtonElement | null> }) {
  const [title, setTitle] = useState("");
  const [can, setCan] = useState<Ability[]>([...usual]);
  const [made, setMade] = useState<Made | null>(null);
  const [state, setState] = useState<"idle" | "making" | "failed">("idle");
  const [copied, setCopied] = useState(false);
  const link = useRef<HTMLInputElement>(null);

  const copy = async (url: string) => {
    // a browser that refuses leaves the link selected, to be copied by hand
    const ok = await navigator.clipboard.writeText(url).then(
      () => true,
      () => false,
    );
    setCopied(ok);
    if (!ok) link.current?.select();
  };
  const make = async (e: FormEvent) => {
    e.preventDefault();
    setState("making");
    const invite = await inviteAction(title, can).catch(() => null);
    if (!invite) return setState("failed");
    const url = `${window.location.origin}${invite.path}`;
    setMade({ url, until: day(invite.expiresIso) });
    setState("idle");
    await copy(url);
    // the button that had focus is gone
    link.current?.focus();
  };
  const again = () => {
    setTitle("");
    setCan([...usual]);
    setMade(null);
    setState("idle");
    setCopied(false);
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(o) => {
        if (!o) again();
      }}
    >
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="pf-scrim" />
          <Dialog.Popup className="pf-overlay pop pf-invite" data-pf-modal finalFocus={opener}>
            <div className="pf-invite-pass">
              <PassFace name="" title={title} style="black" life={made ? 1 : burnt(title)} />
            </div>
            <div className="pf-invite-side">
              <div className="pf-invite-close">
                <Dialog.Close render={<IconButton icon="close" label="Close" keys={["Esc"]} />} />
              </div>
              <Dialog.Title>{made ? "Send them this" : "Invite someone"}</Dialog.Title>
              {made ? (
                <>
                  <Dialog.Description>{copied ? "It's copied. " : ""}The first person to use it joins the crew. It stops on {made.until}. We can&apos;t show it again.</Dialog.Description>
                  <input ref={link} className="pf-invite-link" readOnly value={made.url} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
                  <div className="pf-invite-act">
                    <Button tone="primary" onClick={() => void copy(made.url)}>
                      {copied ? "Copied" : "Copy link"}
                    </Button>
                    <Button tone="ghost" onClick={again}>
                      Invite another
                    </Button>
                  </div>
                </>
              ) : (
                <form onSubmit={make}>
                  <Dialog.Description>They get a blank badge and make it their own. They join as a member and see every project and message. You can change this later.</Dialog.Description>
                  <Field label="What do they do? You can leave it out." inputMode="text" autoFocus value={title} onChange={(v) => setTitle(v.slice(0, 32))} />
                  <Can can={can} onChange={setCan} />
                  {(state === "failed" || !live) && <p role="alert">{live ? "Didn't make the link. Try again." : "There's no database here, so invites can't be made."}</p>}
                  <div className="pf-invite-act">
                    <Button tone="primary" type="submit" disabled={state === "making" || !live}>
                      {state === "making" ? "Making it" : "Create the link"}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
