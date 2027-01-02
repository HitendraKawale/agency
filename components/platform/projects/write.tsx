"use client";

// Writing to the other side: words, photos, files and a voice note, about one thing or about nothing in particular. The
// crew and the client have the same box, on Activity and in the sheet that opens from anywhere ("Write to us").
import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Viewer } from "@/components/platform/viewer";
import type { Piece } from "@/lib/platform/desk";
import { cn } from "@/lib/utils";
import { Glyph, glyphs } from "./glyph";
import { toast } from "@/components/platform/toast";
import { MAX_FILES } from "@/lib/projects/file-limits";
import { Pieces, usePieces } from "./pieces";
import { Hearing, useRecorder } from "./voice";
import { Words } from "./words";

export type Draft = { text: string; about: string | null; pieces: Piece[]; /** they say something is broken, and whether people can still use the site */ broken?: boolean; blocking?: boolean };

/** What was being written when a sheet was closed, until it is sent. */
const drafts = new Map<string, Draft>();
const nameOf = (a: Ask) => `${a.title}${a.to ?? a.again ?? ""}`;
/** How long a message can be. */
export const MAX_WORDS = 2000;
/** Put this in the box for `ask`, with whatever was being written there. */
export const addToDraft = (ask: Ask, more: Pick<Draft, "text" | "pieces">) => {
  const was = drafts.get(nameOf(ask));
  const text = [was?.text, more.text].filter(Boolean).join("\n").slice(0, MAX_WORDS);
  drafts.set(nameOf(ask), { ...was, about: was?.about ?? ask.about ?? null, text, pieces: [...(was?.pieces ?? []).filter((p) => !more.pieces.some((m) => m.id === p.id)), ...more.pieces].slice(0, MAX_FILES) });
};
/** What the box for `ask` opens with. */
export const keepDraft = (ask: Ask, draft: Draft) => void drafts.set(nameOf(ask), draft);

