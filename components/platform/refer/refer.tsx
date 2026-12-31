"use client";

// /refer/<token> (Doop frames "X3" and "X6"): a referrer joins from the link the crew sent. It is the sign-in page's room with
// other lines: who asked, their email, the code. A code and not an emailed link, because a chat app opens links in a browser
// of its own and the email would open in another. What was typed is kept in this tab, since a phone reloads one that was left
// to look at the email. After it comes their first visit (/sign-in/first), or /c when they have been here before.
import { CornerDownLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { claimJoiningAction, joinAsAction } from "@/app/(platform)/refer/[token]/actions";
import { Button } from "@/components/ui/button";
import { answerType, Key } from "@/components/ui/lines";
import { CodeField, DIGITS, digitsOf, useShake } from "@/components/platform/sign-in/code-field";
import { Room, siteButton, textButton, useWritten, Way } from "@/components/platform/sign-in/room";
import { sendEmailCode, signInWithCode } from "@/lib/auth/client";
import { cn, vars } from "@/lib/utils";

const HOME = "/c";
const problems = {
  email: "That doesn't look like an email.",
  taken: "We can't use that address here. Reply to whoever sent you this.",
  dead: "This link stopped working. Ask whoever sent it for a new one.",
  often: "That's a lot of codes for one address. Try again in an hour.",
  limited: "Too many tries. Wait a minute, then try again.",
  wrong: "That one didn't work. Use the code in the newest email.",
  over: "That code has run out. Send another.",
  failed: "That didn't go through. Try again.",
  offline: "You're offline. Try again once you're connected.",
  already: "You're a referrer here already, so there's nothing to join. Go to your page instead.",
} as const;
type Trouble = keyof typeof problems;

type Open = { state: "open"; name: string; by: string; signedIn: { crew: true } | { crew: false; email: string; refers: boolean } | null };
type Props = { token: string } & (Open | { state: "used" | "dead"; signedIn: null });

export function Refer(props: Props) {
  if (props.state === "open") return <Join {...props} />;
  const used = props.state === "used";
  return (
    <Room
      at={0}
      note={null}
      going={false}
      title="Refer people"
      lines={[
        {
          key: "closed",
          says: true,
          line: used ? "You've already joined." : "This link doesn't work any more.",
          answer: <p className={small}>{used ? "This link did its job. Sign in to see your link and what you've earned." : "If you were sent a newer one, open that. If not, ask whoever sent it. Joined already? Just sign in."}</p>,
          row: <Button href={`/sign-in?next=${encodeURIComponent(HOME)}`} label="Sign in" className={siteButton} />,
        },
      ]}
    />
  );
}

const small = "mt-6 max-w-[44ch] text-[20px] leading-[1.35] tracking-[-0.01em] text-ink-2 max-[760px]:text-[17px]";
const kept = (token: string) => `refer:${token.split("-")[0]}`;

function Join({ token, name, by, signedIn }: Open & { token: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [other, setOther] = useState(false); // signed in, and joining with another address
  const held = useRef(false);
  const { field, shake } = useShake();
  const [opened] = useState(() => Date.now());
  const hello = useWritten(`${name}, ${by} wants you to send people to Blank.`, opened);
  const viewer = signedIn && !signedIn.crew ? signedIn : null;
  const as = viewer && !other ? viewer : null;

  // back from the email in a tab the phone had let go of
  useEffect(() => {
    try {
      const was = JSON.parse(sessionStorage.getItem(kept(token)) ?? "null") as { email?: string; sent?: boolean } | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the server can't know what this tab holds
      if (was?.email) setEmail(was.email);
      if (was?.email && was.sent) setSentTo(was.email);
    } catch {}
  }, [token]);
  const keep = (value: { email: string; sent: boolean } | null) => {
    try {
      if (value) sessionStorage.setItem(kept(token), JSON.stringify(value));
      else sessionStorage.removeItem(kept(token));
    } catch {}
  };

  const doing = async (work: () => Promise<Trouble | null>) => {
    if (held.current) return;
    if (!navigator.onLine) return setTrouble("offline");
    held.current = true;
    setBusy(true);
    setTrouble(null);
    const wrong = await work().catch(() => "failed" as const);
    if (wrong) {
      held.current = false;
      setBusy(false);
      setTrouble(wrong);
      // it may have worked after all, on a bad line or in another tab: the page then says so
      if (wrong === "dead") router.refresh();
    }
  };
  const enter = () => {
    keep(null);
    router.replace(`/sign-in/first?next=${encodeURIComponent(HOME)}`);
  };
  const free = () => {
    held.current = false;
    setBusy(false);
  };

  const send = () =>
    doing(async () => {
      const to = email.trim();
      const said = await claimJoiningAction(token, to);
      if (said !== "claimed") return said;
      const sent = await sendEmailCode(to);
      if (sent !== "sent") return sent;
      keep({ email: to, sent: true });
      setSentTo(to);
      setCode("");
      free();
      return null;
    });
  const check = (given: string) =>
    doing(async () => {
      if (given.length < DIGITS || !sentTo) return "wrong";
      const answer = await signInWithCode(sentTo, given);
      if (answer === "in") return enter(), null;
      if (answer === "refused" || answer === "app") return "dead";
      if (answer === "wrong" || answer === "over") {
        await shake();
        setCode("");
      }
      return answer;
    });
  const join = () =>
    doing(async () => {
      const said = await joinAsAction(token);
      if (said !== "joined") return said;
      enter();
      return null;
    });

  const at = sentTo ? 1 : 0;
  const size = vars({ "--n": Math.max(16, email.length) });
  return (
    <Room
      at={at}
      before={at === 1 ? 0 : null}
      onBefore={at === 1 ? () => setSentTo(null) : undefined}
      note={signedIn?.crew ? "You're in the crew. This is what they'll see." : trouble && problems[trouble]}
      going={false}
      title="Refer people"
      lines={[
        {
          key: "email",
          says: true,
          written: hello.written,
          line: hello.line,
          answer: (
            <>
              <p className={small}>You get a cut of what they pay us, for as long as they stay.</p>
              {!as && (
                <form
                  id="rf-form"
                  noValidate
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    if (!signedIn?.crew) void send();
                  }}
                  className={cn("mt-9 flex h-[1.05em] items-center [container-type:inline-size]", answerType)}
                  style={size}
                >
                  <input
                    type="email"
                    name="email"
                    aria-label="Your email"
                    aria-describedby="si-note"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="send"
                    placeholder="Your email"
                    disabled={signedIn?.crew}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setTrouble(null);
                    }}
                    className="block h-full w-full bg-transparent p-0 text-[length:min(1em,max(18px,100cqw/(var(--n)*0.56)))] outline-none! placeholder:text-ink-4 autofill:shadow-[inset_0_0_0_1000px_var(--color-noir)]! autofill:[-webkit-text-fill-color:#fff]"
                  />
                </form>
              )}
            </>
          ),
          row: signedIn?.crew ? undefined : as ? (
            <>
              {as.refers ? <Button href={HOME} label="Go to your page" className={siteButton} /> : (
                <Way onClick={() => void join()} busy={busy && "One moment"}>
                  {`Join as ${as.email}`}
                </Way>
              )}
              <button type="button" onClick={() => setOther(true)} className={textButton}>
                Use another email
              </button>
            </>
          ) : (
            <>
              <Way type="submit" form="rf-form" ready={/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())} busy={busy && "Sending"}>
                Send the code
              </Way>
              <span className="flex items-center gap-2.5 max-[760px]:hidden">
                or press <Key icon={CornerDownLeft} label="Return" />
              </span>
            </>
          ),
        },
        {
          key: "code",
          line: (
            <label htmlFor="rf-code-field" className="block">
              {sentTo ? `We sent a code to ${sentTo}.` : ""}
            </label>
          ),
          answer: (
            <CodeField
              form="rf-code"
              id="rf-code-field"
              ref={field}
              value={code}
              readOnly={busy}
              wrong={trouble === "wrong"}
              onSend={() => void check(code)}
              onType={(v) => {
                if (held.current) return;
                setTrouble(null);
                const digits = digitsOf(v);
                setCode(digits);
                if (digits.length === DIGITS) void check(digits);
              }}
            />
          ),
          row: (
            <>
              <Way type="submit" form="rf-code" ready={code.length === DIGITS} busy={busy && "One moment"}>
                Join
              </Way>
              <Way onClick={() => void send()} aria-disabled={busy}>
                Send again
              </Way>
              <button type="button" onClick={() => (setSentTo(null), setTrouble(null), keep(null))} className={textButton}>
                Wrong email? Change it
              </button>
            </>
          ),
        },
      ]}
    />
  );
}
