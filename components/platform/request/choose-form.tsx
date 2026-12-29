"use client";

// /request/<token>: a returning client says where their request goes (Doop page "Returning client", R2 to R7). It is the
// sign-in page's room (components/platform/sign-in/room.tsx) with other lines: their request faded above, "Which project
// is this for?" with their projects and Something new as big-type picks, then a name for something new, then one line
// that says it is done. The pick they tapped in the email is already picked; nothing is written until they press it.
import { CornerDownLeft } from "lucide-react";
import { useRef, useState, useTransition, type KeyboardEvent } from "react";
import { addAction, nameAction, type Chose } from "@/app/(platform)/request/[token]/actions";
import { answerType, Key, Words } from "@/components/ui/lines";
import { Room, textButton, useWritten, Way } from "@/components/platform/sign-in/room";
import { firstName } from "@/lib/platform/format";
import { cn } from "@/lib/utils";

export type Pick = { id: string; name: string; icon: string | null };
type Props = { token: string; first: string; wrote: string; picks: Pick[]; picked: string; max: number };

const NEW = "new";

/** A project's icon at the size sign-in draws its glyphs, or the neutral tile. */
function Mark({ icon }: { icon: string | null }) {
  return icon ? (
    // eslint-disable-next-line @next/next/no-img-element -- a stored icon, served as is
    <img src={icon} alt="" className="size-[0.66em] shrink-0 rounded-[0.15em]" />
  ) : (
    <span aria-hidden className="grid size-[0.66em] shrink-0 place-items-center rounded-[0.15em] bg-raised-hover">
      <span className="size-[0.22em] rounded-[0.05em] bg-ink-4" />
    </span>
  );
}