export function Write({ keep, about: given = null, abouts = [], placeholder, send: word = "Send", note, onSend, focus = false, bare = false, report }: { /** they can say something is broken; `on` when that is what this box is for. `by` is when they hear back, by whether the site can still be used */ report?: { on: boolean; by: (blocking: boolean) => string }; /** closing it keeps what was written, under this name */ keep?: string; about?: string | null; /** what it could be about; none when that is already settled */ abouts?: readonly string[]; placeholder: string; send?: string; /** who gets it */ note?: ReactNode; onSend: (d: Draft) => void; focus?: boolean; /** it sits on a tile already */ bare?: boolean }) {
  const [text, setText] = useState(() => (keep && drafts.get(keep)?.text) || "");
  const [about, setAbout] = useState<string | null>(() => (keep && drafts.get(keep)?.about) || given);
  const [pieces, setPieces] = useState<Piece[]>(() => (keep && drafts.get(keep)?.pieces) || []);
  const [broken, setBroken] = useState(() => report?.on || (keep && drafts.get(keep)?.broken) || false);
  const [blocking, setBlocking] = useState<boolean | null>(() => (keep ? drafts.get(keep)?.blocking : undefined) ?? null);
  const [over, setOver] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const { take, keep: keepVoice, busy } = usePieces();
  const add = (more: readonly Piece[]) => {
    if (pieces.length + more.length > MAX_FILES) toast(`${MAX_FILES} files go with one message. Send the rest after it.`);
    setPieces((p) => [...p, ...more].slice(0, MAX_FILES));
  };
  const mic = useRecorder((p) => void keepVoice(p).then(add));
  const empty = (!text.trim() && !pieces.length) || busy > 0;
  useEffect(() => {
    if (focus) field.current?.focus({ preventScroll: true });
  }, [focus]);
  useEffect(() => {
    if (keep) drafts.set(keep, { text, about, pieces, broken, ...(blocking !== null && { blocking }) });
  }, [keep, text, about, pieces, broken, blocking]);
  const send = () => {
    if (empty || mic.live) return;
    onSend({ text: text.trim(), about, pieces, ...(broken && { broken: true, ...(blocking && { blocking: true }) }) });
    setText("");
    setPieces([]);
    setAbout(given);
    setBroken(report?.on ?? false);
    setBlocking(null);
  };
  const says = broken ? "What did you do, and what happened? A screenshot helps." : placeholder;
  const tool = "grid size-8 place-items-center rounded-lg text-faint transition-colors duration-150 hover:bg-raised-hover hover:text-ink hover:duration-0 max-md:size-10";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        void take(e.dataTransfer.files).then(add);
      }}
      className={cn("rounded-2xl p-2 transition-colors duration-150", bare ? "bg-raised transition-colors focus-within:bg-raised-hover" : "bg-overlay focus-within:bg-raised", over && "bg-raised-hover")}
    >
      <textarea
        ref={field}
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MAX_WORDS))}
        onPaste={(e) => {
          if (!e.clipboardData.files.length) return;
          e.preventDefault();
          void take(e.clipboardData.files).then(add);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
          e.preventDefault();
          send();
        }}
        rows={2}
        placeholder={over ? "Drop it here" : says}
        aria-label={says}
        className="block max-h-[40dvh] min-h-[52px] w-full resize-none bg-transparent px-2 pt-1.5 text-[14px] leading-5 text-ink outline-none! [field-sizing:content] placeholder:text-faint max-md:text-[16px]"
      />
      {pieces.length > 0 && (
        <div className="px-2 pb-2 pt-1">
          <Pieces pieces={pieces} onDrop={(id) => setPieces((p) => p.filter((x) => x.id !== id))} />
        </div>
      )}
      {mic.refused && <p className="px-2 pb-1.5 text-[13px] text-state-attention" role="alert">Your browser didn&apos;t give us the microphone. Allow it in the address bar and try again.</p>}
      {broken && report && (
        <div className="grid gap-3 px-2 pb-3 pt-2 text-[13px]">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2" role="radiogroup" aria-label="Can people still use the site?">
            <span className="text-ink-1">Can people still use the site?</span>
            <span className="flex gap-1.5">
              {([false, true] as const).map((b) => (
                <button key={String(b)} type="button" role="radio" aria-checked={blocking === b} onClick={() => setBlocking(b)} className={cn("h-8 min-w-14 rounded-lg px-3 font-medium transition-colors duration-150 hover:duration-0 max-md:h-10", blocking === b ? "bg-ink text-noir" : "bg-float-hi text-ink-1 hover:text-ink")}>
                  {b ? "No" : "Yes"}
                </button>
              ))}
            </span>
          </div>
          <p className="text-pretty text-faint" aria-live="polite">{report.by(blocking === true)}</p>
        </div>
      )}
      <div className="flex min-h-8 items-center gap-1">
        {mic.live ? (
          <>
            <button type="button" className={tool} onClick={mic.drop} aria-label="Throw it away">
              <Glyph d={glyphs.cross} size={12} />
            </button>
            <Hearing live={mic.live} />
            <span className="pl-2">
              <Button size="md" tone="primary" onClick={mic.stop}>Keep it</Button>
            </span>
          </>
        ) : (
          <>
            <button type="button" className={tool} onClick={() => files.current?.click()} aria-label="Add photos or files" title="Add photos or files">
              <Glyph d={glyphs.clip} />
            </button>
            <button type="button" className={tool} onClick={() => void mic.start()} aria-label="Record a voice note" title="Record a voice note">
              <Glyph d={glyphs.mic} />
            </button>
            {report && !report.on && (
              <button type="button" aria-pressed={broken} onClick={() => setBroken(!broken)} className={cn("h-8 shrink-0 rounded-lg px-2 text-[13px] font-medium transition-colors duration-150 hover:bg-raised-hover hover:text-ink hover:duration-0 max-md:h-10", broken ? "bg-raised-hover text-ink" : "text-faint")}>
                It&apos;s broken
              </button>
            )}
            {abouts.length > 0 && !broken && <About value={about} all={abouts} onPick={setAbout} />}
            <span className="ml-auto truncate pl-2 pr-1 text-[13px] text-faint max-sm:hidden">{broken && !busy ? null : busy ? `Uploading ${busy === 1 ? "a file" : `${busy} files`}` : note}</span>
            <span className="max-sm:ml-auto">
              <Button size="md" tone="primary" type="submit" disabled={empty}>{word}</Button>
            </span>
          </>
        )}
        <input
          ref={files}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            e.target.value = "";
            void take(picked).then(add);
          }}
        />
      </div>
    </form>
  );
}

