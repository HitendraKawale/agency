"use client";

import { motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type ComponentProps, type FormEvent, type ReactNode, type Ref } from "react";
import { claim } from "@/app/(platform)/join/[token]/actions";
import { sendSignInLink } from "@/lib/auth/client";
import { JOIN_PATH, LINK_MINUTES } from "@/lib/auth/link";
import { passStyles, styleLabel, type PassStyle } from "@/lib/crew/pass";
import { startBadge, type Badge, type BadgeFace } from "./badge";
import { PassFace } from "./pass";

type Invite = { title: string | null; invitedBy: string; expiresIso: string };
type Problem = "name" | "email" | "crew" | "closed" | "limited" | "failed";
type Step = "details" | "look" | "sent";

const problems: Record<Problem, ReactNode> = {
  name: "Your name goes on the pass, so it needs one.",
  email: "That email doesn't look right.",
  crew: (
    <>
      That email is in the crew already.{" "}
      <Link href="/sign-in" className="font-semibold underline underline-offset-4">
        Sign in
      </Link>{" "}
      with it instead.
    </>
  ),
  closed: "This invite stopped working. Ask for a new one.",
  limited: "Too many tries. Wait a minute, then send it again.",
  failed: "It didn't send. Try again in a minute.",
};

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).format(new Date(iso));
const firstWord = (name: string) => name.trim().split(/\s+/)[0] ?? "";

const statement = "text-[clamp(2.5rem,5vw,4.25rem)] leading-[0.94] font-semibold tracking-[-0.045em] text-balance text-ink-2";
const primary =
  "inline-flex h-12 items-center justify-center rounded-lg bg-white px-6 text-[15px] font-semibold text-black transition-[transform,background-color] duration-150 hover:bg-ink-1 active:scale-[0.97] aria-disabled:bg-white/20 aria-disabled:text-white";
const quiet = "inline-flex h-12 items-center rounded-lg px-4 text-[15px] font-semibold text-ink-2 hover:text-ink";

function Room({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <main className="fixed inset-0 z-10 overflow-x-hidden overflow-y-auto bg-black font-sans text-ink">{children}</main>
    </MotionConfig>
  );
}

const calm = "(prefers-reduced-motion: reduce)";
/** Whether motion is turned down. False on the server and while hydrating, so both draw the same page (Motion's own hook doesn't). */
const useStill = () =>
  useSyncExternalStore(
    (changed) => {
      const q = matchMedia(calm);
      q.addEventListener("change", changed);
      return () => q.removeEventListener("change", changed);
    },
    () => matchMedia(calm).matches,
    () => false,
  );

/** Runs the 3D badge (badge.ts) on `canvas`, hanging in `slot`. `flat` when it can't: no WebGL, or motion turned down. */
function useBadge(face: BadgeFace) {
  const still = useStill();
  const canvas = useRef<HTMLCanvasElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const badge = useRef<Badge | null>(null);
  const latest = useRef(face);
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    latest.current = face;
    badge.current?.show(face);
  }, [face]);
  useEffect(() => {
    if (still || !canvas.current || !slot.current) return;
    let gone = false;
    void startBadge(canvas.current, slot.current, latest.current.style)
      .catch(() => null)
      .then((b) => {
        if (gone) return b?.destroy();
        badge.current = b;
        if (b) b.show(latest.current);
        else setFlat(true);
      });
    return () => {
      gone = true;
      badge.current?.destroy();
      badge.current = null;
    };
  }, [still]);
  return { canvas, slot, badge, flat: flat || still };
}

/** The badge hangs on the left, over the whole height of the window so it can be swung; the words are on the right. */
function Bench({ canvas, slot, flat, face, children }: { canvas: Ref<HTMLCanvasElement>; slot: Ref<HTMLDivElement>; flat: boolean; face: BadgeFace; children: ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-hidden">
      {!flat && (
        <canvas ref={canvas} role="img" aria-label={face.name.trim() ? `Your crew badge: ${face.name.trim()}` : "A blank crew badge"} className="absolute inset-x-0 top-0 h-[600px] w-full touch-pan-y md:h-dvh" />
      )}
      <div className="pointer-events-none relative mx-auto grid min-h-dvh max-w-[1240px] content-start items-center gap-x-20 px-6 pb-12 md:grid-cols-[minmax(0,400px)_1fr] md:content-center md:px-10 md:py-10">
        <div className="grid h-[400px] place-items-center md:h-[min(78dvh,620px)]">
          <div ref={slot} className="mt-[84px] aspect-[300/424] h-[290px] md:mt-[11dvh] md:h-[min(60dvh,500px)]">
            {flat && <PassFace {...face} />}
          </div>
        </div>
        <div className="pointer-events-auto min-w-0">{children}</div>
      </div>
    </div>
  );
}

