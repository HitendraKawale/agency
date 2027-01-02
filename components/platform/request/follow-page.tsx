"use client";

// /request/<follow token>: where someone's request is (Doop page "Taking on a request", "Meera 3", "4" and "6"). One big line
// says it, four steps show how far it has got, and the card is whoever in the crew has it. Under them are their own words, what
// was written since, and a place to add more. It reads itself again while it is open (useRefresh), so it changes as we do.
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { addMoreAction } from "@/app/(platform)/request/[token]/actions";
import { PassFace } from "@/components/platform/join/pass";
import { siteButton } from "@/components/platform/sign-in/room";
import { useRefresh } from "@/components/platform/use-refresh";
import { Button } from "@/components/ui/button";
import { Words } from "@/components/ui/lines";
import { agoLabel, istDate } from "@/lib/platform/format";
import type { Followed } from "@/lib/requests/follow";
import { eveningOf } from "@/lib/requests/promise";
import { cn } from "@/lib/utils";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
/** "Today, 09:12", on India's clock. */
const moment = (iso: string, todayIso: string) => `${agoLabel(istDate(new Date(iso)), todayIso)}, ${clock(iso)}`;

/** The one line that says where it is. */
export function headline({ state, first, reader }: Pick<Followed, "state" | "first" | "reader">): string {
  const who = reader?.first ?? "One of us";
  switch (state) {
    case "sent":
      return `We've got it, ${first}.`;
    case "reading":
      return `${who} is reading it, ${first}.`;
    case "wrote":
      return `${who} wrote to you, ${first}.`;
    case "answered":
      return `${who} has your answer, ${first}.`;
    case "proposal":
      return `Your proposal is ready, ${first}.`;
    case "closed":
      return `This one is closed, ${first}.`;
  }
}

type Step = { name: string; note: string; at: "done" | "now" | "next" };

/** Sent, opened, our answer, the proposal. The one that is on is where the colour is. */
export function stepsOf(f: Followed, todayIso: string): Step[] {
  const who = f.reader?.first ?? "One of us";
  const on = { sent: 0, reading: 1, wrote: 2, answered: 2, proposal: 3, closed: -1 }[f.state];
  const ours = f.said.findLast((m) => m.from === "us");
  const due = f.answerByIso;
  const answer: [string, string] =
    f.state === "wrote" && ours ? [`${who} wrote`, moment(ours.atIso, todayIso)] : f.state === "proposal" ? ["We answered", "By email"] : ["Our answer", !due ? "By email" : due < todayIso ? `It was due ${eveningOf(due).split(" ")[0]}` : `By ${eveningOf(due)}`];
  const all: [string, string][] = [
    ["Sent", moment(f.sentIso, todayIso)],
    f.openedIso ? [`${f.state === "reading" ? who : "We"} opened it`, moment(f.openedIso, todayIso)] : ["One of us reads it", f.state === "sent" ? "Next" : ""],
    answer,
    ["Your proposal", f.state === "proposal" ? "Ready to read" : "After we talk"],
  ];
  return all.map(([name, note], i) => ({ name, note, at: on === -1 ? (i === 0 ? "done" : "next") : i < on ? "done" : i === on ? "now" : "next" }));
}

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="mt-14 grid grid-cols-4 gap-1.5 max-[760px]:mt-9 max-[760px]:grid-cols-1 max-[760px]:gap-4">
      {steps.map((s) => (
        <li key={s.name} aria-current={s.at === "now" ? "step" : undefined} className="max-[760px]:flex max-[760px]:items-baseline max-[760px]:gap-3">
          <span
            aria-hidden
            className={cn("block h-[5px] rounded-full max-[760px]:h-[9px] max-[760px]:w-[9px] max-[760px]:shrink-0", s.at === "done" ? "bg-ink-3" : "bg-raised-hover")}
            style={s.at === "now" ? { background: "linear-gradient(90deg, #8bbccd, #e8ce76, #e86634)" } : undefined}
          />
          <span className={cn("mt-3.5 block text-[18px] leading-tight font-medium tracking-[-0.02em] max-[760px]:mt-0", s.at === "next" ? "text-ink-3" : "text-ink")}>{s.name}</span>
          <span className="mt-1 block text-[15px] text-ink-3 max-[760px]:mt-0 max-[760px]:ml-auto">{s.note}</span>
        </li>
      ))}
    </ol>
  );
}

const words = "max-w-[760px] text-[20px] leading-[1.5] tracking-[-0.015em] whitespace-pre-line [overflow-wrap:anywhere] max-[760px]:text-[17px]";