function About({ value, all, onPick }: { value: string | null; all: readonly string[]; onPick: (v: string | null) => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger className={cn("flex h-8 min-w-0 items-center gap-1 rounded-lg px-2 text-[13px] font-medium transition-colors duration-150 hover:bg-raised-hover hover:duration-0 data-[popup-open]:bg-raised-hover", value ? "text-ink-1" : "text-faint")}>
        <span className="truncate">{value ? `About ${value}` : "About"}</span>
        <svg viewBox="0 0 24 24" className="size-3.5 shrink-0 fill-none stroke-current stroke-2" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={8} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu w-[240px]">
            <Menu.RadioGroup value={value} onValueChange={onPick}>
              {[null, ...all].map((a) => (
                <Menu.RadioItem key={a ?? ""} value={a} closeOnClick className="menu-item">
                  <span className={cn("grow", a === value && "text-ink")}>{a ?? "Nothing in particular"}</span>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export type Ask = { title: string; /** what it is about, in full, over the box */ quote?: string; about?: string | null; placeholder: string; broken?: boolean; /** what we said was mended and isn't */ again?: string; /** the message it answers */ to?: string; /** the strand it sends back to us */ back?: string; /** what was pressed to open it, and the part of the page it is about */ from?: Element | null; part?: Element | null; /** opened again with what was written, after it didn't go */ reopened?: number };

/** The same box over the page: in the middle of a wide screen, at the bottom of a phone where the thumb is. */
export function WriteSheet({ ask, onClose, abouts, note, by, onSend }: { /** when they hear back about something broken; null when this side can't say that, or there is no site yet */ by: ((blocking: boolean) => string) | null; ask: Ask | null; onClose: () => void; abouts: readonly string[]; note: ReactNode; onSend: (d: Draft, ask: Ask) => void }) {
  // what it was about stays while it goes away
  const [shown, setShown] = useState(ask);
  const sent = useRef(false);
  useEffect(() => {
    if (ask) sent.current = false;
  }, [ask]);
  if (ask && ask !== shown) setShown(ask);
  // what opened it may be gone once it is answered: then the keyboard goes to what is next
  const after = () => {
    const was = shown?.from;
    // asking takes the button away, and what was asked stands in its place
    const there = sent.current ? shown?.part?.querySelector<HTMLElement>("button") : null;
    if (there) return there;
    return was instanceof HTMLElement && was.isConnected && !sent.current ? was : (document.querySelector<HTMLElement>("[data-after=turn]") ?? document.querySelector<HTMLElement>("[data-after]"));
  };
  return (
    <Dialog.Root open={ask !== null} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="fixed inset-0 z-[46] bg-noir/70 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup data-pf-modal finalFocus={after} className="fixed inset-x-0 z-[47] mx-auto w-[min(560px,calc(100vw-16px))] rounded-[22px] bg-[#161616] p-2 font-sans text-ink-1 outline-none transition-[opacity,transform] duration-300 ease-expo data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 max-md:bottom-[max(8px,env(safe-area-inset-bottom))] max-md:data-[ending-style]:translate-y-6 max-md:data-[starting-style]:translate-y-6 md:top-[22dvh] md:data-[ending-style]:scale-[0.98] md:data-[starting-style]:scale-[0.97] motion-reduce:transition-none">
            <div className="flex items-start justify-between gap-4 pb-3 pl-3 pr-1 pt-2">
              <Dialog.Title className="text-[17px] font-semibold leading-6 tracking-[-0.025em] text-ink">{shown?.title}</Dialog.Title>
              <IconButton icon="close" label="Close" onClick={onClose} />
            </div>
            {shown?.quote && <div className="-mt-1.5 mb-3 max-h-24 overflow-y-auto px-3 text-[13px] leading-[18px] text-faint"><Words text={shown.quote} /></div>}
            {/* one of its own, so what is opened from the sheet doesn't close it */}
            <Viewer>
            {shown && <Write key={`${shown.title}-${shown.reopened ?? 0}`} keep={nameOf(shown)} bare focus about={shown.about ?? null} abouts={shown.about === undefined ? abouts : []} placeholder={shown.placeholder} note={note} report={by && (shown.broken || (shown.about === undefined && !shown.to)) ? { on: shown.broken ?? false, by } : undefined} onSend={(d) => {
              sent.current = true;
              onSend(d, shown);
            }} />}
            </Viewer>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
