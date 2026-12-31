"use client";

import { CornerDownLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Key, Words } from "@/components/ui/lines";
import { sendAppCode, type CodeAnswer } from "@/lib/auth/client";
import { useArrival } from "./arrival";
import { CodeField, DIGITS, digitsOf, useShake } from "./code-field";
import { Room, siteButton, textButton, Way } from "./room";

type Trouble = Exclude<CodeAnswer, "in"> | "offline";
const problem: Record<Trouble, string> = {
  wrong: "That one didn't work. Try the code showing now.",
  over: "This sign-in ran out. Start again to get a new one.",
  limited: "Too many tries. Wait a few minutes, then start again.",
  failed: "It didn't go through. Try again.",
  refused: "It didn't go through. Try again.",
  offline: "You're offline. Try again once you're connected.",
};

/** /sign-in/code: the six numbers from the authenticator app, or a recovery code when the phone isn't there. */
export function CodeForm({ next }: { next: string }) {
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "checking" | Trouble>("idle");
  const arrival = useArrival(next);
  const { field, shake } = useShake();
  const over = state === "over" || state === "limited";
  const busy = state === "checking" || arrival.arriving;

  const check = async (given = code) => {
    if (busy || !given.trim()) return;
    if (!navigator.onLine) return setState("offline");
    setState("checking");
    const answer = await sendAppCode(given, recovery);
    if (answer === "in") return void arrival.arrive();
    setState(answer);
    if (answer === "failed") return; // the code may be fine: it stays, to be tried again
    await shake();
    setCode((c) => (c === given ? "" : c)); // unless the next one is being typed already
  };
  const typed = (v: string) => {
    if (busy) return;
    if (state !== "idle") setState("idle");
    if (recovery) return setCode(v);
    const digits = digitsOf(v);
    setCode(digits);
    if (digits.length === DIGITS) void check(digits);
  };
  useEffect(() => {
    const online = () => setState((s) => (s === "offline" ? "idle" : s));
    addEventListener("online", online);
    return () => removeEventListener("online", online);
  }, []);

  const swap = () => {
    if (busy) return;
    setRecovery(!recovery);
    setCode("");
    setState("idle");
  };
  const again = `/sign-in?next=${encodeURIComponent(next)}`;
  const row = (form: string, ready: boolean, other: string) =>
    over ? (
      <Button href={again} label="Start again" className={siteButton} />
    ) : (
      <>
        <Way type="submit" form={form} ready={ready} busy={busy && "Checking"} aria-disabled={busy || !code}>
          Sign in
        </Way>
        <span className="flex items-center gap-5 max-[760px]:hidden">
          <Key icon={CornerDownLeft} label="Return" />
          or
        </span>
        <Way onClick={swap} aria-disabled={busy}>
          {other}
        </Way>
        <a href={again} className={textButton}>
          Back
        </a>
      </>
    );
  const shared = { readOnly: busy, wrong: state === "wrong", onType: typed, onSend: () => void check() };

  return (
    <Room
      at={arrival.here ? 2 : recovery ? 1 : 0}
      note={arrival.here ? arrival.note : state === "idle" || busy ? null : recovery && state === "wrong" ? "That one didn't work. Each code works once, so try another." : problem[state as Trouble]}
      going={arrival.going}
      aside={arrival.aside}
      lines={[
        {
          key: "app",
          line: (
            <label htmlFor="si-app-code" className="block">
              <Words text="What does your authenticator app say?" />
            </label>
          ),
          answer: <CodeField form="si-app" id="si-app-code" ref={recovery ? undefined : field} value={recovery ? "" : code} {...shared} />,
          row: row("si-app", code.length === DIGITS, "Use a recovery code"),
        },
        {
          key: "recovery",
          line: (
            <label htmlFor="si-recovery-code" className="block">
              {recovery && <Words text="What's one of your recovery codes?" />}
            </label>
          ),
          answer: <CodeField form="si-recovery" id="si-recovery-code" ref={recovery ? field : undefined} value={recovery ? code : ""} {...shared} inputMode="text" pattern={undefined} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="xxxxx-xxxxx" />,
          row: row("si-recovery", code.trim() !== "", "Use the app"),
        },
        arrival.line,
      ]}
    />
  );
}
