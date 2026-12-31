"use client";

// A client's or referrer's first time in (/sign-in/first): what we should call them, a photo of them (their profile picture,
// shown beside their name in /c; never on the card), which card,
// then "You're in" with that card hanging beside the words as the crew's badge does, and last the handshake
// (handshake.tsx). Each answer is saved as it is given (app/(platform)/sign-in/me), so leaving half way keeps it. The
// handshake marks the visit done as soon as it starts, so nobody who leaves during it sees it again.
import { CornerDownLeft } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { answerType, Key } from "@/components/ui/lines";
import { passStyles, styleLabel, type PassStyle } from "@/lib/crew/pass";
import type { Me } from "@/lib/people/person";
import { cn } from "@/lib/utils";
import type { BadgeFace } from "../join/badge";
import { PassFace } from "../join/pass";
import { saveMe, shrink } from "../people/shrink";
import { warmBadge } from "./arrival";
import { Handshake, warmHandshake, type Signature } from "./handshake";
import { Room, textButton, useWritten, Way } from "./room";

const ArrivalBadge = dynamic(() => import("./arrival-badge"), { ssr: false });

type Step = "name" | "photo" | "card" | "in";
const order: Step[] = ["name", "photo", "card", "in"];

const firstWord = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export function FirstVisit({ first, next, signature, onProjects }: { first: Me; next: string; signature: Signature; /** they are on a project, so its people see their photo too */ onProjects: boolean }) {
  const router = useRouter();
  const [me, setMe] = useState(first);
  const [step, setStep] = useState<Step>("name");
  const [name, setName] = useState(first.fullName);
  const [picked, setPicked] = useState<{ file: Blob; url: string } | null>(null);
  const [style, setStyle] = useState<PassStyle>(first.style);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const at = order.indexOf(step);

  const [started] = useState(() => Date.now());
  const askName = useWritten("First time here. What should we call you?", started);
  const askPhoto = useWritten("Add a photo of yourself.", step === "photo" ? 1 : null);
  const askCard = useWritten("Pick your card.", step === "card" ? 1 : null);

  useEffect(() => {
    warmBadge();
  }, []);
  useEffect(() => {
    if (step === "card") warmHandshake();
  }, [step]);
  useEffect(
    () => () => {
      if (picked) URL.revokeObjectURL(picked.url);
    },
    [picked],
  );

  /** Save `form` and move on to `to`, or say what went wrong and stay. */
  const save = async (form: FormData | null, to: Step) => {
    if (busy) return;
    setNote(null);
    if (!form) return setStep(to);
    setBusy(true);
    const done = await saveMe<Me>(form);
    setBusy(false);
    if ("error" in done) return setNote(done.error);
    setMe(done.me);
    setStep(to);
  };
  const form = (fields: Record<string, string | Blob>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    return f;
  };

  const giveName = (e?: FormEvent) => {
    e?.preventDefault();
    if (!name.trim()) return setNote("Type your name first.");
    void save(name.trim() === me.fullName ? null : form({ name }), "photo");
  };
  const choose = async (f: File | undefined) => {
    if (!f) return;
    setNote(null);
    const small = await shrink(f);
    if (!small) return setNote("That isn't a photo we can read. Use a JPG, PNG or WebP.");
    setPicked({ file: small, url: URL.createObjectURL(small) });
  };
  const usePhoto = () => {
    if (picked) return void save(form({ photo: new File([picked.file], "photo.jpg", { type: "image/jpeg" }) }), "card");
    if (me.photo) return void save(null, "card");
    file.current?.click();
  };
  const pickCard = () => void save(style === me.style && me.picked ? null : form({ pass: style }), "in");

  // the card step takes the arrow keys and Enter; "You're in" takes Enter, as the crew's does
  useEffect(() => {
    if ((step !== "card" && step !== "in") || shaking) return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.target instanceof HTMLButtonElement) return;
      if (e.key === "Enter") {
        e.preventDefault();
        if (step === "card") pickCard();
        else setShaking(true);
      } else if (step === "card" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        e.preventDefault();
        const i = passStyles.indexOf(style) + (e.key === "ArrowRight" ? 1 : -1);
        setStyle(passStyles[(i + passStyles.length) % passStyles.length] ?? style);
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const photo = picked?.url ?? me.photo;
  const shortName = firstWord(name) || me.name;
  const card = { name: shortName, title: me.role, style };
  const face = useMemo<BadgeFace>(() => ({ name: me.name, title: me.role, style: me.style, email: me.email, back: [me.role], issued: new Date().toISOString() }), [me]);
  const back = () => {
    if (busy || at === 0) return;
    setNote(null);
    setStep(order[at - 1] ?? "name");
  };

  return (
    <>
      <Room
        at={at}
        before={at === 1 || at === 2 ? at - 1 : null}
        onBefore={at === 1 || at === 2 ? back : undefined}
        note={note}
        going={false}
        aside={
          step === "in" ? (
            <ArrivalBadge face={face} label={`Your card: ${me.name}, ${me.role}`} going={shaking} />
          ) : step === "photo" && photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt={`Your photo, ${shortName}`} className="pointer-events-none absolute top-[24dvh] right-[10vw] aspect-square w-[min(24vw,320px)] rounded-[18px] object-cover max-[760px]:hidden" />
          ) : null
        }
        lines={[
          {
            key: "name",
            written: askName.written,
            line: (
              <label htmlFor="fv-name" className="block">
                {askName.line}
              </label>
            ),
            answer: (
              <form id="fv-name-form" noValidate onSubmit={giveName} className={cn("mt-5 flex items-center", answerType)}>
                <input
                  id="fv-name"
                  name="name"
                  autoComplete="name"
                  enterKeyHint="next"
                  spellCheck={false}
                  maxLength={60}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNote(null);
                  }}
                  className="block w-full bg-transparent p-0 outline-none! placeholder:text-ink-4"
                  placeholder="Your name"
                />
              </form>
            ),
            row: (
              <>
                <Way type="submit" form="fv-name-form" ready={Boolean(name.trim())} busy={busy && "Saving"}>
                  Next
                </Way>
                <span className="flex items-center gap-2.5 max-[760px]:hidden">
                  or press <Key icon={CornerDownLeft} label="Return" />
                </span>
              </>
            ),
          },
          {
            key: "photo",
            written: askPhoto.written,
            line: askPhoto.line,
            answer: (
              <>
                <p className="mt-6 max-w-[52ch] text-[20px] leading-[1.35] tracking-[-0.01em] text-ink-2 max-[760px]:text-[17px]">It goes beside your name. {onProjects ? "Only you, the people on your projects and our crew see it." : "Only you and our crew see it."}</p>
                {photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt={`Your photo, ${shortName}`} className="mt-6 hidden aspect-square w-[120px] rounded-[14px] object-cover max-[760px]:block" />
                )}
                <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void choose(e.target.files?.[0])} />
              </>
            ),
            row: (
              <>
                <Way onClick={usePhoto} busy={busy && "Saving"}>
                  {picked ? "Use this" : me.photo ? "Keep this one" : "Choose a photo"}
                </Way>
                {(picked || me.photo) && (
                  <button type="button" onClick={() => file.current?.click()} className={textButton}>
                    Choose another
                  </button>
                )}
                {me.photo && !picked ? null : (
                  <button type="button" onClick={() => void save(null, "card")} className={textButton}>
                    Skip
                  </button>
                )}
              </>
            ),
          },
          {
            key: "card",
            written: askCard.written,
            line: askCard.line,
            answer: (
              <div role="radiogroup" aria-label="Your card" className="mt-10 -ml-[22px] flex w-screen snap-x scroll-px-[22px] gap-6 overflow-x-auto px-[22px] pt-4 pb-2 [scrollbar-width:none] max-[760px]:-ml-4 max-[760px]:scroll-px-4 max-[760px]:gap-4 max-[760px]:px-4">
                {passStyles.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={s === style}
                    onClick={() => setStyle(s)}
                    onDoubleClick={pickCard}
                    className={cn("w-[min(196px,40vw)] shrink-0 snap-start text-left transition-[translate,opacity] duration-300 motion-reduce:transition-none", s === style ? "-translate-y-3.5" : "opacity-45 hover:opacity-75")}
                  >
                    <PassFace {...card} style={s} label={`${styleLabel[s]} card`} />
                    <span className={cn("mt-3 block text-[16px] tracking-[-0.01em]", s === style ? "text-ink" : "text-ink-3")}>{styleLabel[s]}</span>
                  </button>
                ))}
              </div>
            ),
            row: (
              <>
                <Way onClick={pickCard} busy={busy && "Saving"}>
                  This one
                </Way>
                <span className="flex items-center gap-2.5 max-[760px]:hidden">
                  or press <Key icon={CornerDownLeft} label="Return" />
                </span>
              </>
            ),
          },
          {
            key: "in",
            says: true,
            line: <span role="status">{step === "in" && `You're in, ${me.name}.`}</span>,
            row: step === "in" && (
              <>
                <Way onClick={() => setShaking(true)}>Come in</Way>
                <span className="flex items-center gap-2.5 max-[760px]:hidden">
                  or press <Key icon={CornerDownLeft} label="Return" />
                </span>
              </>
            ),
          },
        ]}
      />
      {shaking && <Shake signature={signature} next={next} router={router} />}
    </>
  );
}

/** The handshake, and the visit marked done the moment it starts. */
function Shake({ signature, next, router }: { signature: Signature; next: string; router: ReturnType<typeof useRouter> }) {
  useEffect(() => {
    void saveMe(null, true);
    router.prefetch(next);
  }, [next, router]);
  return <Handshake signature={signature} onDone={() => router.replace(next)} />;
}
