import { useSyncExternalStore } from "react";

const calm = "(prefers-reduced-motion: reduce)";
/** Whether motion is turned down. False on the server and while hydrating, so both draw the same page (Motion's own hook doesn't). */
export const useStill = () =>
  useSyncExternalStore(
    (changed) => {
      const q = matchMedia(calm);
      q.addEventListener("change", changed);
      return () => q.removeEventListener("change", changed);
    },
    () => matchMedia(calm).matches,
    () => false,
  );
