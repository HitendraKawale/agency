"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { encode } from "uqr";
import { linkGithubAction, removePasskeyAction, startAppAction, stopAppAction, unlinkGithubAction } from "@/app/(platform)/admin/settings/security";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { signOut } from "@/lib/auth/client";
import { addPasskey, type PasskeyAdded } from "@/lib/auth/passkey-client";
import type { CodeResult } from "@/lib/auth/security";
import { shortDate } from "@/lib/platform/format";
import type { MySignIn } from "@/lib/server/crew";

const problem: Record<Exclude<CodeResult, "ok">, string> = {
  wrong: "That code isn't right. Try the one showing now.",
  locked: "Too many wrong codes. Wait 15 minutes, then try again.",
  failed: "It didn't go through. Try again.",
};

const passkeyProblem: Record<Exclude<PasskeyAdded, "added" | "cancelled" | "code">, string> = {
  ...problem,
  failed: "It didn't save. Try again.",
  already: "This device has a passkey for you already.",
  unsupported: "This browser can't make passkeys.",
  stale: "You signed in a while ago. Sign out, sign in again, then add it.",
};

/** How you sign in: the emailed link, GitHub once it is linked, a passkey, and a code from an authenticator app on top of the first two. */
export function SignInSettings({ mine, github }: { mine: MySignIn; /** how a trip to GitHub to link it ended */ github: "linked" | "failed" | null }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [open, setOpen] = useState<"app" | "passkey" | "stale" | null>(null);
  // the dialog keeps what it says while it closes
  const [about, setAbout] = useState(open);
  if (open && open !== about) setAbout(open);
  const [toApp, toPasskey] = [useRef<HTMLButtonElement>(null), useRef<HTMLButtonElement>(null)];
  const link = () =>
    start(async () => {
      const url = await linkGithubAction().catch(() => null);
      if (url) window.location.assign(url);
      else toast("Couldn't reach GitHub. Try again.");
    });
  const unlink = () =>
    start(async () => {
      const done = await unlinkGithubAction().catch(() => false);
      toast(done ? "GitHub unlinked" : "Didn't unlink it. Try again.");
      if (done) router.replace("/admin/settings", { scroll: false });
    });

  const add = () =>
    start(async () => {
      const result = await addPasskey();
      if (result === "added") {
        toast("Passkey added");
        router.refresh();
      } else if (result === "code") setOpen("passkey");
      else if (result === "stale") setOpen("stale");
      else if (result !== "cancelled") toast(passkeyProblem[result]);
    });
  const remove = (id: string) =>
    start(async () => {
      const done = await removePasskeyAction(id).catch(() => false);
      toast(done ? "Passkey removed" : "Didn't remove it. Try again.");
    });

  return (
    <>
      <Row title="Email" about={`A link sent to ${mine.email}`} />
      <Row title="GitHub" about={!mine.githubReady ? "Not set up for BLANK yet" : mine.github ? "Linked. It signs you in without the email" : github === "failed" ? "It didn't link. That account may belong to someone else here" : "Not linked"}>
        {mine.github ? (
          <Button tone="ghost" onClick={unlink} disabled={busy}>
            Unlink
          </Button>
        ) : (
          mine.githubReady && (
            <Button tone="ghost" onClick={link} disabled={busy}>
              Link GitHub
            </Button>
          )
        )}
      </Row>
      {mine.passkeys.map((p) => (
        <Row key={p.id} title="Passkey" about={`${p.name ? `In ${p.name}, added` : "Added"} ${shortDate(p.addedOn)}`}>
          <Button tone="ghost" onClick={() => remove(p.id)} disabled={busy} aria-label={`Remove the passkey ${p.name ? `in ${p.name}` : `added ${shortDate(p.addedOn)}`}`}>
            Remove
          </Button>
        </Row>
      ))}
      <Row title={mine.passkeys.length ? "Another passkey" : "Passkey"} about={mine.passkeys.length ? "For another device or password manager" : "Sign in with your face, fingerprint or screen lock. No email, no code"}>
        <Button ref={toPasskey} tone={mine.passkeys.length ? "ghost" : "quiet"} onClick={add} disabled={busy}>
          Add a passkey
        </Button>
      </Row>
      <Row title="Authenticator app" about={mine.app ? "On. You give a code after the email or GitHub" : "Off. Turn it on to be asked for a code after the email or GitHub"}>
        <Button ref={toApp} tone={mine.app ? "ghost" : "quiet"} onClick={() => setOpen("app")}>
          {mine.app ? "Turn off" : "Turn on"}
        </Button>
      </Row>
      <Dialog.Root open={open !== null} onOpenChange={(o) => !o && setOpen(null)} onOpenChangeComplete={(o) => !o && router.refresh()}>
        <Dialog.Portal>
          <div {...pfPortal}>
            <Dialog.Backdrop className="pf-scrim" />
            <Dialog.Popup className="pf-overlay pop pf-invite pf-app" data-pf-modal finalFocus={about === "app" ? toApp : toPasskey}>
              <div className="pf-invite-close">
                <Dialog.Close render={<IconButton icon="close" label="Close" keys={["Esc"]} />} />
              </div>
              {about === "passkey" ? <PasskeyCode done={() => setOpen(null)} /> : about === "stale" ? <Stale /> : mine.app ? <TurnOff done={() => setOpen(null)} /> : <TurnOn done={() => setOpen(null)} />}
            </Dialog.Popup>
          </div>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

function Row({ title, about, children }: { title: string; about: string; children?: ReactNode }) {
  return (
    <div className="lr pf-way" data-pf="ListRow">
      <span className="lrt">{title}</span>
      <span className="lrsub">{about}</span>
      <span className="lrsp" />
      {children}
    </div>
  );
}

const firstCode = async (code: string): Promise<CodeResult> => {
  const res = await fetch("/admin/settings/confirm-code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) }).catch(() => null);
  const { result } = (await res?.json().catch(() => ({ result: "failed" }))) ?? { result: "failed" };
  return result === "ok" || result === "wrong" || result === "locked" ? result : "failed";
};

function TurnOn({ done }: { done: () => void }) {
  const [app, setApp] = useState<{ uri: string; recovery: string[] } | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "saved" | Exclude<CodeResult, "ok">>("idle");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);

  const begin = async () => {
    setState("busy");
    const made = await startAppAction().catch(() => null);
    setApp(made);
    setState(made ? "idle" : "failed");
  };
  const confirm = async (given: string) => {
    setState("busy");
    const result = await firstCode(given);
    setCode("");
    setState(result === "ok" ? "saved" : result);
  };
  const typed = (v: string) => {
    const digits = v.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length === 6 && state !== "busy") void confirm(digits);
  };

  if (app && state === "saved")
    return (
      <div className="pf-invite-side">
        <Dialog.Title>It&apos;s on. Keep these</Dialog.Title>
        <Dialog.Description>If you lose your phone, each of these signs you in once. We can&apos;t show them again.</Dialog.Description>
        <ul className="pf-codes">
          {app.recovery.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="pf-invite-act">
          <Button tone="primary" onClick={() => void navigator.clipboard.writeText(app.recovery.join("\n")).then(() => setCopied(true), () => toast("Couldn't copy them. Select them by hand."))}>
            {copied ? "Copied" : "Copy the codes"}
          </Button>
          <Button tone="ghost" onClick={done}>
            Done
          </Button>
        </div>
      </div>
    );
  if (!app)
    return (
      <div className="pf-invite-side">
        <Dialog.Title>Turn on codes</Dialog.Title>
        <Dialog.Description>You&apos;ll need an authenticator app on your phone, like 1Password or Google Authenticator. After this, signing in by email or GitHub takes a code from it. Anywhere else you&apos;re signed in gets signed out.</Dialog.Description>
        {state === "failed" && <p role="alert">{problem.failed}</p>}
        <div className="pf-invite-act">
          <Button tone="primary" onClick={() => void begin()} disabled={state === "busy"} autoFocus>
            {state === "busy" ? "One moment" : "Show the QR code"}
          </Button>
        </div>
      </div>
    );
  const secret = new URL(app.uri).searchParams.get("secret") ?? "";
  return (
    <>
      <Qr text={app.uri} />
      <div className="pf-invite-side">
        <Dialog.Title>Scan this</Dialog.Title>
        <Dialog.Description>Scan it with the app, then type the six numbers it shows. Can&apos;t scan? Type this in instead.</Dialog.Description>
        <code className="pf-secret">{secret.match(/.{1,4}/g)?.join(" ")}</code>
        <form onSubmit={(e: FormEvent) => e.preventDefault()}>
          <Field label="Code from the app" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={typed} />
          {(state === "wrong" || state === "locked" || state === "failed") && <p role="alert">{problem[state]}</p>}
        </form>
      </div>
    </>
  );
}

function TurnOff({ done }: { done: () => void }) {
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "busy" | Exclude<CodeResult, "ok">>("idle");
  const stop = async (e: FormEvent) => {
    e.preventDefault();
    setState("busy");
    const result = await stopAppAction(code).catch(() => "failed" as const);
    if (result !== "ok") {
      setCode("");
      return setState(result);
    }
    toast("Codes are off");
    done();
  };
  return (
    <div className="pf-invite-side">
      <Dialog.Title>Turn off codes</Dialog.Title>
      <Dialog.Description>Type a code from the app, or a recovery code. After this, the email or GitHub is enough to sign in.</Dialog.Description>
      <form onSubmit={stop}>
        <Field label="Code" inputMode="text" autoComplete="one-time-code" autoFocus required value={code} onChange={setCode} />
        {state !== "idle" && state !== "busy" && <p role="alert">{problem[state]}</p>}
        <div className="pf-invite-act">
          <Button tone="primary" type="submit" disabled={state === "busy" || !code.trim()}>
            {state === "busy" ? "Checking" : "Turn off"}
          </Button>
        </div>
      </form>
    </div>
  );
}

/** A passkey signs in without a code, so making one takes a code first. */
function PasskeyCode({ done }: { done: () => void }) {
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "busy" | keyof typeof passkeyProblem>("idle");
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setState("busy");
    const result = await addPasskey(code);
    if (result === "added") {
      toast("Passkey added");
      return done();
    }
    setCode("");
    setState(result === "cancelled" || result === "code" ? "idle" : result);
  };
  return (
    <div className="pf-invite-side">
      <Dialog.Title>Your code first</Dialog.Title>
      <Dialog.Description>A passkey signs you in without a code, so type one from your authenticator app before you add it.</Dialog.Description>
      <form onSubmit={add}>
        <Field label="Code" inputMode="text" autoComplete="one-time-code" autoFocus required value={code} onChange={setCode} />
        {state !== "idle" && state !== "busy" && <p role="alert">{passkeyProblem[state]}</p>}
        <div className="pf-invite-act">
          <Button tone="primary" type="submit" disabled={state === "busy" || !code.trim()}>
            {state === "busy" ? "Waiting for your device" : "Add a passkey"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Stale() {
  return (
    <div className="pf-invite-side">
      <Dialog.Title>Sign in again first</Dialog.Title>
      <Dialog.Description>You signed in more than a day ago. To add a passkey, sign out, sign in again, then come back here.</Dialog.Description>
      <div className="pf-invite-act">
        <Button tone="primary" onClick={() => void signOut("/admin/settings")}>
          Sign out
        </Button>
      </div>
    </div>
  );
}

/** Drawn here, in the browser: the secret in it goes to nobody else. */
function Qr({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const { data, size } = encode(text, { ecc: "M", border: 3 });
    return { size, path: data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("") };
  }, [text]);
  return (
    <svg className="pf-qr" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label="QR code for your authenticator app">
      <path d={`M0 0h${size}v${size}H0z`} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
