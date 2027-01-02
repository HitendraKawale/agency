"use client";

// Anything pasted or dropped on a project's pages is caught, wherever it lands. For us it goes to Resources, which only we see,
// and can be sent on from there. For the client it goes into a message to us, which they read over before it goes: a page
// never sends by itself. A box that is being written in keeps its own paste.
import { useEffect, useEffectEvent, useState } from "react";
import { useMay } from "@/components/platform/access";
import { isTyping } from "@/components/platform/admin/go-keys";
import { toast } from "@/components/platform/toast";
import type { Piece } from "@/lib/platform/desk";
import { shortDate } from "@/lib/platform/format";
import { linkName, onlyLink } from "@/lib/projects/link-name";
import { MAX_FILES } from "@/lib/projects/file-limits";
import { docFrom } from "@/lib/projects/doc-text";
import { useDocs } from "./docs";
import { usePieces } from "./pieces";
import { useProject } from "./project-provider";
import { MAX_WORDS } from "./write";

type What = { files: File[]; text: string };

/** A screenshot comes as "image.png", like every other one. */
const nameOf = (p: Piece, todayIso: string) => (/^image\.(png|jpe?g)$/i.test(p.name) ? `Screenshot, ${shortDate(todayIso)}` : p.name);

/** Keeps a link or files as the project's resources, for whoever of us may. */
export function useKeep() {
  const { resources, act, todayIso, write, writes, to } = useProject();
  const { take, busy } = usePieces();
  /** writes to the client with it attached, for them to read over first */
  const send = (r: { label: string; url?: string; piece?: Piece }) => write({ title: `Send ${r.label} to ${to}`, about: null, placeholder: "Say what it is for" }, { text: r.url ?? "", pieces: r.piece ? [r.piece] : [] });
  const said = (r: { label: string; url?: string; piece?: Piece }) => ({ text: `${r.label} is in Resources`, ...(writes && { also: { label: `Send to ${to}`, run: () => send(r) } }) });
  const link = (url: string) => {
    const had = resources.find((r) => r.url === url);
    if (had) return toast(`${had.label} is in Resources already`);
    const label = linkName(url);
    void act({ kind: "keep", resource: crypto.randomUUID(), label, url }, said({ label, url }));
  };
  const files = async (picked: Iterable<File>) => {
    const pieces = await take(picked);
    for (const p of pieces) {
      const label = nameOf(p, todayIso);
      const piece = { ...p, name: label };
      void act({ kind: "keep", resource: crypto.randomUUID(), label, piece }, pieces.length === 1 ? said({ label, piece }) : undefined);
    }
    if (pieces.length > 1) toast(`${pieces.length} files are in Resources`);
  };
  return { link, files, send, busy };
}

/** What a paste or a drop holds. Word and Excel also hand over a picture of what was copied, and it is the words that are wanted. */
function held(data: DataTransfer): What {
  const files = [...data.files];
  const text = data.getData("text/plain").trim();
  return files.length === 1 && files[0]!.name === "image.png" && text ? { files: [], text } : { files, text: files.length ? "" : text };
}

/** Mounted once on a project's pages. */
export function Intake() {
  const { side, looking, writes, write, to, todayIso } = useProject();
  const mayKeep = useMay("projects") && side === "crew";
  const { link, files: keep } = useKeep();
  const { create } = useDocs();
  const { take } = usePieces();
  const [over, setOver] = useState(false);
  const takes = !looking && (mayKeep || writes);

  const caught = useEffectEvent(async ({ files, text }: What) => {
    const url = onlyLink(text);
    // longer than a message can be, it is a document: ours opens as one, and the client's goes whole, as a file
    if (mayKeep && text.length > MAX_WORDS && !url) return create(docFrom(text));
    const all = text.length > MAX_WORDS ? [new File([text], "Pasted text.txt", { type: "text/plain" })] : files;
    if (mayKeep && url) return link(url);
    if (mayKeep && all.length) return keep(all);
    if (!writes) return;
    const pieces = (await take(all.slice(0, MAX_FILES))).map((p) => ({ ...p, name: nameOf(p, todayIso) }));
    if (all.length > MAX_FILES) toast(`${MAX_FILES} files go with one message. Send the rest after it.`);
    if (pieces.length || !all.length) write({ title: `Write to ${to}`, placeholder: "Say what it is" }, { text: all.length ? "" : text, pieces });
  });

  useEffect(() => {
    if (!takes) return;
    /** a form, or something open over the page, has its own */
    const busy = (e: Event) => e.defaultPrevented || isTyping(e.target) || document.querySelector("[data-pf-modal]") !== null;
    const onPaste = (e: ClipboardEvent) => {
      if (!e.clipboardData || busy(e)) return;
      const what = held(e.clipboardData);
      if (!what.files.length && !what.text) return;
      e.preventDefault();
      void caught(what);
    };
    const brings = (e: DragEvent) => e.dataTransfer?.types.includes("Files") === true;
    const onOver = (e: DragEvent) => {
      if (!brings(e)) return;
      setOver(!busy(e));
      // else the browser leaves the page to open the file
      e.preventDefault();
    };
    const onLeave = (e: DragEvent) => e.relatedTarget === null && setOver(false);
    const onDrop = (e: DragEvent) => {
      setOver(false);
      if (!e.dataTransfer || !brings(e)) return;
      const skip = busy(e);
      e.preventDefault();
      if (!skip) void caught(held(e.dataTransfer));
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [takes]);

  return (
    <p role="status" aria-hidden={!over} className={`pointer-events-none fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-xl bg-ink px-4 py-2.5 text-[13px] font-medium text-noir transition-[opacity,transform] duration-200 ease-expo max-md:bottom-24 motion-reduce:transition-none ${over ? "opacity-100" : "translate-y-2 opacity-0"}`}>
      {mayKeep ? "Drop it to keep it in Resources" : `Drop it to send it to ${to}`}
    </p>
  );
}
