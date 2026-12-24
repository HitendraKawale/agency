"use client";

import Link from "next/link";
import { useState } from "react";
import { Wordmark } from "@/components/platform/admin/sidebar";
import { Button } from "@/components/platform/button";
import { Field } from "@/components/platform/primitives";
import { sendCode, type CodeAnswer } from "@/lib/auth/client";

const problem: Record<Exclude<CodeAnswer, "in">, string> = {
  wrong: "That code isn't right. Try the one showing now.",
  over: "This sign-in ran out. Start again.",
  limited: "Too many tries. Wait a few minutes, then start again.",
  failed: "It didn't go through. Try again.",
};

/** The code from the authenticator app, or a recovery code when the phone isn't there. */
export function CodeForm({ next }: { next: string }) {
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "checking" | CodeAnswer>("idle");

  const check = async (given: string) => {
    if (state === "checking" || state === "in") return;
    setState("checking");
    const answer = await sendCode(given, recovery);
    setState(answer);
    // a full load, so every page is asked for again as the person now signed in
    if (answer === "in") window.location.assign(next);
    else setCode("");
  };
  const typed = (v: string) => {
    if (recovery) return setCode(v);
    const digits = v.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length === 6) void check(digits);
  };
  const busy = state === "checking" || state === "in";

  return (
    <main className="pf-signin">
      <div className="pf-signin-box">
        <h1>
          <Wordmark />
        </h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void check(code);
          }}
        >
          <Field key={recovery ? "recovery" : "app"} label={recovery ? "Recovery code" : "Code from your authenticator app"} name="code" inputMode={recovery ? "text" : "numeric"} autoComplete="one-time-code" autoFocus required value={code} onChange={typed} />
          {state !== "idle" && !busy && <p role="alert">{problem[state]}</p>}
          <div className="pf-signin-act">
            {state === "over" || state === "limited" ? (
              <Link href={`/sign-in?next=${encodeURIComponent(next)}`}>Start again</Link>
            ) : (
              <>
                <Button tone="primary" type="submit" disabled={busy || !code}>
                  {busy ? "Checking" : "Sign in"}
                </Button>
                <Button
                  tone="ghost"
                  onClick={() => {
                    setRecovery(!recovery);
                    setCode("");
                    setState("idle");
                  }}
                >
                  {recovery ? "Use the app" : "Use a recovery code"}
                </Button>
              </>
            )}
          </div>
        </form>
      </div>
    </main>
  );
}
