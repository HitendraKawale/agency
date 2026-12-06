"use client";

import { useState } from "react";
import { Button } from "@/components/platform/button";
import { Field } from "@/components/platform/primitives";
import { Wordmark } from "@/components/platform/admin/sidebar";
import { LINK_MINUTES } from "@/lib/auth/link";
import { sendSignInLink, type SendResult } from "@/lib/auth/client";

const problem: Record<Exclude<SendResult, "sent">, string> = {
  limited: "Too many tries from here. Wait a minute, then send it again.",
  failed: "The link didn't send. Try again in a minute.",
};

/** The sign-in form: email, send, then "check your email" in its place. */
export function SignInForm({ next, linkFailed }: { next: string; linkFailed: boolean }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | SendResult>("idle");

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    setState(await sendSignInLink(email.trim(), next));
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
            {linkFailed && state === "idle" && <p role="alert">That link has expired or was already used. Send a new one.</p>}
            <Field label="Email" type="email" name="email" inputMode="email" autoComplete="email" autoFocus required value={email} onChange={setEmail} />
            {(state === "limited" || state === "failed") && <p role="alert">{problem[state]}</p>}
            <div>
              <Button tone="primary" type="submit" disabled={state === "sending"}>
                {state === "sending" ? "Sending" : "Send sign-in link"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
