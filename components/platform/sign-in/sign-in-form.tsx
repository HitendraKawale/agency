"use client";

import { CornerDownLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { answerType, Key, Words } from "@/components/ui/lines";
import { Button } from "@/components/ui/button";
import { sendEmailCode, signInWithCode, signInWithGithub } from "@/lib/auth/client";
import { signInWithPasskey, usePasskeys, type PasskeySignIn } from "@/lib/auth/passkey-client";
import { cn, vars } from "@/lib/utils";
import { useArrival, warmBadge } from "./arrival";
import { CodeField, DIGITS, digitsOf, useShake } from "./code-field";
import { mailboxOf } from "./mailbox";
import { beforePaint, forget, remember, useHydrating, useRemembered, type Remembered, type Way } from "./remembered";
import { Room, siteButton, textButton, useWritten, Way as WayOn } from "./room";
import { Ways } from "./ways";

const SEND_AGAIN = 30; // seconds before the same address can be sent another
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PLACEHOLDER = "you@company.com";

type Trouble = "empty" | "unfinished" | "offline" | "often" | "wrong" | "over" | Exclude<PasskeySignIn, "in">;
const problem: Record<Trouble, string> = {
  empty: "Type your email first.",
  unfinished: "That doesn't look like an email.",
  offline: "You're offline. Try again once you're connected.",
  often: "That's a lot of codes for one address. Try again in an hour.",
  wrong: "That one didn't work. Use the code in the newest email.",
  over: "That code has run out. Send another.",
  unknown: "That passkey isn't on anyone's account here. Use your email.",
  unsupported: "This browser can't use passkeys. Use your email.",
  cancelled: "No passkey was used. Try it again, or use your email.",
  limited: "Too many tries from here. Wait a minute, then try again.",
  failed: "That didn't go through. Try again in a minute.",
};

export const failure = {
  spent: "That link has expired or was already used. Sign in with a code instead.",
  refused: "That link can't sign you in any more. If you were joining the crew, ask for a new invite.",
  github: "That GitHub account isn't linked to anyone here. Use your email, then link it in Settings.",
  "github-cancelled": "GitHub didn't sign you in. Try it again, or use your email.",
};

const now = () => Date.now();

/**
 * Waits until the quiet passkey offer made at `since` (performance.now) has its options from the server. It opens as soon as it does,
 * and opening one closes any other, so a press in that first moment would have its own prompt taken away.
 */
async function offerOpen(since: number) {
  const fetched = () => performance.getEntriesByType("resource").some((r) => r.startTime >= since && r.name.endsWith("/passkey/generate-authenticate-options"));
  for (const end = performance.now() + 2000; !fetched() && performance.now() < end; ) await new Promise((r) => setTimeout(r, 30));
}

/** Seconds left until `at`, counted by the clock, so it is right after the tab has slept. */
function useSecondsTo(at: number) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const count = () => setLeft(Math.max(0, Math.ceil((at - now()) / 1000)));
    const first = setTimeout(count);
    const every = setInterval(count, 250);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [at]);
  return left;
}

