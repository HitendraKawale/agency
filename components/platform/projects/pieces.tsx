"use client";

import type { Piece } from "@/lib/platform/desk";
import { Glyph, glyphs } from "./glyph";
import { VoiceNote } from "./voice";

/** bigger than this is not kept in the browser: it is listed by its name until files have a store */
const KEEP = 1_000_000;
const WIDEST = 1400;

const asUrl = (file: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result));
    r.onerror = fail;
    r.readAsDataURL(file);
  });

/** A photo as a page needs it: no wider than 1400px, whatever the phone took. */
async function smaller(file: File): Promise<string | undefined> {
  try {
    const picture = await createImageBitmap(file);
    const by = Math.min(1, WIDEST / Math.max(picture.width, picture.height));
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(picture.width * by), height: Math.round(picture.height * by) });
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    return canvas.toDataURL("image/jpeg", 0.8);
  } catch {
    return undefined; // a kind of picture this browser can't draw
  }
}

export const piecesOf = (files: Iterable<File>): Promise<Piece[]> =>
  Promise.all(
    Array.from(files, async (f): Promise<Piece> => {
      const picture = f.type.startsWith("image/") && f.type !== "image/svg+xml";
      const src = picture ? await smaller(f) : f.size <= KEEP ? await asUrl(f).catch(() => undefined) : undefined;
      return { id: crypto.randomUUID(), name: f.name, kind: picture && src ? "image" : f.type === "application/pdf" ? "pdf" : "file", src };
    }),
  );

/** Browsers won't open a data: address in a tab, so it is handed over as a file of its own. Only what a tab shows safely opens there. */
export async function openPiece(piece: Piece) {
  if (!piece.src) return;
  if (!piece.src.startsWith("data:")) return void window.open(piece.src, "_blank", "noreferrer");
  const url = URL.createObjectURL(await (await fetch(piece.src)).blob());
  const a = Object.assign(document.createElement("a"), { href: url, rel: "noreferrer", target: "_blank" });
  if (piece.kind === "file") a.download = piece.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** What came with a message. Before it is sent, each has a way off (`onDrop`). */
export function Pieces({ pieces, onDrop }: { pieces: readonly Piece[]; onDrop?: (id: string) => void }) {
  if (!pieces.length) return null;
  const off = (p: Piece) =>
    onDrop && (
      <button type="button" onClick={() => onDrop(p.id)} aria-label={`Take ${p.name} off`} className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-noir/75 text-ink transition-colors duration-150 hover:bg-noir">
        <Glyph d={glyphs.cross} size={10} />
      </button>
    );
  return (
    <span className="flex flex-wrap items-center gap-2">
      {pieces.map((p) =>
        p.kind === "voice" ? (
          <span key={p.id} className="relative w-full max-w-[320px]">
            <VoiceNote piece={p} />
            {onDrop && <span className="absolute -right-8 top-1.5">{off(p)}</span>}
          </span>
        ) : (
          <span key={p.id} className="relative">
            <button type="button" onClick={() => void openPiece(p)} disabled={!p.src} title={p.name} className="block overflow-hidden rounded-xl bg-raised text-left transition-colors duration-150 enabled:hover:bg-raised-hover">
              {p.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- what someone just sent, already small
                <img src={p.src} alt={p.name} className="h-28 w-auto max-w-[220px] object-cover" />
              ) : (
                <span className={`flex h-11 max-w-[240px] items-center gap-2.5 pl-3 text-[13px] text-ink-1 ${onDrop ? "pr-9" : "pr-3.5"}`}>
                  <span className="text-faint">
                    <Glyph d={glyphs.sheet} />
                  </span>
                  <span className="truncate">{p.name}</span>
                </span>
              )}
            </button>
            {off(p)}
          </span>
        ),
      )}
    </span>
  );
}
