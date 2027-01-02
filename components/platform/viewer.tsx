"use client";

// A file, where it is mentioned: a contract version, an invoice, a photo or a PDF opens over the page it was pressed on, and
// Escape puts you back. What came together is gone through with the arrow keys. The layouts of
// /admin and /c have one around every page. A PDF on a phone, which shows only the first page of one inside another page, opens
// in a tab of its own.
import { Dialog } from "@base-ui/react/dialog";
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ButtonLink, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { useIsPhone } from "@/components/platform/use-key";
import type { Piece } from "@/lib/platform/desk";

export type Doc = { id: string; name: string; kind: "image" | "pdf" | "file"; src: string; /** the address that saves it, when it isn't `src` */ save?: string; /** the one thing to do with it: sign the contract */ act?: { label: string; href: string } };

/** What a tab or a frame can open. A browser won't navigate to a data: address, so that is handed over as a file of its own. */
async function addressOf(src: string): Promise<string> {
  return src.startsWith("data:") ? URL.createObjectURL(await (await fetch(src)).blob()) : src;
}

async function inTab(doc: Doc) {
  if (!doc.src.startsWith("data:")) return void window.open(doc.src, "_blank", "noreferrer");
  const url = await addressOf(doc.src);
  const a = Object.assign(document.createElement("a"), { href: url, rel: "noreferrer", target: "_blank" });
  if (doc.kind === "file") a.download = doc.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

type Show = (docs: readonly Doc[], at?: number) => void;
const Context = createContext<Show>((docs, at = 0) => void (docs[at] && inTab(docs[at])));
/** Opens files over the page, the one at `at` first. */
export const useViewer = (): Show => use(Context);

/** The files sent with a message that can be looked at: not a voice note, which plays where it is, nor one too big to have kept. */
export const docsOf = (pieces: readonly Piece[]): Doc[] => pieces.flatMap((p) => (p.src && p.kind !== "voice" ? [{ id: p.id, name: p.name, kind: p.kind, src: p.src }] : []));

export function Viewer({ children }: { children: ReactNode }) {
  const [docs, setDocs] = useState<readonly Doc[]>([]);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const phone = useIsPhone();
  const popup = useRef<HTMLDivElement>(null);
  const show = useCallback<Show>(
    (all, i = 0) => {
      const doc = all[i];
      if (!doc) return;
      // a file nothing can draw is only ever saved
      if (doc.kind === "file" || (phone && doc.kind === "pdf")) return void inTab(doc);
      const drawn = all.filter((d) => d.kind !== "file");
      setDocs(drawn);
      setAt(drawn.indexOf(doc));
      setOpen(true);
    },
    [phone],
  );
  const doc = docs[at];
  const go = (by: number) => setAt((i) => (i + by + docs.length) % docs.length);
  return (
    <Context value={show}>
      {children}
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <div {...pfPortal}>
            <Dialog.Backdrop className="fixed inset-0 z-[48] bg-noir/80 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
            <Dialog.Popup
              data-pf-modal
              ref={popup}
              // the arrow keys work at once, and no button looks pressed
              initialFocus={popup}
              onKeyDown={(e) => {
                const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                if (!by || docs.length < 2) return;
                e.preventDefault();
                go(by);
              }}
              className="fixed inset-x-0 top-[3dvh] z-[49] mx-auto flex h-[94dvh] w-[min(980px,calc(100vw-16px))] flex-col overflow-hidden rounded-[18px] bg-[#161616] font-sans text-ink-1 outline-none transition-[opacity,transform] duration-300 ease-expo data-[ending-style]:scale-[0.985] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0 motion-reduce:transition-none"
            >
              <div className="flex min-h-14 items-center gap-2 pl-5 pr-3">
                <Dialog.Title className="min-w-0 truncate text-[14px] font-medium text-ink">{doc?.name}</Dialog.Title>
                {docs.length > 1 && (
                  <span className="ml-2 flex items-center text-[13px] tabular-nums text-faint">
                    {[-1, 1].map((by) => (
                      <button key={by} type="button" onClick={() => go(by)} aria-label={by < 0 ? "The one before" : "The next one"} className="grid size-8 place-items-center rounded-md transition-colors duration-150 hover:bg-raised-hover hover:text-ink hover:duration-0">
                        <svg viewBox="0 0 24 24" className={by < 0 ? "size-4 rotate-180 fill-none stroke-current stroke-2" : "size-4 fill-none stroke-current stroke-2"} aria-hidden>
                          <path d="m9 6 6 6-6 6" />
                        </svg>
                      </button>
                    ))}
                  </span>
                )}
                <span className="grow" />
                {doc && <ButtonLink size="md" href={doc.save ?? doc.src} download={doc.src.startsWith("data:") ? doc.name : ""} prefetch={false}>Download</ButtonLink>}
                {doc?.act && <ButtonLink size="md" tone="primary" href={doc.act.href} onClick={() => setOpen(false)}>{doc.act.label}</ButtonLink>}
                <IconButton icon="close" label="Close" keys={["Esc"]} onClick={() => setOpen(false)} />
              </div>
              {doc && <Sheet key={doc.id} doc={doc} />}
            </Dialog.Popup>
          </div>
        </Dialog.Portal>
      </Dialog.Root>
    </Context>
  );
}

function Sheet({ doc }: { doc: Doc }) {
  const [src, setSrc] = useState(doc.kind === "pdf" && doc.src.startsWith("data:") ? null : doc.src);
  const [ready, setReady] = useState(false);
  const made = useRef<string | null>(null);
  useEffect(() => {
    if (src !== null) return;
    let gone = false;
    void addressOf(doc.src).then((url) => {
      if (gone) return URL.revokeObjectURL(url);
      made.current = url;
      setSrc(url);
    });
    return () => {
      gone = true;
      if (made.current) URL.revokeObjectURL(made.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each file, which has a key of its own
  }, []);
  return (
    <div className="relative min-h-0 flex-1 bg-noir">
      {!ready && <p className="absolute inset-0 grid place-items-center text-[13px] text-faint" role="status">Opening</p>}
      {src !== null &&
        (doc.kind === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- already the size it was sent at
          <img src={src} alt={doc.name} onLoad={() => setReady(true)} className="relative size-full object-contain" />
        ) : (
          // the browser's own reader, without its bar: saving is in ours
          <iframe src={src.startsWith("blob:") ? src : `${src}#toolbar=0&navpanes=0&view=FitH`} title={doc.name} onLoad={() => setReady(true)} className="relative size-full bg-transparent" />
        ))}
    </div>
  );
}
