"use client";

// The end of someone's first visit: a hand in a suit comes out of the page's black and waits, the line writes itself under
// it, and clicking the hand (or Enter, or Shake hands) plays the shake: their own hand comes in with a white cuff, the two
// clasp and shake twice. Two clips rendered in Blender (public/platform/welcome, CREDITS.md there); their black is exactly
// the page's, so the hand has no edge. The first clip loops its last stretch, where the hand only breathes, until they act:
// checked every frame, since `timeupdate` comes only about four times a second. With motion turned down, or a video that
// can't play, the still stands in and Shake hands goes straight on.
import { CornerDownLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Key } from "@/components/ui/lines";
import { useStill } from "@/components/ui/use-still";
import { cn } from "@/lib/utils";
import { useWritten, Way } from "./room";

export const LINE = "Pleasure working with you, may the bridge we build withstand the tides of time.";
const CLIP = "/platform/welcome";
/** where the hand has stopped and only breathes, in seconds of the first clip; it loops between these until they shake */
const SETTLED = 2.0;
const LOOP_END = 3.45;
/** when the line starts, once the hand is nearly there */
const SPEAK = 1.5;

/** Fetch both clips ahead, while the card is being picked. */
export function warmHandshake() {
  for (const clip of ["reach", "shake"]) {
    if (document.querySelector(`link[data-clip="${clip}"]`)) continue;
    const link = Object.assign(document.createElement("link"), { rel: "preload", as: "fetch", href: `${CLIP}/${clip}.mp4` });
    link.dataset.clip = clip;
    document.head.append(link);
  }
}

export type Signature = { name: string; picture: string };

export function Handshake({ signature, onDone }: { signature: Signature; onDone: () => void }) {
  const still = useStill();
  const reach = useRef<HTMLVideoElement>(null);
  const shake = useRef<HTMLVideoElement>(null);
  const [broken, setBroken] = useState(false);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [shaking, setShaking] = useState(false);
  const [gone, setGone] = useState(false);
  const plain = still || broken;
  const line = useWritten(LINE, plain ? 0 : speaking);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  // the first clip: in, then round its last stretch until they shake
  useEffect(() => {
    const v = reach.current;
    if (plain || !v) return;
    let frame = 0;
    const watch = () => {
      if (v.currentTime >= SPEAK) setSpeaking((s) => s ?? 1);
      if (v.currentTime >= LOOP_END) v.currentTime = SETTLED;
      frame = requestAnimationFrame(watch);
    };
    frame = requestAnimationFrame(watch);
    v.play().catch(() => setBroken(true));
    return () => cancelAnimationFrame(frame);
  }, [plain]);

  const left = useRef(false);
  const finish = () => {
    if (left.current) return;
    left.current = true;
    setGone(true);
    setTimeout(() => done.current(), still ? 0 : 520);
  };
  const go = () => {
    if (shaking || left.current) return;
    if (plain) return finish();
    const s = shake.current;
    if (!s) return finish();
    setShaking(true);
    s.currentTime = 0;
    s.play().catch(finish);
  };

  // Enter shakes, wherever the focus is
  const press = useRef(go);
  useEffect(() => {
    press.current = go;
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.isComposing || e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      press.current();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  const video = "absolute inset-0 size-full object-cover";
  return (
    <div className={cn("fixed inset-0 z-20 overflow-hidden bg-noir font-sans text-ink transition-opacity duration-500 motion-reduce:transition-none", gone && "opacity-0")}>
      {plain ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${CLIP}/poster.jpg`} alt="" className={video} />
      ) : (
        <>
          <video ref={reach} className={cn(video, shaking && "invisible")} muted playsInline preload="auto" poster={`${CLIP}/poster.jpg`} onError={() => setBroken(true)} aria-hidden>
            <source src={`${CLIP}/reach.webm`} type="video/webm" />
            <source src={`${CLIP}/reach.mp4`} type="video/mp4" />
          </video>
          <video ref={shake} className={cn(video, !shaking && "invisible")} muted playsInline preload="auto" onEnded={finish} aria-hidden>
            <source src={`${CLIP}/shake.webm`} type="video/webm" />
            <source src={`${CLIP}/shake.mp4`} type="video/mp4" />
          </video>
        </>
      )}
      {/* the hand itself is the button: the whole picture takes the click; Shake hands below is the one in the tab order */}
      <button type="button" tabIndex={-1} onClick={go} aria-hidden className={cn("absolute inset-0 size-full outline-none!", !shaking && "cursor-pointer")} />
      <div className="page pointer-events-none relative pt-[22px] max-[760px]:pt-4">
        <div className="grid-12">
          <p className="s-title">Sign in</p>
        </div>
      </div>
      <div className={cn("pointer-events-none absolute bottom-14 left-[22px] w-[min(640px,calc(100vw-44px))] transition-opacity duration-500 max-[760px]:bottom-8 max-[760px]:left-4 max-[760px]:w-[calc(100vw-32px)]", shaking && "opacity-0")}>
        <p className="text-[clamp(26px,2.8vw,40px)] leading-[1.05] font-semibold tracking-[-0.035em] text-ink">{line.line}</p>
        <div className="mt-6 flex items-center gap-3.5 transition-opacity duration-700" style={{ opacity: line.written ? 1 : 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={signature.picture} alt="" width={44} height={62} className="h-[62px] w-[44px] rounded-[4px] object-cover" />
          <p className="text-[20px] leading-[1.2] tracking-[-0.02em] text-ink-2">~ {signature.name} from Blank</p>
        </div>
        <div className="pointer-events-auto mt-9 flex items-center gap-5 text-[16px] leading-[1.25] tracking-[-0.01em] text-ink-3 transition-opacity duration-700" style={{ opacity: line.written ? 1 : 0 }} inert={!line.written}>
          <Way onClick={go}>Shake hands</Way>
          <span className="flex items-center gap-2.5 max-[760px]:hidden">
            or press <Key icon={CornerDownLeft} label="Return" />
          </span>
        </div>
      </div>
    </div>
  );
}
