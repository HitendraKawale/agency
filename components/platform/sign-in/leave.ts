// How signing in gives way to the app: the last line goes up and blurs as every line before it did, and the black clears.
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { EASE } from "@/components/ui/lines";

/**
 * Called as the page is taken away and the app takes its place, before either is painted. It lays a copy of what was there
 * over the app, then lets it go. It never catches a press, and any press or key hurries it along.
 */
function leave(room: HTMLElement) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const over = document.createElement("div");
  over.setAttribute("aria-hidden", "true");
  over.inert = true;
  over.style.cssText = "position:fixed;inset:0;z-index:2147483000;overflow:hidden;pointer-events:none";
  const ground = over.appendChild(document.createElement("div"));
  ground.style.cssText = "position:absolute;inset:0;background:var(--color-noir)";
  const words = over.appendChild(room.cloneNode(true) as HTMLElement);
  words.style.background = "none";
  words.querySelectorAll("[id], [role], script").forEach((el) => (el.tagName === "SCRIPT" ? el.remove() : (el.removeAttribute("id"), el.removeAttribute("role"))));
  words.removeAttribute("id");
  // inside the platform's root, whose styles it wears
  (document.querySelector(".pf-root") ?? document.body).append(over);
  words.scrollTop = room.scrollTop;

  const playing: Animation[] = [];
  const hurry = () => playing.forEach((a) => a.updatePlaybackRate(5));
  const end = () => {
    over.remove();
    removeEventListener("pointerdown", hurry, true);
    removeEventListener("keydown", hurry, true);
  };
  addEventListener("pointerdown", hurry, true);
  addEventListener("keydown", hurry, true);

  const since = performance.now();
  let [last, smooth] = [since, 0];
  const go = (now: number) => {
    // the app is still being put together: setting off now would lose the start to dropped frames
    smooth = now - last < 34 ? smooth + 1 : 0;
    last = now;
    if (smooth < 2 && now - since < 400) return requestAnimationFrame(go);
    playing.push(
      words.animate(calm ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: "none", filter: "blur(0)" }, { opacity: 0, transform: "translateY(-72px)", filter: "blur(10px)" }], { duration: calm ? 160 : 450, easing: calm ? "ease-out" : EASE, fill: "both" }),
      ground.animate([{ opacity: 1 }, { opacity: 0 }], { duration: calm ? 160 : 450, delay: calm ? 0 : 150, easing: "ease-out", fill: "both" }),
    );
    void Promise.allSettled(playing.map((a) => a.finished)).then(end);
  };
  requestAnimationFrame(go);
}

/** When the page is left with `going` set, it goes this way. */
export function useLeave(room: RefObject<HTMLElement | null>, going: boolean) {
  const leaving = useRef(false);
  useEffect(() => {
    leaving.current = going;
  }, [going]);
  // a layout effect is undone in the same commit that puts the app on the page, while our nodes still have their places
  useLayoutEffect(() => {
    const el = room.current;
    return () => {
      if (leaving.current && el && !document.hidden) leave(el);
    };
  }, [room]);
}
