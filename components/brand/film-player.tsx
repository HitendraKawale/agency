"use client";

// A looping film on the Brand page. Its poster is a lazy image; the film starts to load a screen before it
// arrives and plays only while it is on screen. With reduced motion it waits, with the browser's controls.
import { useEffect, useRef } from "react";
import type { Film } from "@/content/brand";

export function FilmPlayer({ film, eager = false }: { film: Film; eager?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      v.controls = true;
      return;
    }
    const near = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        near.disconnect();
        v.preload = "auto";
      },
      { rootMargin: "100% 0px" },
    );
    const seen = new IntersectionObserver(([e]) => (e?.isIntersecting ? void v.play().catch(() => {}) : v.pause()), { threshold: 0.2 });
    near.observe(v);
    seen.observe(v);
    return () => {
      near.disconnect();
      seen.disconnect();
    };
  }, []);
  return (
    <div className="relative overflow-hidden rounded-md bg-ground" style={{ aspectRatio: film.aspect }}>
      {/* sized WebP already, so the image optimizer has nothing to add */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={film.poster} alt="" loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" className="absolute inset-0 size-full object-cover" />
      <video
        ref={ref}
        src={film.web ?? film.src}
        muted
        loop
        playsInline
        preload="none"
        aria-label={film.name}
        onPlaying={(e) => (e.currentTarget.dataset.on = "")}
        className="absolute inset-0 size-full object-cover opacity-0 data-on:opacity-100 motion-reduce:opacity-100"
      />
    </div>
  );
}