/** /sign-in: how, out of what is available; for email the address, then the code sent to it. */
export function SignInForm({ next, github, failed }: { next: string; github: boolean; /** why the link or the trip to GitHub that led back here didn't work */ failed: keyof typeof failure | null }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<Way | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [told, setTold] = useState(false); // `failed` has been answered by doing something
  const [sentAt, setSentAt] = useState<number | null>(null); // the code is out, and being asked for
  const [code, setCode] = useState("");
  const [picked, setPicked] = useState<Way | null>(null);
  const [askedAt, setAskedAt] = useState<number | null>(null); // email was taken, and the address is being asked for
  const [again, setAgain] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);
  const arrival = useArrival(next);
  const router = useRouter();
  const field = useRef<HTMLInputElement>(null);
  const saved = useRemembered();
  const passkeys = usePasskeys();
  const offers: Way[] = ["email", ...(passkeys ? ["passkey" as const] : []), ...(github ? ["github" as const] : [])];
  const known = saved && offers.includes(saved.way) ? saved : null;
  const pick = picked ?? known?.way ?? "email";
  const hydrating = useHydrating();

  const waiting = sentAt !== null;
  const left = useSecondsTo(waitUntil);

  // the script wrote on the page what was remembered then; from here on it says what is picked now, also when that was forgotten in between
  useLayoutEffect(() => {
    const { dataset } = document.getElementById("si-room") ?? {};
    if (!dataset) return;
    dataset.way = pick;
    if (known) dataset.known = "";
    else delete dataset.known;
  }, [pick, known]);

  /** What is under way. The ref stops a second press that comes before React has drawn the first. */
  const held = useRef(false);
  const hold = (way: Way | null) => {
    held.current = way !== null;
    setBusy(way);
  };
  // it stays held: until the card is here, nothing may be pressed again
  const land = async (how: Remembered) => {
    held.current = true;
    setTrouble(null);
    await arrival.arrive();
    remember(how);
  };
  const begin = (way: Way) => {
    if (held.current) return false;
    setTold(true);
    setTrouble(null);
    if (!navigator.onLine) {
      setTrouble("offline");
      return false;
    }
    hold(way);
    return true;
  };

  /* ---- by email ---- */

  const send = async () => {
    const to = email.trim();
    if (!EMAIL.test(to)) {
      setTold(true);
      setTrouble(to ? "unfinished" : "empty");
      return field.current?.focus();
    }
    if (!begin("email")) return;
    const result = await sendEmailCode(to);
    hold(null);
    if (result !== "sent") {
      // the count is what the limit asks for: a minute without another try
      if (result === "limited") setWaitUntil(now() + 60_000);
      return setTrouble(result);
    }
    setAgain(waiting);
    setSentAt(now());
    setCode("");
    warmBadge();
    setWaitUntil(now() + SEND_AGAIN * 1000);
  };
  const change = () => {
    setSentAt(null);
    setCode("");
    setTrouble(null);
  };
  const { field: codeField, shake } = useShake();
  const check = async (given = code) => {
    if (given.length < DIGITS || !begin("email")) return;
    const to = email.trim();
    const answer = await signInWithCode(to, given);
    if (answer === "in") return land({ way: "email", email: to });
    if (answer === "app") {
      remember({ way: "email", email: to });
      return router.push(`/sign-in/code?next=${encodeURIComponent(next)}`);
    }
    hold(null);
    if (answer === "refused") return setTrouble("failed");
    setTrouble(answer);
    if (answer === "failed" || answer === "limited") return; // the code may be fine: it stays, to be tried again
    await shake();
    setCode((c) => (c === given ? "" : c));
  };
  const typed = (v: string) => {
    if (held.current) return;
    setTrouble(null);
    const digits = digitsOf(v);
    setCode(digits);
    if (digits.length === DIGITS) void check(digits);
  };
  /** back to the question before */
  const back = () => {
    if (held.current) return;
    if (waiting) return change();
    setTrouble(null);
    setAskedAt(null);
  };
  const take = (way: Way) => {
    if (held.current) return;
    setPicked(way);
    if (way === "passkey") return void viaPasskey();
    if (way === "github") return void viaGithub();
    setTold(true);
    setTrouble(null);
    if (!email && known?.email) setEmail(known.email);
    setAskedAt(now());
  };

  /* ---- a passkey ---- */

  // passkeys are offered in the email field's own suggestions too; if that fails, the button is still there
  const offeredAt = useRef(0);
  const offered = useEffectEvent(() => {
    offeredAt.current = performance.now();
    void signInWithPasskey(true).then((how) => {
      if (how === "in") void land({ way: "passkey" });
      else if (how === "unknown") setTrouble(how);
      else if (how === "unsupported") offeredAt.current = 0; // none was asked for
    });
  });
  const asking = askedAt !== null && !waiting && !arrival.arriving && busy === null;
  useEffect(() => {
    if (!asking) return;
    offered();
    // an offer is good for five minutes; a new one takes the old one's place, and so does coming back from another way in
    const renew = setInterval(offered, 4 * 60_000);
    return () => clearInterval(renew);
  }, [asking]);

  const viaPasskey = async () => {
    if (!begin("passkey")) return;
    if (offeredAt.current) await offerOpen(offeredAt.current);
    const how = await signInWithPasskey();
    if (how === "in") return land({ way: "passkey" });
    hold(null);
    setTrouble(how);
  };

  /* ---- GitHub ---- */

  const viaGithub = async () => {
    if (!begin("github")) return;
    const went = await signInWithGithub(next);
    if (went === "going") return remember({ way: "github" }); // it leads back here if it fails, and is forgotten
    hold(null);
    setTrouble(went);
  };
  useEffect(() => {
    if (failed === "github" || failed === "github-cancelled") forget();
  }, [failed]);

  useEffect(() => {
    // back from GitHub with the browser's own button: the page is as it was left, mid-press
    const shown = (e: PageTransitionEvent) => e.persisted && hold(null);
    const online = () => setTrouble((t) => (t === "offline" ? null : t));
    addEventListener("pageshow", shown);
    addEventListener("online", online);
    return () => {
      removeEventListener("pageshow", shown);
      removeEventListener("online", online);
    };
  }, []);

  const mailbox = waiting ? mailboxOf(email) : null;
  const note = trouble
    ? problem[trouble]
    : busy === "passkey"
      ? "Your device is asking for it."
      : busy === "github"
        ? "Taking you to GitHub."
        : failed && !told
          ? failure[failed]
          : null;

  const ask = useWritten("What's your email?", askedAt);
  const sent = useWritten(again ? "Another one is on its way. What does it say?" : "Check your email. If we know you, there's a code in it.", sentAt);
  // a long address gets smaller instead of running out of the page
  const size = vars({ "--n": Math.max(PLACEHOLDER.length, email.length) });
  const at = arrival.here ? 3 : waiting ? 2 : askedAt !== null ? 1 : 0;

  return (
    <Room
      at={at}
      before={at === 1 || at === 2 ? at - 1 : null}
      onBefore={at === 1 || at === 2 ? back : undefined}
      note={arrival.here ? arrival.note : note}
      going={arrival.going}
      aside={arrival.aside}
      // which is picked, and whether it is because it was used here before, is known before the page is first painted, but
      // not by the server (`beforePaint`)
      data-way={pick}
      data-known={known ? "" : undefined}
      data-github={github ? "" : undefined}
      lines={[
        {
          key: "ways",
          line: (
            <span id="si-ways">
              <span className="group-data-[known]/si:hidden">
                <Words text="How do you want to sign in?" />
              </span>
              <span className="hidden group-data-[known]/si:inline">
                <Words text="Welcome back. How this time?" />
              </span>
            </span>
          ),
          answer: (
            <>
              <Ways offered={offers} picked={pick} busy={at === 0 ? busy : null} passed={at > 0} onPick={setPicked} onTake={take} />
              {hydrating && <script dangerouslySetInnerHTML={{ __html: beforePaint }} />}
            </>
          ),
        },
        {
          key: "email",
          written: ask.written,
          line: (
            <label htmlFor="si-email" className="block">
              {ask.line}
            </label>
          ),
          answer: (
            <form
              id="si-form"
              noValidate
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                void send();
              }}
              className={cn("mt-5 flex h-[1.05em] items-center [container-type:inline-size]", answerType)}
              style={size}
            >
              <input
                ref={field}
                id="si-email"
                type="email"
                name="email"
                aria-describedby="si-note"
                aria-invalid={trouble === "empty" || trouble === "unfinished" || undefined}
                inputMode="email"
                autoComplete="username webauthn"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                placeholder={PLACEHOLDER}
                value={email}
                onFocus={(e) => {
                  // the caret after what is there; an email field can't be told where it goes, a text field can
                  const el = e.currentTarget;
                  el.type = "text";
                  el.setSelectionRange(el.value.length, el.value.length);
                  el.type = "email";
                }}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (trouble) setTrouble(null);
                }}
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key !== "Backspace" || email) return;
                  e.preventDefault();
                  back();
                }}
                className="block h-full w-full bg-transparent p-0 text-[length:min(1em,max(18px,100cqw/(var(--n)*0.56)))] outline-none! placeholder:text-ink-4 autofill:shadow-[inset_0_0_0_1000px_var(--color-noir)]! autofill:[-webkit-text-fill-color:#fff]"
              />
            </form>
          ),
          row: (
            <>
              <WayOn type="submit" form="si-form" ready={EMAIL.test(email.trim())} busy={!waiting && busy === "email" && "Sending"} aria-disabled={busy !== null}>
                Send the code
              </WayOn>
              <span className="flex items-center gap-2.5 max-[760px]:hidden">
                or press <Key icon={CornerDownLeft} label="Return" />
              </span>
              <button type="button" onClick={back} className={textButton}>
                Back
              </button>
            </>
          ),
        },
        {
          key: "sent",
          written: sent.written,
          line: (
            <label htmlFor="si-email-code" className="block">
              {sent.line}
            </label>
          ),
          answer: <CodeField form="si-code" id="si-email-code" ref={codeField} value={code} readOnly={busy !== null} wrong={trouble === "wrong"} onType={typed} onSend={() => void check()} />,
          row: (
            <>
              <WayOn type="submit" form="si-code" ready={code.length === DIGITS} busy={waiting && busy === "email" && "One moment"} aria-disabled={busy !== null}>
                Sign in
              </WayOn>
              {mailbox && <Button href={mailbox.href} target="_blank" rel="noopener noreferrer" className={siteButton} label={<span className={cn("tube", sent.written && "tube-on")}>Open {mailbox.name}</span>} />}
              <WayOn ready={left === 0} aria-disabled={left > 0 || busy !== null} onClick={() => left === 0 && void send()} className="min-w-[132px] justify-center tabular-nums">
                {left > 0 ? `Send again in ${left}` : "Send again"}
              </WayOn>
              <button type="button" onClick={back} className={textButton}>
                Back
              </button>
            </>
          ),
        },
        arrival.line,
      ]}
    />
  );
}