/** The answers in big type, as sign-in's ways: one is always picked, white with the Return key; arrows and the pointer move it. */
function Picks({ picks, picked, passed, busy, onPick, onTake }: { picks: (Pick | { id: typeof NEW; name: string; icon: null })[]; picked: string; passed: boolean; busy: boolean; onPick: (id: string) => void; onTake: (id: string) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const arrows = (e: KeyboardEvent) => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step || busy) return;
    e.preventDefault();
    const at = picks.findIndex((p) => p.id === picked);
    const to = picks[(at + step + picks.length) % picks.length];
    if (to) list.current?.querySelector<HTMLElement>(`[data-take="${CSS.escape(to.id)}"]`)?.focus();
  };
  return (
    <div ref={list} role="group" aria-labelledby="rq-which" onKeyDown={arrows} className="mt-5">
      {picks.map((p) => {
        const on = p.id === picked;
        return (
          <button
            key={p.id}
            type="button"
            data-take={p.id}
            data-focus={on ? "" : undefined}
            aria-disabled={busy}
            onPointerMove={(e) => e.pointerType === "mouse" && !on && !busy && e.currentTarget.focus({ preventScroll: true })}
            onFocus={() => !busy && onPick(p.id)}
            onClick={() => !busy && onTake(p.id)}
            className={cn(answerType, "flex h-[1.3em] max-w-full cursor-pointer items-center gap-[0.32em] text-left whitespace-nowrap outline-none! transition-[color,opacity] duration-250 ease-expo active:opacity-70", on ? "text-ink" : "text-ink-3", passed && !on && "hidden", busy && !on && "opacity-40")}
          >
            <span className={cn("flex transition-opacity duration-250", on ? "opacity-100" : "opacity-60")}>
              <Mark icon={p.icon} />
            </span>
            <span className="min-w-0 overflow-hidden text-ellipsis">{p.name}</span>
            <span aria-hidden className={cn("flex text-[16px] tracking-normal transition-opacity duration-250 max-[760px]:hidden", on && !passed && !busy ? "opacity-100" : "opacity-0")}>
              <Key icon={CornerDownLeft} label="Return" />
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function ChooseForm({ token, first, wrote, picks, picked: tapped, max }: Props) {
  const all = [...picks, { id: NEW, name: "Something new", icon: null }] as const;
  const known = all.some((p) => p.id === tapped);
  const [picked, setPicked] = useState(known ? tapped : (all[0]?.id ?? NEW));
  // with nothing to add it to, the question is only the name
  const [step, setStep] = useState<"which" | "name" | "done">(picks.length === 0 ? "name" : "which");
  const [name, setName] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState<Chose | null>(null);
  const [busy, startBusy] = useTransition();
  const field = useRef<HTMLInputElement>(null);

  const ask = useWritten("What should we call it?", step === "name" ? 1 : null);
  const said = done?.ok ? ("named" in done ? `Thanks, ${first}. ${done.named} is its own project now. We'll write to you about it.` : `Thanks, ${first}. It's on ${done.to} now${done.owner ? `, and ${firstName(done.owner)} has it` : ""}.`) : "";
  const thanks = useWritten(said, step === "done" ? 2 : null);

  const finish = (result: Chose) => {
    if (!result.ok) return setNote(result.message);
    setDone(result);
    setStep("done");
  };
  const take = (id: string) => {
    if (busy) return;
    setNote(null);
    if (id === NEW) return setStep("name");
    startBusy(async () => finish(await addAction({ token, projectId: id }).catch((): Chose => ({ ok: false, message: "You're offline. Try again once you're connected." }))));
  };
  const save = () => {
    const words = name.trim();
    if (busy) return;
    if (!words) return setNote("Give it a name first.");
    setNote(null);
    startBusy(async () => finish(await nameAction({ token, name: words }).catch((): Chose => ({ ok: false, message: "You're offline. Try again once you're connected." }))));
  };

  const at = step === "done" ? 3 : step === "name" ? 2 : 1;
  const before = step === "done" ? null : step === "name" && picks.length > 0 ? 1 : 0;
  return (
    <Room
      title="Your request"
      at={at}
      before={before}
      onBefore={step === "name" && picks.length > 0 && !busy ? () => (setStep("which"), setNote(null)) : undefined}
      note={note}
      going={false}
      lines={[
        { key: "wrote", says: true, line: <Words text={wrote} /> },
        {
          key: "which",
          line: (
            <span id="rq-which">
              <Words text="Which project is this for?" />
            </span>
          ),
          answer: <Picks picks={[...all]} picked={picked} passed={step !== "which"} busy={busy} onPick={setPicked} onTake={take} />,
        },
        {
          key: "name",
          written: ask.written,
          line: (
            <label htmlFor="rq-name" className="block">
              {ask.line}
            </label>
          ),
          answer: (
            <form
              id="rq-form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
              className={cn("mt-5 flex h-[1.05em] items-center", answerType)}
            >
              <input
                ref={field}
                id="rq-name"
                name="name"
                autoComplete="off"
                maxLength={max}
                aria-describedby="si-note"
                placeholder="A few words"
                value={name}
                onChange={(e) => (setName(e.target.value), setNote(null))}
                className="h-full w-full min-w-0 bg-transparent p-0 outline-none! placeholder:text-ink-4"
              />
            </form>
          ),
          row: (
            <>
              <Way type="submit" form="rq-form" ready={name.trim() !== ""} busy={busy && "One moment"} aria-disabled={busy}>
                Done
              </Way>
              <span className="flex items-center gap-2.5 max-[760px]:hidden">
                or press <Key icon={CornerDownLeft} label="Return" />
              </span>
              {picks.length > 0 && (
                <button type="button" className={textButton} onClick={() => (setStep("which"), setNote(null))} disabled={busy}>
                  Back
                </button>
              )}
            </>
          ),
        },
        { key: "done", says: true, written: thanks.written, line: thanks.line },
      ]}
    />
  );
}

/** A link that can't be used, said in one white line (R6). */
export function ChooseSaid({ line }: { line: string }) {
  return <Room title="Your request" at={0} before={null} note={null} going={false} lines={[{ key: "said", says: true, line: <Words text={line} /> }]} />;
}
