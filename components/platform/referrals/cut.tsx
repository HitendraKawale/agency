"use client";

import { useEffect, useRef, useState } from "react";

const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)));

/**
 * A cut in percent: − and + go by fives, and any whole number can be typed. `onChange` is called once the presses stop, so
 * going from 20 to 35 is one change.
 */
export function CutField({ value, label, onChange, disabled, now = false }: { value: number; label: string; onChange: (pct: number) => void; disabled?: boolean; /** say each press at once, in a form that saves it later */ now?: boolean }) {
  const [typed, setTyped] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<number | null>(null);
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const n = pending.current;
    pending.current = null;
    setTyped(null);
    if (n !== null && n !== value) change.current(n);
  };
  const put = (text: string, wait: number) => {
    setTyped(text);
    pending.current = text === "" ? null : clamp(Number(text));
    if (now && pending.current !== null) change.current(pending.current);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, wait);
  };
  // leaving the page mid-press still saves it
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current !== null) change.current(pending.current);
    },
    [],
  );
  const shown = typed ?? String(value);
  const step = (by: number) => {
    const at = pending.current ?? value;
    put(String(clamp(by > 0 ? Math.floor(at / 5) * 5 + 5 : Math.ceil(at / 5) * 5 - 5)), 600);
  };
  return (
    <span className="pf-cut">
      <button type="button" tabIndex={-1} aria-label={`Lower ${label}`} disabled={disabled || Number(shown) <= 0} onClick={() => step(-1)}>
        −
      </button>
      <label>
        <input
          inputMode="numeric"
          aria-label={`${label}, percent`}
          disabled={disabled}
          value={shown}
          size={3}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => put(e.target.value.replace(/\D/g, "").slice(0, 3), 1500)}
          onBlur={flush}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              flush();
            } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              put(String(clamp((pending.current ?? value) + (e.key === "ArrowUp" ? 1 : -1))), 600);
            }
          }}
        />
        %
      </label>
      <button type="button" tabIndex={-1} aria-label={`Raise ${label}`} disabled={disabled || Number(shown) >= 100} onClick={() => step(1)}>
        +
      </button>
    </span>
  );
}
