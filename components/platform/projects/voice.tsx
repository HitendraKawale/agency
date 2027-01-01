"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { Piece } from "@/lib/platform/desk";
import { Glyph, glyphs } from "./glyph";

/** how many bars a voice note is drawn with, and how long one can be */
const BARS = 44;
const MOST = 180;
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** The loudest moment in each of `n` even parts. */
function shape(levels: readonly number[], n: number): number[] {
  const top = Math.max(0.05, ...levels);
  return Array.from({ length: n }, (_, i) => {
    const part = levels.slice(Math.floor((i * levels.length) / n), Math.max(Math.floor((i * levels.length) / n) + 1, Math.floor(((i + 1) * levels.length) / n)));
    return Math.round((Math.max(0, ...part) / top) * 100) / 100;
  });
}

const asUrl = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result));
    r.onerror = fail;
    r.readAsDataURL(blob);
  });

type Live = { levels: number[]; seconds: number };
type Session = { stop: () => void; drop: () => void };

/** Records from the microphone. `live` is what it hears while it records, and null when it doesn't. */
export function useRecorder(onDone: (piece: Piece) => void) {
  const [live, setLive] = useState<Live | null>(null);
  const [refused, setRefused] = useState(false);
  const session = useRef<Session | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => () => session.current?.drop(), []);

  const start = useCallback(async () => {
    if (session.current) return;
    // pressed twice while the browser is still asking
    session.current = { stop: () => {}, drop: () => {} };
    setRefused(false);
    const stream = await navigator.mediaDevices?.getUserMedia({ audio: true }).catch(() => null);
    if (!stream) {
      session.current = null;
      return setRefused(true);
    }
    const sound = new AudioContext();
    const ear = sound.createAnalyser();
    ear.fftSize = 512;
    sound.createMediaStreamSource(stream).connect(ear);
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    const levels: number[] = [];
    const wave = new Uint8Array(ear.fftSize);
    const from = performance.now();
    let keep = true;
    recorder.ondataavailable = (e) => parts.push(e.data);
    const tick = window.setInterval(() => {
      ear.getByteTimeDomainData(wave);
      levels.push(Math.min(1, Math.sqrt(wave.reduce((n, v) => n + ((v - 128) / 128) ** 2, 0) / wave.length) * 3.2));
      const seconds = (performance.now() - from) / 1000;
      setLive({ levels: levels.slice(-BARS), seconds });
      if (seconds >= MOST) session.current?.stop();
    }, 80);
    const end = (k: boolean) => {
      keep = k;
      if (recorder.state !== "inactive") recorder.stop();
    };
    recorder.onstop = () => {
      window.clearInterval(tick);
      stream.getTracks().forEach((t) => t.stop());
      void sound.close();
      session.current = null;
      setLive(null);
      const seconds = (performance.now() - from) / 1000;
      if (!keep || seconds < 0.5) return;
      void asUrl(new Blob(parts, { type: recorder.mimeType })).then((src) => done.current({ id: crypto.randomUUID(), name: "Voice note", kind: "voice", src, seconds: Math.round(seconds), peaks: shape(levels, BARS) }));
    };
    session.current = { stop: () => end(true), drop: () => end(false) };
    recorder.start();
    setLive({ levels: [], seconds: 0 });
  }, []);
  return { live, refused, start, stop: () => session.current?.stop(), drop: () => session.current?.drop() };
}

/** What the microphone hears, newest on the right. */
export function Hearing({ live }: { live: Live }) {
  const levels = [...Array.from({ length: BARS - live.levels.length }, () => 0), ...live.levels];
  return (
    <span className="flex h-8 min-w-0 flex-1 items-center gap-3" role="status" aria-label="Recording">
      <span className="flex h-full min-w-0 flex-1 items-center justify-end gap-[3px] overflow-hidden" aria-hidden>
        {levels.map((v, i) => (
          <span key={i} className="w-[3px] shrink-0 rounded-full bg-ink" style={{ height: `${Math.max(8, v * 100)}%`, opacity: 0.35 + (i / BARS) * 0.65 }} />
        ))}
      </span>
      <span className="text-[13px] tabular-nums text-ink">{clock(live.seconds)}</span>
    </span>
  );
}

let playing: HTMLAudioElement | null = null;

/** A voice note: its shape, which fills as it plays. Press anywhere on it to go there. */
export function VoiceNote({ piece }: { piece: Piece }) {
  const sound = useRef<HTMLAudioElement>(null);
  const [at, setAt] = useState(0);
  const [on, setOn] = useState(false);
  const length = piece.seconds ?? 1;
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    const step = () => {
      setAt((sound.current?.currentTime ?? 0) / length);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [on, length]);
  const toggle = () => {
    const a = sound.current;
    if (!a) return;
    if (!a.paused) return a.pause();
    playing?.pause();
    playing = a;
    void a.play();
  };
  return (
    <span className="flex h-11 w-full max-w-[320px] items-center gap-3 rounded-xl bg-raised pl-1.5 pr-3.5">
      <button type="button" onClick={toggle} disabled={!piece.src} aria-label={on ? "Pause the voice note" : `Play the voice note, ${clock(length)}`} className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-noir transition-transform duration-150 active:scale-95 disabled:opacity-40">
        <Glyph d={on ? glyphs.pause : glyphs.play} size={13} />
      </button>
      <span
        className="flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-[2px]"
        aria-hidden
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const to = (e.clientX - box.left) / box.width;
          if (sound.current) sound.current.currentTime = to * length;
          setAt(to);
        }}
      >
        {(piece.peaks ?? []).map((v, i) => (
          <span key={i} className={cn("flex-1 rounded-full", (i + 0.5) / BARS <= at ? "bg-ink" : "bg-ink-4")} style={{ height: `${Math.max(12, v * 100)}%` }} />
        ))}
      </span>
      <span className="text-[12px] tabular-nums text-faint">{clock(on || at > 0 ? Math.min(length, at * length) : length)}</span>
      <audio ref={sound} src={piece.src} preload="auto" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => setAt(0)} />
    </span>
  );
}
