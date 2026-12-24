"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/platform/button";
import { Field } from "@/components/platform/primitives";
import { Wordmark } from "@/components/platform/admin/sidebar";
import { LINK_MINUTES } from "@/lib/auth/link";
import { signInWithPasskey, type PasskeySignIn } from "@/lib/auth/passkey-client";
import { sendSignInLink, signInWithGithub, type SendResult } from "@/lib/auth/client";

type Trouble = Exclude<SendResult, "sent"> | Exclude<PasskeySignIn, "in" | "cancelled">;
const problem: Record<Trouble, string> = {
  unknown: "That passkey isn't on anyone's account here. Use your email.",
  unsupported: "This browser can't use passkeys. Use your email.",
  limited: "Too many tries from here. Wait a minute, then try again.",
  failed: "That didn't go through. Try again in a minute.",
};

const failure = {
  spent: "That link has expired or was already used. Send a new one.",
  refused: "That link can't sign you in any more. If you were joining the crew, ask for a new invite.",
  github: "That GitHub account isn't linked to anyone here. Sign in with your email, then link it in Settings.",
  "github-cancelled": "GitHub didn't sign you in. Try again, or use your email.",
};

/** The sign-in form: email, send, then "check your email" in its place; or a passkey, or GitHub when it is set up. */
export function SignInForm({ next, github, failed }: { next: string; github: boolean; /** why the link or the trip to GitHub that led back here didn't work */ failed: keyof typeof failure | null }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | Trouble>("idle");

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    setState(await sendSignInLink(email.trim(), next));
  };

  const landed = (how: PasskeySignIn) => {
    // a full load, so every page is asked for again as the person now signed in
    if (how === "in") window.location.assign(next);
    else setState(how === "cancelled" ? "idle" : how);
  };
  const viaPasskey = async () => {
    setState("sending");
    landed(await signInWithPasskey());
  };
  // passkeys are offered in the email field's own suggestions too; if that fails, the button is still there
  useEffect(() => {
    const offer = () =>
      void signInWithPasskey(true).then((how) => {
        if (how === "in") window.location.assign(next);
        else if (how === "unknown") setState(how);
      });
    offer();
    // an offer is good for five minutes; a new one takes the old one's place
    const again = setInterval(offer, 4 * 60_000);
    return () => clearInterval(again);
  }, [next]);
  const viaGithub = async () => {
    setState("sending");
    const went = await signInWithGithub(next);
    if (went !== "going") setState(went);
  };

  return (
    <main className="pf-signin">
      <div className="pf-signin-box">
        <h1>
          <Wordmark />
        </h1>
        {state === "sent" ? (
          <>
            <p role="status">
              Check your email. The link works once, for {LINK_MINUTES} minutes.
            </p>
            <div>
              <Button tone="ghost" onClick={() => setState("idle")}>
                Use another email
              </Button>
            </div>
          </>
        ) : (
          <form onSubmit={send}>
            {failed && state === "idle" && <p role="alert">{failure[failed]}</p>}
            <Field label="Email" type="email" name="email" inputMode="email" autoComplete="username webauthn" autoFocus required value={email} onChange={setEmail} />
            {state !== "idle" && state !== "sending" && <p role="alert">{problem[state]}</p>}
            <div className="pf-signin-act">
              <Button tone="primary" type="submit" disabled={state === "sending"}>
                {state === "sending" ? "One moment" : "Send sign-in link"}
              </Button>
            </div>
            <div className="pf-signin-act">
              <Button onClick={() => void viaPasskey()} disabled={state === "sending"}>
                Use a passkey
              </Button>
              {github && (
                <Button onClick={() => void viaGithub()} disabled={state === "sending"}>
                  Use GitHub
                </Button>
              )}
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