/** A gap in the sentence. */
function Gap({ label, ...input }: { label: string } & ComponentProps<"input">) {
  return (
    <input
      aria-label={label}
      placeholder={label}
      {...input}
      className="h-14 min-w-0 flex-1 basis-[200px] rounded-lg bg-white/[0.08] px-4 text-[clamp(1.125rem,2vw,1.5rem)] font-medium tracking-[-0.02em] text-ink outline-none transition-colors duration-150 placeholder:text-ink-3 focus:bg-white/[0.14] focus-visible:ring-2 focus-visible:ring-white"
    />
  );
}

function Line({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">{children}</div>;
}
const Words = ({ children }: { children: ReactNode }) => <span className="text-[clamp(1.375rem,2.4vw,1.875rem)] font-semibold tracking-[-0.035em] whitespace-nowrap text-ink-2">{children}</span>;

/** /join/<token>: your name on the badge, your card, then an email makes it real. */
export function Join({ token, invite }: { token: string; invite: Invite | null }) {
  const [step, setStep] = useState<Step>("details");
  const [name, setName] = useState("");
  const [title, setTitle] = useState(invite?.title ?? "");
  const [city, setCity] = useState("");
  const [email, setEmail] = useState("");
  const [style, setStyle] = useState<PassStyle>("black");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const face = useMemo<BadgeFace>(
    () => ({ name, title, city, style, email, whole: step !== "details", unnamed: invite ? undefined : "", back: invite ? [`${invite.invitedBy} invited you.`, `Works once, until ${day(invite.expiresIso)}.`] : ["This invite is used up."] }),
    [name, title, city, style, email, step, invite],
  );
  const { canvas, slot, badge, flat } = useBadge(face);

  // each step says what it is to a screen reader, and starts at its top
  const go = (to: Step) => {
    setProblem(null);
    setStep(to);
    badge.current?.turn(false);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.closest("main")?.scrollTo({ top: 0 });
    });
  };
  const typed = (set: (v: string) => void) => (e: ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    badge.current?.react("key");
  };
  const enter = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { type: "spring" as const, visualDuration: 0.45, bounce: 0 } };
  const focusless = { ref: heading, tabIndex: -1, style: { outline: "none" } } as const;

  if (!invite)
    return (
      <Room>
        <Bench canvas={canvas} slot={slot} flat={flat} face={face}>
          <h1 className={statement}>This invite doesn&apos;t work any more.</h1>
          <p className="mt-6 max-w-[34ch] text-[19px] leading-normal text-ink-2">Each one works once, and only for a week. Ask whoever sent it for a new one.</p>
        </Bench>
      </Room>
    );

  const send = async () => {
    if (sending) return;
    setProblem(null);
    setSending(true);
    const claimed = await claim(token, { name, title, city, email, pass: style }).catch(() => "failed" as const);
    const result = claimed !== "claimed" ? claimed : token === "preview" ? "sent" : await sendSignInLink(email.trim(), JOIN_PATH);
    setSending(false);
    if (result === "sent") {
      go("sent");
      return badge.current?.react("done");
    }
    setProblem(result);
    badge.current?.react("no");
    // what needs fixing is on the page before
    if (result === "name" || result === "email" || result === "crew") setStep("details");
  };
  const alert = problem && (
    <p role="alert" className="mt-5 text-[16px] text-ink">
      {problems[problem]}
    </p>
  );

  return (
    <Room>
      <Bench canvas={canvas} slot={slot} flat={flat} face={face}>
        {step === "details" && (
          <motion.form
            key="details"
            {...enter}
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              go("look");
            }}
          >
            <h1 {...focusless} className={statement}>
              {invite.invitedBy} wants you on the crew.
            </h1>
            <div className="mt-9 grid gap-3.5">
              <Line>
                <Words>Hi, my name is</Words>
                <Gap label="your name" name="name" autoComplete="name" required maxLength={40} value={name} onChange={typed(setName)} />
              </Line>
              <Line>
                <Words>and I do</Words>
                <Gap label="what you do" name="title" autoComplete="organization-title" maxLength={32} value={title} onChange={typed(setTitle)} />
              </Line>
              <Line>
                <Words>at BLANK, from</Words>
                <Gap label="your city" name="city" autoComplete="address-level2" maxLength={24} value={city} onChange={typed(setCity)} />
              </Line>
              <Line>
                <Words>I&apos;ll sign in with</Words>
                {/* the email is on the back of the badge, so it turns over while this is being written */}
                <Gap label="your email" name="email" type="email" inputMode="email" autoComplete="email" required maxLength={254} value={email} onChange={typed(setEmail)} onFocus={() => badge.current?.turn(true)} onBlur={() => badge.current?.turn(false)} />
              </Line>
            </div>
            {alert}
            <button type="submit" className={`${primary} mt-8`}>
              Pick a card
            </button>
          </motion.form>
        )}
        {step === "look" && (
          <motion.div key="look" {...enter}>
            <h1 {...focusless} className={statement}>
              Now pick your card.
            </h1>
            <fieldset className="mt-8">
              <legend className="sr-only">Card</legend>
              <div className="grid max-w-[560px] grid-cols-3 gap-4">
                {passStyles.map((s) => (
                  <label key={s} title={styleLabel[s]} className="relative cursor-pointer rounded-[6%/4.25%] transition-transform duration-150 active:scale-[0.97] has-checked:ring-2 has-checked:ring-white has-checked:ring-offset-3 has-checked:ring-offset-black has-focus-visible:outline-2 has-focus-visible:outline-offset-6 has-focus-visible:outline-white">
                    <input
                      type="radio"
                      name="style"
                      className="absolute inset-0 z-10 cursor-pointer opacity-0"
                      checked={style === s}
                      onChange={() => {
                        setStyle(s);
                        badge.current?.react("key");
                      }}
                      aria-label={styleLabel[s]}
                    />
                    <PassFace name={name} title={title} city={city} style={s} />
                  </label>
                ))}
              </div>
            </fieldset>
            {alert}
            <div className="mt-8 flex gap-2">
              <button type="button" className={primary} aria-disabled={sending} onClick={() => void send()}>
                {sending ? "Sending" : "Join the crew"}
              </button>
              <button type="button" className={quiet} onClick={() => go("details")}>
                Back
              </button>
            </div>
          </motion.div>
        )}
        {step === "sent" && (
          <motion.div key="sent" {...enter}>
            <h1 {...focusless} className={statement}>
              Check your email, {firstWord(name)}.
            </h1>
            <p className="mt-6 max-w-[38ch] text-[19px] leading-normal text-ink-2">
              Open the link we sent to <span className="[overflow-wrap:anywhere] text-ink">{email.trim()}</span> within {LINK_MINUTES} minutes and the badge is yours.
            </p>
            <button type="button" className={`${quiet} mt-6 -ml-4`} onClick={() => go("details")}>
              Wrong email? Change it
            </button>
          </motion.div>
        )}
      </Bench>
    </Room>
  );
}

/** /join/welcome: the badge, finished. */
export function Welcome({ name, title, city, style, email, invitedBy, joinedIso }: { name: string; title: string | null; city: string | null; style: PassStyle; email: string; invitedBy: string | null; joinedIso: string }) {
  const face = useMemo<BadgeFace>(() => ({ name, title, city, style, email, back: [...(invitedBy ? [`${invitedBy} invited you.`] : []), `On the crew since ${day(joinedIso)}.`] }), [name, title, city, style, email, invitedBy, joinedIso]);
  const { canvas, slot, flat } = useBadge(face);
  return (
    <Room>
      <Bench canvas={canvas} slot={slot} flat={flat} face={face}>
        <h1 className={statement}>You&apos;re in, {firstWord(name)}.</h1>
        <p className="mt-6 max-w-[30ch] text-[19px] leading-normal text-ink-2">That&apos;s your badge. Give it a swing, then come and see the work.</p>
        <Link href="/admin" className={`${primary} mt-9`}>
          Open the dashboard
        </Link>
      </Bench>
    </Room>
  );
}