/** More from them: closed until asked for, unless we wrote last and are waiting for it. */
function Add({ token, asked, to, max }: { token: string; asked: boolean; to: string | null; max: number }) {
  const router = useRouter();
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const send = () => {
    if (busy) return;
    if (!text.trim()) return setNote("Write something first.");
    start(async () => {
      const result = await addMoreAction({ token, body: text }).catch(() => ({ ok: false as const, message: "You're offline. Try again once you're connected." }));
      if (!result.ok) return setNote(result.message);
      setText("");
      setOpen(false);
      setNote(`${to ?? "We"} ${to ? "has" : "have"} it.`);
      router.refresh();
    });
  };
  return (
    <div className="mt-8 max-w-[760px]">
      {open || asked ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label htmlFor={id} className="block text-[15px] text-ink-3">
            {to ? `Write to ${to}` : "Add to your request"}
          </label>
          <textarea
            ref={field}
            id={id}
            rows={3}
            maxLength={max}
            value={text}
            onChange={(e) => (setText(e.target.value), setNote(null))}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
              e.preventDefault();
              send();
            }}
            aria-describedby={`${id}-note`}
            className="mt-2.5 block w-full resize-y rounded-[10px] border border-[#333] bg-[#141414] px-4 py-3.5 text-[17px] leading-[1.5] tracking-[-0.01em] text-ink outline-none focus-visible:border-ink-3"
          />
          <div className="mt-3.5">
            <Button type="submit" variant="primary" className={siteButton} label={busy ? "Sending" : "Send"} aria-disabled={busy} />
          </div>
        </form>
      ) : (
        <Button
          className={siteButton}
          label="Add something"
          onClick={() => {
            setOpen(true);
            setNote(null);
            requestAnimationFrame(() => field.current?.focus());
          }}
        />
      )}
      <p id={`${id}-note`} role="status" className="mt-3.5 min-h-[1.25em] text-[16px] leading-[1.25] tracking-[-0.01em] text-ink-1">
        {note}
      </p>
    </div>
  );
}

export function FollowPage({ token, followed: f, todayIso, max }: { token: string; followed: Followed; todayIso: string; max: number }) {
  const over = f.state === "closed" || f.state === "proposal";
  useRefresh(!over);
  const line = headline(f);
  return (
    <main className="min-h-svh w-full bg-noir font-sans text-ink">
      <div className="page pt-[22px] pb-20 max-[760px]:pt-4">
        <h1 className="s-title">Your request</h1>
        <div className="mt-[min(150px,16svh)] flex items-start justify-between gap-16 max-[1100px]:gap-10 max-[760px]:mt-16 max-[760px]:block">
          <div className="min-w-0 max-w-[900px] flex-1">
            <p aria-live="polite" className="big-type text-ink">
              <Words key={line} text={line} />
            </p>
            {f.state !== "closed" && <Steps steps={stepsOf(f, todayIso)} />}
            {f.reader && !over && (
              <div className="mt-9 flex items-center gap-4 min-[761px]:hidden">
                <PassFace className="w-[72px]! shrink-0" {...f.reader} label={`${f.reader.name}'s crew card`} />
                <p className="text-[17px] leading-tight font-medium tracking-[-0.02em]">
                  {f.reader.name}
                  <span className="mt-1 block text-[15px] font-normal text-ink-3">{f.reader.title || "Blank"}</span>
                </p>
              </div>
            )}
            {f.projectId ? (
              <div className="mt-12">
                <Button variant="primary" className={siteButton} href={`/c/${f.projectId}/proposal`} label="Read your proposal" />
              </div>
            ) : (
              <>
                <p className={cn(words, "mt-16 text-ink-2 max-[760px]:mt-10")}>{f.wrote}</p>
                {f.said.map((m) => (
                  <div key={m.id} className="mt-8">
                    <p className="text-[15px] text-ink-3">
                      {m.from === "us" ? m.name : "You"}, {moment(m.atIso, todayIso).replace(/^T/, "t").replace(/^Y/, "y")}
                    </p>
                    <p className={cn(words, "mt-1.5", m.from === "us" ? "text-ink" : "text-ink-2")}>{m.body}</p>
                  </div>
                ))}
                {f.state === "closed" ? <p className={cn(words, "mt-8 text-ink-3")}>Reply to our email if you want to pick it up again.</p> : <Add token={token} asked={f.state === "wrote"} to={f.reader?.first ?? null} max={max} />}
              </>
            )}
          </div>
          {f.reader && !over && (
            <div className="mr-[5vw] w-[clamp(200px,22vw,320px)] shrink-0 max-[760px]:hidden">
              <PassFace {...f.reader} label={`${f.reader.name}'s crew card`} />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
