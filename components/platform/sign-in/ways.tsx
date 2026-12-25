// The ways to sign in, in big type: the first question on /sign-in. One is always picked, white and with the Return key
// beside it; the pointer, Tab and the arrow keys move the pick, and pressing takes it.
import { CornerDownLeft } from "lucide-react";
import { useRef, type KeyboardEvent } from "react";
import { answerType, Key } from "@/components/ui/lines";
import { cn } from "@/lib/utils";
import type { Way } from "./remembered";

/** GitHub's mark and the passkey symbol are Primer Octicons' (MIT); the envelope is drawn to their weight. */
const ways: Record<Way, { label: string; mark: string[]; /** white from the first paint, before React knows which is picked (`beforePaint`) */ lit: string; key: string }> = {
  email: {
    label: "Email me a code",
    mark: ["M1.75 3h20.5C23.22 3 24 3.78 24 4.75v.6l-12 7.35L0 5.35v-.6C0 3.78.78 3 1.75 3Z", "M0 7.1v11.65c0 .97.78 1.75 1.75 1.75h20.5c.97 0 1.75-.78 1.75-1.75V7.1l-11.2 6.87a1.53 1.53 0 0 1-1.6 0Z"],
    lit: "group-data-[way=email]/si:text-ink",
    key: "group-data-[way=email]/si:opacity-100",
  },
  passkey: {
    label: "Use a passkey",
    mark: [
      "M9.496 2a5.25 5.25 0 0 0-2.519 9.857A9.006 9.006 0 0 0 .5 20.228a.751.751 0 0 0 .728.772h5.257c3.338.001 6.677.002 10.015 0a.5.5 0 0 0 .5-.5v-4.669a.95.95 0 0 0-.171-.551 9.02 9.02 0 0 0-4.814-3.423A5.25 5.25 0 0 0 9.496 2Z",
      "M23.625 10.313c0 1.31-.672 2.464-1.691 3.134a.398.398 0 0 0-.184.33v.886a.372.372 0 0 1-.11.265l-.534.534a.188.188 0 0 0 0 .265l.534.534c.071.07.11.166.11.265v.347a.374.374 0 0 1-.11.265l-.534.534a.188.188 0 0 0 0 .265l.534.534a.37.37 0 0 1 .11.265v.431a.379.379 0 0 1-.097.253l-1.2 1.319a.781.781 0 0 1-1.156 0l-1.2-1.319a.379.379 0 0 1-.097-.253v-5.39a.398.398 0 0 0-.184-.33 3.75 3.75 0 1 1 5.809-3.134ZM21 9.75a1.125 1.125 0 1 0-2.25 0 1.125 1.125 0 0 0 2.25 0Z",
    ],
    lit: "group-data-[way=passkey]/si:text-ink",
    key: "group-data-[way=passkey]/si:opacity-100",
  },
  github: {
    label: "Use GitHub",
    mark: [
      "M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188.5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943",
    ],
    lit: "group-data-[way=github]/si:text-ink",
    key: "group-data-[way=github]/si:opacity-100",
  },
};

type Props = {
  offered: Way[];
  picked: Way;
  /** under way: nothing else can be taken */
  busy: Way | null;
  /** the question has been answered: only what was picked stays */
  passed: boolean;
  onPick: (way: Way) => void;
  onTake: (way: Way) => void;
};

export function Ways({ offered, picked, busy, passed, onPick, onTake }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const arrows = (e: KeyboardEvent) => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step || busy) return;
    e.preventDefault();
    const to = offered[(offered.indexOf(picked) + step + offered.length) % offered.length];
    list.current?.querySelector<HTMLElement>(`[data-take="${to}"]`)?.focus();
  };
  const row = (way: Way) => {
    const { label, mark, lit, key } = ways[way];
    return (
      <button
        key={way}
        type="button"
        data-take={way}
        data-focus={way === picked ? "" : undefined}
        aria-describedby="si-note"
        aria-disabled={busy !== null}
        // a move, not an enter: the page moving under a resting mouse picks nothing
        onPointerMove={(e) => e.pointerType === "mouse" && way !== picked && !busy && e.currentTarget.focus({ preventScroll: true })}
        onFocus={() => !busy && onPick(way)}
        onClick={() => !busy && onTake(way)}
        className={cn(answerType, "flex h-[1.3em] max-w-full cursor-pointer items-center gap-[0.32em] text-left whitespace-nowrap text-ink-3 outline-none! transition-[color,opacity] duration-250 ease-expo active:opacity-70 aria-disabled:cursor-default forced-colors:focus-visible:outline!", lit, passed && way !== picked && "opacity-0", busy && busy !== way && "opacity-40")}
      >
        <svg viewBox="0 0 24 24" aria-hidden fill="currentColor" className="size-[0.66em] shrink-0">
          {mark.map((d) => (
            <path key={d} d={d} fillRule="evenodd" />
          ))}
        </svg>
        {label}
        <span aria-hidden className={cn("flex text-[16px] tracking-normal opacity-0 transition-opacity duration-250 max-[760px]:hidden", !busy && !passed && key)}>
          <Key icon={CornerDownLeft} label="Return" />
        </span>
      </button>
    );
  };
  // once passed the line is only as tall as what was picked; email is first, so it doesn't move, and the others fade where they are
  const [first, ...rest] = offered;
  return (
    <div ref={list} role="group" aria-labelledby="si-ways" onKeyDown={arrows} className="mt-5">
      {first && row(first)}
      <div className={cn(passed && "h-0")}>{rest.map(row)}</div>
    </div>
  );
}
