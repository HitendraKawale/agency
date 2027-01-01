"use client";

// A project's icon, and the small editor it opens: on the Client page (Doop R9), in the Projects list and at the top of a
// project. Bring a picture (upload, drop, paste, or a site's own), then place it: drag, zoom, and a colour behind it. Or make
// one out of letters. What is saved is what the editor drew, posted to /admin/icons/<project> (lib/icons/form.ts) like any
// upload. Without `projects` it is only the icon. On the fixtures it is too, unless the page keeps the change itself (`onLocal`).
import { Popover } from "@base-ui/react/popover";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Field, ProjectIcon } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { SwitchTabs } from "@/components/platform/view-tabs";
import { fits, inkOn, lettersOf, ownColour, place, type Placed } from "@/lib/icons/compose";
import { cn } from "@/lib/utils";

type Props = { projectId: string; name: string; src: string | null; source: string | null; domain: string | null; live: boolean; size?: "xs" | "sm" | "lg"; /** keeps the change on this page, for the fixtures */ onLocal?: (src: string | null) => void };
type Made = { mode: "picture" | "letters"; picture: HTMLImageElement | null; placed: Placed; behind: string | null; letters: string; colour: string };

/** px: how big it is drawn to be saved, and on the editor */
const SAVED = 256;
const STAGE = 132;
const COLOURS = ["#000000", "#ffffff", "#186add", "#0f766e", "#7c3aed", "#be185d", "#d72f21", "#ed7338", "#f6da75"];

/** "From lumenclinics.in", "Uploaded by Aryan", or nothing yet. */
const said = (source: string | null) => (!source ? "No icon yet" : source.startsWith("uploaded by ") ? `Uploaded by ${source.slice(12)}` : `From ${source}`);

const load = (src: string) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => fail(new Error("unreadable"));
    img.src = src;
  });
/** An SVG without a size of its own has none until it is given one. */
const sizeOf = (img: HTMLImageElement) => ({ w: img.naturalWidth || SAVED, h: img.naturalHeight || SAVED });

