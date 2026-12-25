"use client";

import { formatRupees } from "@/lib/platform/format";
import { useHydrated } from "@/lib/platform/use-hydrated";
import { vars } from "@/lib/utils";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** A rupee total whose digits roll when it changes. */
export const Amount = ({ paise }: { paise: number }) => <Roll text={formatRupees(paise)} />;

/**
 * A figure whose digits roll when it changes (micro.rollingTotal, 160ms). Each digit is a strip of
 * 0 to 9 that slides to its value, so only a transform moves. The strips stay still until the page has
 * mounted, so a list never animates in. Screen readers get the figure once, as text.
 */
export function Roll({ text }: { text: string }) {
  const mounted = useHydrated();

  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="pf-roll" data-pf="Amount" data-still={mounted ? undefined : ""}>
        {[...text].map((ch, i) => {
          const d = ch >= "0" && ch <= "9" ? Number(ch) : null;
          // keyed from the right, so a longer or shorter figure keeps its low digits in place
          const key = text.length - i;
          return d === null ? (
            <span key={key}>{ch}</span>
          ) : (
            <span key={key} className="pf-roll-d">
              <span className="pf-roll-s" style={vars({ "--d": d })}>
                {DIGITS.map((n) => (
                  <span key={n}>{n}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </>
  );
}
