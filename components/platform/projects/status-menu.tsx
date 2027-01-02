"use client";

import { Menu } from "@base-ui/react/menu";
import { useRef, useState } from "react";
import { pfPortal } from "@/components/platform/fonts";
import { Kbd } from "@/components/platform/primitives";
import { MorphGlyph, StatusGlyph } from "@/components/platform/status-glyph";
import { useKey } from "@/components/platform/use-key";
import { dropOn, whyNot, type Drop } from "@/lib/platform/board";
import { rowGlyph, stepGlyph, stepLabel, steps, stepWord, type PipelineRow } from "@/lib/platform/pipeline";
import { cn } from "@/lib/utils";

/**
 * Where a project stands, and every step it could go to. Picking one does the real thing, as dropping its card on the
 * board does (lib/platform/board.ts); a step it can't take says why, in its place. S opens it and a number picks.
 */
export function StatusMenu({ row, onPick, hotkey = false, quiet = false, plain = false, asked, onAsked, onUpdate }: { /** the step alone, where the last update stands beside it and says how it is going */ plain?: boolean; /** opened from somewhere else */ asked?: boolean; onAsked?: (open: boolean) => void; /** tells the client how it is going */ onUpdate?: () => void; row: PipelineRow; onPick: (drop: Drop) => void; hotkey?: boolean; quiet?: boolean }) {
  const [own, setOwn] = useState(false);
  const open = asked ?? own;
  const setOpen = onAsked ?? setOwn;
  const list = useRef<HTMLDivElement>(null);
  useKey("s", (e) => {
    e.preventDefault();
    setOpen(true);
  }, [setOpen], hotkey);
  const shown = plain ? { ...row, health: undefined } : row;
  const word = plain ? stepWord(row) : row.health === "late" ? "Late" : row.health === "atrisk" ? "At risk" : stepWord(row);
  return (
    <Menu.Root open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        aria-label={`Status: ${word}. Change`}
        onClick={(e) => e.stopPropagation()}
        className={cn("inline-flex h-7 shrink-0 items-center gap-2 rounded-md px-2 text-[13px] font-medium text-ink-1 transition-colors duration-150 hover:bg-raised-hover hover:duration-0 data-[popup-open]:bg-raised-hover", !quiet && "bg-raised")}
      >
        <MorphGlyph state={rowGlyph(shown)} />
        {word}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
          <Menu.Popup
            ref={list}
            className="pf-pop pop pop-menu w-[288px]"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              const item = /^[1-7]$/.test(e.key) && list.current?.querySelector<HTMLElement>(`[data-n="${e.key}"]:not([data-disabled])`);
              if (item) item.click();
            }}
          >
            {steps.map((step, i) => {
              const now = row.step === step;
              const drop = dropOn(row, "step", step);
              const why = !now && !drop ? whyNot(row, "step", step) : null;
              return (
                <Menu.Item key={step} data-n={i + 1} disabled={!now && !drop} onClick={() => drop && onPick(drop)} className={cn("menu-item", why && "h-auto! items-start! py-1.5!")}>
                  <span className={cn("flex", why ? "pt-0.5 opacity-45" : undefined)}>
                    <StatusGlyph state={stepGlyph[step]} />
                  </span>
                  <span className="grow">
                    <span className={cn("block", why ? "text-faint" : "text-ink-1")}>{stepLabel[step]}</span>
                    {why && <span className="mt-0.5 block text-[12px] leading-4 text-faint">{why}</span>}
                  </span>
                  {now ? (
                    <svg viewBox="0 0 24 24" className="size-3.5 fill-none stroke-ink stroke-2" aria-label="Now">
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                  ) : (
                    drop && <Kbd k={String(i + 1)} />
                  )}
                </Menu.Item>
              );
            })}
            {onUpdate && (
              <Menu.Item onClick={onUpdate} className="menu-item mt-2">
                <span className="grow">{row.health ? "Say how it is going now" : "Post an update"}</span>
                <Kbd k="U" />
              </Menu.Item>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