function draw(canvas: HTMLCanvasElement | null, px: number, m: Made) {
  const pen = canvas?.getContext("2d");
  if (!canvas || !pen) return;
  canvas.width = canvas.height = px;
  pen.clearRect(0, 0, px, px);
  const behind = m.mode === "letters" ? m.colour : m.behind;
  if (behind) {
    pen.fillStyle = behind;
    pen.fillRect(0, 0, px, px);
  }
  if (m.mode === "letters") {
    const text = m.letters || "?";
    pen.fillStyle = inkOn(m.colour);
    pen.font = `600 ${px * (text.length > 1 ? 0.46 : 0.6)}px Geist, system-ui, sans-serif`;
    pen.textAlign = "center";
    const box = pen.measureText(text);
    pen.fillText(text, px / 2, px / 2 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
  } else if (m.picture) {
    const { w, h } = sizeOf(m.picture);
    const at = place(w, h, px, m.placed);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(m.picture, at.x, at.y, at.w, at.h);
  }
}

export function IconPicker({ size = "xs", ...props }: Props) {
  const may = useMay("projects");
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState(props.src);
  const [source, setSource] = useState(props.source);
  if (!may || (!props.live && !props.onLocal)) return <ProjectIcon src={src} size={size} />;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="pf-icon-trigger" aria-label={`Change ${props.name}'s icon`} title="Change the icon">
        <ProjectIcon src={src} size={size} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={8} collisionPadding={8} {...pfPortal}>
          <Popover.Popup className="pf-pop pop w-[336px] p-4!" aria-label={`${props.name}'s icon`}>
            <Editor
              {...props}
              src={src}
              source={source}
              onSaved={(next, from) => {
                setSrc(next);
                setSource(from);
              }}
              onDone={() => setOpen(false)}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Editor({ projectId, name, src, source, domain, live, onLocal, onSaved, onDone }: Omit<Props, "size"> & { onSaved: (src: string | null, source: string | null) => void; onDone: () => void }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLCanvasElement>(null);
  const small = useRef<(HTMLCanvasElement | null)[]>([]);
  const [m, setM] = useState<Made>({ mode: src ? "picture" : "letters", picture: null, placed: { zoom: 1, x: 0, y: 0 }, behind: null, letters: lettersOf(name), colour: "#186add" });
  const [own, setOwn] = useState<string | null>(null);
  const [site, setSite] = useState(domain ?? "");
  const [busy, setBusy] = useState<"fetch" | "save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [over, setOver] = useState(false);
  const edit = (to: Partial<Made>) => {
    setM((was) => ({ ...was, ...to }));
    setChanged(true);
    setError(null);
  };
  const move = (by: Partial<Placed>) => m.picture && edit({ placed: fits({ ...m.placed, ...by }, sizeOf(m.picture)) });

  /** A picture to place, from wherever it came; `fresh` is one that isn't saved yet. */
  const bring = async (from: string, fresh: boolean) => {
    try {
      const picture = await load(from);
      const { w, h } = sizeOf(picture);
      const probe = Object.assign(document.createElement("canvas"), { width: 24, height: 24 });
      const pen = probe.getContext("2d", { willReadFrequently: true });
      pen?.drawImage(picture, 0, 0, 24, 24);
      setOwn(pen ? ownColour(pen.getImageData(0, 0, 24, 24).data) : null);
      // it starts filling the square, as a saved icon does
      setM((was) => ({ ...was, mode: "picture", picture, behind: null, placed: { zoom: Math.max(w, h) / Math.min(w, h), x: 0, y: 0 } }));
      setChanged(fresh);
      setError(null);
    } catch {
      setError("That isn't an image we can read. Use a PNG, JPG, WebP, GIF or SVG.");
    }
  };
  const open = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/") && !/\.ico$/i.test(f.name)) return setError("That isn't an image.");
    const url = URL.createObjectURL(f);
    void bring(url, true).finally(() => URL.revokeObjectURL(url));
  };

  const first = useRef(src);
  useEffect(() => {
    if (first.current) void bring(first.current, false);
    // once, for the icon it opens on
  }, []);
  useEffect(() => {
    draw(stage.current, STAGE * 2, m);
    small.current.forEach((c, i) => draw(c, [56, 32][i]!, m));
  }, [m]);
  // a picture on the clipboard, wherever the focus is while this is open
  const paste = useRef(open);
  useEffect(() => {
    paste.current = open;
  });
  useEffect(() => {
    const on = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (!f) return;
      e.preventDefault();
      paste.current(f);
    };
    document.addEventListener("paste", on);
    return () => document.removeEventListener("paste", on);
  }, []);

  const send = async (what: "fetch" | "save" | "remove", key: string, value: string | Blob) => {
    setBusy(what);
    setError(null);
    try {
      const form = new FormData();
      form.set(key, value);
      const res = await fetch(`/admin/icons/${encodeURIComponent(projectId)}`, { method: "POST", body: form });
      const body = (await res.json().catch(() => ({ error: "That didn't save. Try again." }))) as { icon?: string | null; source?: string | null; error?: string };
      if (!res.ok || body.error) return setError(body.error ?? "That didn't save. Try again.");
      onSaved(body.icon ?? null, body.source ?? null);
      router.refresh();
      if (what === "fetch") await bring(body.icon!, false);
      else {
        onDone();
        toast(what === "save" ? "Icon changed" : "Icon removed", { about: name });
      }
    } catch {
      setError("You're offline. Try again once you're connected.");
    } finally {
      setBusy(null);
    }
  };
  const keep = (next: string | null) => {
    onSaved(next, next ? "uploaded by you" : null);
    onLocal?.(next);
    onDone();
    toast(next ? "Icon changed" : "Icon removed", { about: name });
  };
  const save = () => {
    const canvas = document.createElement("canvas");
    draw(canvas, SAVED, m);
    if (!live) return keep(canvas.toDataURL("image/png"));
    canvas.toBlob((blob) => (blob ? void send("save", "file", blob) : setError("That didn't save. Try again.")), "image/png");
  };

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (m.mode !== "picture" || !m.picture || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y, from] = [e.clientX, e.clientY, m.placed];
    const el = e.currentTarget;
    const on = (p: globalThis.PointerEvent) => move({ x: from.x + (p.clientX - x) / STAGE, y: from.y + (p.clientY - y) / STAGE, zoom: from.zoom });
    const end = () => {
      el.removeEventListener("pointermove", on);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
    };
    el.addEventListener("pointermove", on);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  };
  const nudge = (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (!by || !m.picture) return;
    e.preventDefault();
    move({ x: m.placed.x + by[0]!, y: m.placed.y + by[1]! });
  };
  const letters = m.mode === "letters";
  const has = letters ? m.letters.trim() !== "" : m.picture !== null;

  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        open(e.dataTransfer.files[0]);
      }}
      className="text-[13px]"
    >
      <div className="flex gap-4">
        <div
          role={letters || !m.picture ? undefined : "application"}
          aria-label={letters || !m.picture ? undefined : "Where the picture sits. Arrow keys move it"}
          tabIndex={letters || !m.picture ? undefined : 0}
          onPointerDown={drag}
          onKeyDown={nudge}
          onWheel={(e) => !letters && m.picture && move({ zoom: m.placed.zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06) })}
          className={cn("relative shrink-0 touch-none overflow-hidden rounded-[30px] bg-raised-hover", !letters && m.picture && "cursor-grab active:cursor-grabbing")}
          style={{ width: STAGE, height: STAGE }}
        >
          {/* squares behind what is clear, so a picture with no background shows that it has none */}
          {!letters && m.picture && !m.behind && <span aria-hidden className="absolute inset-0 opacity-40 [background:repeating-conic-gradient(#555_0_25%,#333_0_50%)_0_0/14px_14px]" />}
          <canvas ref={stage} className="relative block size-full" aria-hidden />
          {(over || (!letters && !m.picture)) && <span className="absolute inset-0 grid place-items-center bg-noir/70 px-3 text-center text-[12px] leading-4 text-ink-1">{over ? "Let go to use it" : "Drop a picture here, or paste one"}</span>}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate font-medium text-ink">{name}</p>
          {(source || !src) && <p className="truncate text-[12px] text-faint">{said(source)}</p>}
          <div className="mt-auto flex items-end gap-3" aria-hidden>
            {[28, 16].map((px, i) => (
              <canvas
                key={px}
                ref={(el) => {
                  small.current[i] = el;
                }}
                style={{ width: px, height: px, borderRadius: px / 4 }}
                className="bg-raised-hover"
              />
            ))}
            <span className="text-[12px] leading-4 text-faint">as it looks in lists</span>
          </div>
        </div>
      </div>

      <SwitchTabs label="What it is" className="mt-4 flex gap-1.5" active={m.mode} onChange={(mode) => (edit({ mode }), setChanged(mode === "letters" || changed))} tabs={[{ id: "picture", label: "Picture" }, { id: "letters", label: "Letters" }]} />

      {letters ? (
        <label className="mt-3 flex h-9 items-center gap-3 rounded-lg bg-raised-hover px-3">
          <span className="text-faint">Letters</span>
          <input value={m.letters} onChange={(e) => edit({ letters: [...e.target.value].slice(0, 2).join("") })} className="min-w-0 flex-1 bg-transparent font-semibold text-ink outline-none! max-md:text-[16px]" />
        </label>
      ) : (
        <>
          {m.picture && (
            <label className="mt-3 flex h-9 items-center gap-3">
              <span className="w-10 text-faint">Zoom</span>
              <input type="range" min={0.5} max={4} step={0.01} value={m.placed.zoom} onChange={(e) => move({ zoom: Number(e.target.value) })} className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-ink-4 accent-white" />
              <Button onClick={() => edit({ placed: { zoom: 1, x: 0, y: 0 } })}>Fit it all</Button>
            </label>
          )}
        </>
      )}

      {(letters || m.picture) && (
        <div className="mt-3">
          <p className="mb-2 text-faint">{letters ? "Colour" : "Behind it"}</p>
          <div className="flex flex-wrap gap-[5px]" role="group" aria-label={letters ? "Colour" : "Behind it"}>
            {[...(letters ? [] : [null]), ...(own && !letters ? [own] : []), ...COLOURS.filter((c) => c !== own || letters)].map((c) => {
              const on = (letters ? m.colour : m.behind) === c;
              return (
                <button
                  key={c ?? "none"}
                  type="button"
                  aria-pressed={on}
                  aria-label={c === null ? "Nothing behind it" : c === own && !letters ? `Its own colour, ${c}` : c}
                  title={c === null ? "Nothing" : c === own && !letters ? "Its own colour" : undefined}
                  onClick={() => edit(letters ? { colour: c ?? m.colour } : { behind: c })}
                  className={cn("size-5 rounded-full transition-transform duration-150 hover:scale-110 motion-reduce:transition-none", on && "outline-2 outline-offset-2 outline-ink", c === null && "[background:repeating-conic-gradient(#666_0_25%,#3a3a3a_0_50%)_0_0/8px_8px]")}
                  style={c ? { background: c } : undefined}
                />
              );
            })}
            <label className="relative size-5 cursor-pointer overflow-hidden rounded-full [background:conic-gradient(#ed7338,#f6da75,#86d9a6,#186add,#be185d,#ed7338)]" title="Any colour">
              <span className="sr-only">Any colour</span>
              <input type="color" value={(letters ? m.colour : m.behind) ?? "#000000"} onChange={(e) => edit(letters ? { colour: e.target.value } : { behind: e.target.value })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            </label>
          </div>
        </div>
      )}

      {!letters && live && (
        <form
          className="pf-icon-fetch"
          onSubmit={(e) => {
            e.preventDefault();
            if (site.trim()) void send("fetch", "domain", site);
          }}
        >
          <Field label="Take it from a site" value={site} onChange={setSite} inputMode="text" autoComplete="off" disabled={busy !== null} />
          <Button type="submit" size="md" disabled={busy !== null || !site.trim()}>
            {busy === "fetch" ? "Fetching" : "Fetch"}
          </Button>
        </form>
      )}

      <div className="mt-4 flex items-center gap-2">
        <Button tone="primary" size="md" onClick={save} disabled={busy !== null || !has || (!changed && !(letters && !src))}>
          {busy === "save" ? "Saving" : "Save"}
        </Button>
        {!letters && (
          <Button size="md" onClick={() => file.current?.click()} disabled={busy !== null}>
            {m.picture ? "Another picture" : "Choose a picture"}
          </Button>
        )}
        {src && (
          <span className="ml-auto">
            <Button size="md" tone="ghost" onClick={() => (live ? void send("remove", "remove", "1") : keep(null))} disabled={busy !== null}>
              {busy === "remove" ? "Removing" : "Remove"}
            </Button>
          </span>
        )}
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,.ico"
          hidden
          onChange={(e) => {
            const picked = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            open(picked);
          }}
        />
      </div>
      {error && (
        <p role="alert" className="mt-3 text-pretty text-[12px] leading-4 text-state-attention">
          {error}
        </p>
      )}
    </div>
  );
}
