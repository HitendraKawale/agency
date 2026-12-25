"use client";

// The /apply form: /contact's (components/contact/request-form.tsx) with other questions, made of the same parts
// (components/ui/lines.tsx). One line at a time at big-type size, then what happens with it, Send, and the thank-you. Every
// line is fixed: the Concierge only knows about projects. Return moves on, Shift Return adds a line in a long answer,
// Backspace in an empty field goes back, and pressing the faded line returns to it.
//
// Send posts to /api/apply, which runs Vercel BotID and stores it (app/api/apply/route.ts).
import { ArrowBigUp, CornerDownLeft } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { answerType, FADE, Key, place, reveal, WORD, Words } from "@/components/ui/lines";
import { useStill } from "@/components/ui/use-still";
import { apply, type ApplyAnswers, type ApplyStep } from "@/content/apply";
import { cn } from "@/lib/utils";

/** as lib/requests/body.ts checks it; that file would bring Effect into the page */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STEPS: readonly ApplyStep[] = apply.steps;
/** the screen after the questions, with Send */
const CLOSE = STEPS.length;
type Failure = keyof typeof apply.errors;

/** What stops this answer being accepted, or null. */
function problem(step: ApplyStep | undefined, a: ApplyAnswers): string | null {
  if (!step) return null;
  const value = a[step.field].trim();
  if (step.field === "email" && value && !EMAIL.test(value)) return apply.errors.email;
  return value || !step.need ? null : step.need;
}

/** Resolves null once it is stored, else why it wasn't. */
async function sendApplication(visit: string, answers: ApplyAnswers, website: string): Promise<Failure | null> {
  try {
    const res = await fetch("/api/apply", { method: "POST", body: JSON.stringify({ visit, website, ...answers }) });
    if (res.status === 429) return "limit";
    if (res.status === 403) return "check";
    return res.ok ? null : "down";
  } catch {
    return "down";
  }
}

/** One screen of the stack, `d` screens from the current one. Pressing the faded one before goes back to it. */
function Screen({ ref, d, own, h, reduced, onBack, children }: { ref: Ref<HTMLDivElement>; d: number; own: number; h: number; reduced: boolean; onBack: () => void; children: ReactNode }) {
  return (
    <div
      ref={ref}
      inert={d !== 0 && d !== -1}
      aria-hidden={d !== 0}
      onPointerDown={d === -1 ? (e) => (e.preventDefault(), onBack()) : undefined}
      className={cn("absolute inset-x-0 top-0", d === -1 && "cursor-pointer")}
      style={place(d, own, h, reduced)}
    >
      {children}
    </div>
  );
}

