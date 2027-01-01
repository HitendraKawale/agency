"use client";

// The ways to take a file on the Brand page and in the logo's menu. Download's arrow drops out through
// the tray and falls in again from above on hover (`animate-drop`, globals.css); Copy turns into a tick.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Runs inside a `group/take` element: hovering or focusing that starts the drop. */
export function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn("size-4 shrink-0 overflow-hidden", className)} {...line}>
      <path className="group-hover/take:animate-drop group-focus-visible/take:animate-drop motion-reduce:animate-none!" d="M8 2.5v7M5 6.75l3 3 3-3" />
      <path d="M2.75 10.5v1.75c0 .7.55 1.25 1.25 1.25h8c.7 0 1.25-.55 1.25-1.25V10.5" />
    </svg>
  );
}

export function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 shrink-0" fill="currentColor">
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

export function CopyIcon({ done }: { done: boolean }) {
  const swap = "transition-[opacity,scale] duration-150 ease-out [transform-box:fill-box] origin-center";
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="size-4 shrink-0" {...line}>
      <g className={cn(swap, done && "scale-75 opacity-0")}>
        <rect x="5.75" y="5.75" width="7.5" height="7.5" rx="1.5" />
        <path d="M10.25 3.5c0-.7-.55-.75-1.25-.75H4.25c-.85 0-1.5.65-1.5 1.5V9c0 .7.05 1.25.75 1.25" />
      </g>
      <path className={cn(swap, !done && "scale-75 opacity-0")} d="M3.5 8.5l3 3 6-7" />
    </svg>
  );
}

/** An image of ours as a PNG, the one format every clipboard and design tool takes. */
async function pngOf(src: string): Promise<Blob> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = Object.assign(document.createElement("canvas"), { width: img.naturalWidth, height: img.naturalHeight });
  c.getContext("2d")?.drawImage(img, 0, 0);
  return new Promise((done, no) => c.toBlob((b) => (b ? done(b) : no(new Error("no PNG"))), "image/png"));
}

/** Copies text or an image (`{ image: src }`); `done` stays true for a moment after it worked, `failed` after it didn't. */
export function useCopy() {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (what: string | { image: string }) => {
    // the PNG goes in as a promise: Safari only lets a page write while the press is still being handled
    const write = async () => (typeof what === "string" ? navigator.clipboard.writeText(what) : navigator.clipboard.write([new ClipboardItem({ "image/png": pngOf(what.image) })]));
    const went = await write().then(() => true, () => false);
    setState(went ? "done" : "failed");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 1600);
  };
  return { copy, done: state === "done", failed: state === "failed" };
}

const pill =
  "group/take inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-raised px-2.5 text-[13px] leading-none font-medium whitespace-nowrap text-ink-1 transition-[background-color,color,scale] duration-150 hover:bg-raised-hover hover:text-ink active:scale-[0.97]";

export function CopyPill({ text, children, label }: { text: string | { image: string }; children: ReactNode; label: string }) {
  const { copy, done, failed } = useCopy();
  return (
    <button type="button" className={pill} aria-label={label} onClick={() => void copy(text)}>
      <CopyIcon done={done} />
      <span aria-live="polite">{done ? "Copied" : failed ? "Couldn't copy" : children}</span>
    </button>
  );
}

export function DownloadPill({ href, children, label }: { href: string; children: ReactNode; label: string }) {
  return (
    <a className={pill} href={href} download aria-label={label}>
      <DownloadIcon />
      {children}
    </a>
  );
}

/** Saves a piece of art as a PNG, made from the WebP the page already has. */
export function SavePngPill({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const save = async () => {
    try {
      const url = URL.createObjectURL(await pngOf(src));
      Object.assign(document.createElement("a"), { href: url, download: `${src.split("/").pop()?.replace(/\.webp$/, "") ?? "blank"}.png` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return (
    <button type="button" className={pill} aria-label={`Download ${name} as PNG`} onClick={() => void save()}>
      <DownloadIcon />
      <span aria-live="polite">{failed ? "Try again" : "PNG"}</span>
    </button>
  );
}
