"use client";

// The heat car, still the standalone three.js page in public/f1 until the new car moves into the
// R3F canvas. `?t=2` on the page URL passes through to freeze the car for screenshots. When the car
// reports ready, the frame gets data-ready (hero.module.css fades it in over the poster) and so
// does <html>, so screenshot scripts can wait on it.
//
// src is in the server HTML, so the browser starts the frame while it parses the page rather than
// after hydration.
//
// An iframe keeps the mouse to itself, so while it is over the car the page would hear nothing and
// the live cursors (components/realtime) would freeze. The frame is ours, so its mouse moves are
// passed up to the page in page coordinates, and so is "/" (open the chat) if the car has focus.
import { useEffect, useRef } from "react";

export function CarFrame({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const frame = ref.current!;
    const t = new URLSearchParams(location.search).get("t");
    if (t) frame.src = `${src}?t=${t}`;
    const poll = window.setInterval(() => {
      const win = frame.contentWindow as (Window & { __ready?: boolean }) | null;
      if (win?.__ready) {
        clearInterval(poll);
        frame.dataset.ready = "";
        document.documentElement.dataset.ready = "true";
      }
    }, 100);
    // pass the frame's mouse and "/" up to the page
    let win: Window | null = null;
    const move = (e: MouseEvent) => {
      const r = frame.getBoundingClientRect(), at = { clientX: r.left + e.clientX, clientY: r.top + e.clientY };
      window.dispatchEvent(new PointerEvent("pointermove", { ...at, pointerType: "mouse" }));
      window.dispatchEvent(new MouseEvent("mousemove", at));
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "/" && !e.metaKey && !e.ctrlKey) window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", cancelable: true }));
    };
    const attach = () => {
      try {
        // A restored tab can hand this frame another frame's last page (the People wall showed up in
        // the hero): browsers restore subframe URLs from session history, not from src. Put it back.
        const want = new URL(frame.getAttribute("src")!, location.href);
        const at = frame.contentWindow?.location;
        if (at && at.href !== "about:blank" && at.pathname !== want.pathname) {
          at.replace(want.href);
          return;
        }
        win = frame.contentWindow;
        win?.addEventListener("mousemove", move, { passive: true });
        win?.addEventListener("keydown", key);
      } catch {
        win = null; // not same-origin after all: nothing to pass up
      }
    };
    frame.addEventListener("load", attach);
    // the frame may have finished loading before hydration got here
    if (frame.contentDocument?.readyState === "complete" && frame.contentWindow?.location.href !== "about:blank") attach();
    return () => {
      clearInterval(poll);
      frame.removeEventListener("load", attach);
      win?.removeEventListener("mousemove", move);
      win?.removeEventListener("keydown", key);
    };
  }, [src]);

  // a distinct name per page, so a restore can't match this frame to another page's frame
  return <iframe ref={ref} src={src} name={src} title={title} scrolling="no" />;
}