export function ApplyForm() {
  const [answers, setAnswers] = useState<ApplyAnswers>({ name: "", email: "", role: "", links: "", body: "" });
  const [active, setActive] = useState(0);
  /** each line as written so far, and whether all of it is, so its field can show */
  const [shown, setShown] = useState<Record<number, string>>({ 0: STEPS[0]?.line ?? "" });
  const [written, setWritten] = useState<Record<number, boolean>>({ 0: true });
  const [msg, setMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<"form" | "sending" | "sent">("form");
  const [sentLine, setSentLine] = useState("");
  const [heights, setHeights] = useState<number[]>([]);
  const reduced = useStill();

  const screens = useRef<(HTMLDivElement | null)[]>([]);
  const hint = useRef<HTMLDivElement>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const visit = useRef("");
  const timers = useRef(new Map<string, ReturnType<typeof setInterval>>());
  const moved = useRef(false);

  useEffect(() => {
    // one id for this visit, so a second tap or a retry is the same application
    visit.current = crypto.randomUUID();
    const running = timers.current;
    return () => running.forEach((t) => clearInterval(t));
  }, []);

  useLayoutEffect(() => {
    const measure = () => setHeights(screens.current.map((el) => el?.offsetHeight ?? 0));
    measure();
    const observer = new ResizeObserver(measure);
    screens.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [status]);

  const ready = !!written[active];
  const h = heights[active] ?? 0;
  /** heights are known only after the first layout; until then nothing below a line may show */
  const measured = h > 0;

  // the buttons show a frame after the line they belong to is written and measured, so they fade in at their new place
  const [hintFor, setHintFor] = useState(-1);
  useEffect(() => {
    if (!ready || !measured) return;
    const frame = requestAnimationFrame(() => setHintFor(active));
    return () => cancelAnimationFrame(frame);
  }, [ready, measured, active]);
  const showHint = ready && measured && hintFor === active;

  useEffect(() => {
    if (!moved.current || !ready) return;
    const timer = setTimeout(() => {
      const el = active === CLOSE ? hint.current?.querySelector("button") : screens.current[active]?.querySelector<HTMLElement>("input, textarea");
      el?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [active, ready]);

  /** Write a line out word by word, then call `done`. */
  const writeOut = (id: string, line: string, set: (text: string) => void, done: () => void) => {
    clearInterval(timers.current.get(id));
    if (reduced) return (set(line), done());
    const words = line.split(" ");
    let n = 0;
    const timer = setInterval(() => {
      set(words.slice(0, ++n).join(" "));
      if (n < words.length) return;
      clearInterval(timer);
      done();
    }, WORD);
    timers.current.set(id, timer);
  };

  /** Show screen `i` with the reason it isn't accepted. */
  const refuse = (i: number, why: string) => {
    moved.current = true;
    setActive(i);
    setMsg(why);
    const el = screens.current[i];
    if (!el) return;
    el.classList.remove("animate-shake");
    void el.offsetWidth; // restart the animation
    el.classList.add("animate-shake");
  };

  const go = (i: number) => {
    if (i < 0 || i > CLOSE || i === active || status !== "form") return;
    const why = i > active ? problem(STEPS[active], answers) : null;
    if (why !== null) return refuse(active, why);
    // nothing can be typed into a line that is leaving
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    moved.current = true;
    setMsg(null);
    setActive(i);
    // the closing line names their email, which they may have gone back and changed
    if (written[i] && i !== CLOSE) return;
    setWritten((w) => ({ ...w, [i]: false }));
    setShown((s) => ({ ...s, [i]: "" }));
    writeOut(`${i}`, STEPS[i]?.line ?? apply.close(answers), (text) => setShown((s) => ({ ...s, [i]: text })), () => setWritten((w) => ({ ...w, [i]: true })));
  };

  const submit = async () => {
    if (status !== "form" || active !== CLOSE || !written[CLOSE]) return;
    const missing = STEPS.findIndex((s) => problem(s, answers) !== null);
    if (missing >= 0) return refuse(missing, problem(STEPS[missing], answers) ?? "");
    setStatus("sending");
    setMsg(null);
    const failure = await sendApplication(visit.current, answers, honeypot.current?.value ?? "");
    if (failure) {
      setStatus("form");
      return setMsg(apply.errors[failure]);
    }
    setStatus("sent");
    writeOut("sent", apply.sent(answers.name), setSentLine, () => {});
  };

  const onKey = (i: number, long = false) => (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !(e.shiftKey && long)) {
      e.preventDefault();
      go(i + 1);
    } else if (e.key === "Backspace" && e.currentTarget.value === "" && i > 0) {
      e.preventDefault();
      go(i - 1);
    }
  };

  const step = STEPS[active];
  const accepted = problem(step, answers) === null;

  return (
    <main className="grid-12 min-h-[calc(100svh-22px)] content-start max-[760px]:min-h-[calc(100svh-16px)]">
      <h1 className="s-title row-start-1">{apply.title}</h1>

      {status === "sent" ? (
        <p aria-live="polite" className="big-type col-[1/span_10] row-start-2 mt-[290px] text-ink max-[760px]:col-[1/-1] max-[760px]:mt-[150px]">
          <Words text={sentLine} />
        </p>
      ) : (
        <form
          noValidate
          onSubmit={(e) => (e.preventDefault(), void submit())}
          className="relative col-[1/span_10] row-start-2 mt-[290px] [clip-path:inset(-170px_-100vw_-100vw_-100vw)] max-[760px]:col-[1/-1] max-[760px]:mt-[150px] max-[760px]:[clip-path:inset(-110px_-100vw_-100vw_-100vw)]"
          style={{ height: h + 140 }}
        >
          {STEPS.map((s, i) => {
            const live = i === active && !!written[i];
            const field = {
              id: `a-${s.field}`,
              tabIndex: live ? 0 : -1,
              readOnly: !live,
              value: answers[s.field],
              placeholder: s.placeholder,
              maxLength: s.max,
              onChange: (e: { target: { value: string } }) => (setAnswers((a) => ({ ...a, [s.field]: e.target.value })), setMsg(null)),
              onKeyDown: onKey(i, s.long),
            };
            return (
              <Screen key={s.field} ref={(el) => { screens.current[i] = el; }} d={i - active} own={heights[i] ?? 0} h={h} reduced={reduced} onBack={() => go(i)}>
                {/* the line before shows only its answer: its question, cut off under the title, read as a smudge */}
                <label htmlFor={field.id} className={cn("big-type block text-ink-3 transition-opacity duration-[450ms]", i === active - 1 && "opacity-0")}>
                  <Words text={shown[i] ?? ""} />
                </label>
                <div style={reveal(!!written[i] && measured, reduced)}>
                  {s.long ? (
                    <textarea
                      {...field}
                      rows={1}
                      className="mt-5 block max-h-[40svh] w-full resize-none bg-transparent p-0 text-[clamp(28px,2.6vw,38px)] leading-[1.1] font-semibold tracking-[-0.03em] text-ink caret-ink outline-none [field-sizing:content] placeholder:text-ink-4"
                    />
                  ) : (
                    <input
                      {...field}
                      type={s.field === "email" ? "email" : "text"}
                      autoComplete={s.field === "role" ? "organization-title" : s.field}
                      className={cn("mt-5 block h-[1.05em] w-full bg-transparent p-0 outline-none placeholder:text-ink-4", answerType)}
                    />
                  )}
                </div>
              </Screen>
            );
          })}
          <Screen ref={(el) => { screens.current[CLOSE] = el; }} d={CLOSE - active} own={heights[CLOSE] ?? 0} h={h} reduced={reduced} onBack={() => go(CLOSE)}>
            <p id="close-line" className="max-w-[30em] text-[clamp(24px,2.3vw,34px)] leading-[1.18] font-semibold tracking-[-0.03em] [overflow-wrap:anywhere] text-ink">
              <Words text={shown[CLOSE] ?? ""} />
            </p>
          </Screen>

          <div
            ref={hint}
            inert={!showHint}
            className="absolute top-0 left-0 flex items-center gap-5 text-[16px] leading-[1.25] tracking-[-0.01em] text-ink-3"
            style={{
              // its place changes at once; only the fade animates, or it would slide down from the top
              transform: `translateY(${h + 40}px)`,
              translate: showHint ? "0 0" : "0 8px",
              filter: showHint ? "none" : "blur(10px)",
              opacity: showHint ? 1 : 0,
              transition: reduced || !showHint ? "none" : FADE,
            }}
          >
            {/* separate keys, or the press that reaches the last screen would also submit it */}
            {active === CLOSE ? (
              <Button
                key="send"
                type="submit"
                aria-describedby="close-line"
                label={<span className={cn("tube", ready && "tube-on")}>{status === "sending" ? apply.buttons.sending : apply.buttons.send}</span>}
              />
            ) : (
              <Button
                key="next"
                onClick={() => go(active + 1)}
                className={cn(!accepted && "text-ink-4")}
                label={<span key={`${active}-${accepted && ready}`} className={cn("tube", accepted && ready && "tube-on")}>{apply.buttons.next}</span>}
              />
            )}
            {msg ? (
              <span role="alert" className="text-ink-1">{msg}</span>
            ) : (
              <span className="flex items-center gap-2.5 max-[760px]:hidden">
                {step?.long ? (
                  <>
                    <Key icon={CornerDownLeft} label="Return" /> {apply.hints.next}
                    <span className="w-3.5" />
                    <span className="flex gap-1"><Key icon={ArrowBigUp} label="Shift" /><Key icon={CornerDownLeft} label="Return" /></span>
                    {apply.hints.newLine}
                  </>
                ) : (
                  <>
                    {apply.hints.press} <Key icon={CornerDownLeft} label="Return" />
                  </>
                )}
              </span>
            )}
            {active > 0 && (
              <button type="button" onClick={() => go(active - 1)} className="cursor-pointer text-ink-3 transition-colors hover:text-ink-1">
                {apply.buttons.back}
              </button>
            )}
          </div>

          {/* a field only bots fill in; people never see it */}
          <input ref={honeypot} name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] size-px opacity-0" />
        </form>
      )}
    </main>
  );
}
