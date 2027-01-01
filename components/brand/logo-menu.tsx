"use client";

// The nav's wordmark. A click goes home; a right-click, or Shift and a click (or Shift and Enter), opens
// the brand menu under it, as Vercel's logo does on a right-click. The heat on hover is HeatMark's own.
import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useRef, useState, type ComponentProps } from "react";
import { HeatMark } from "@/components/ui/heat-mark";
import { libraries, svgOf, zipOf, type Mark } from "@/content/brand";
import { CopyIcon, DownloadIcon, useCopy } from "./actions";

const [blank] = libraries;
const row =
  "group/take flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 outline-none transition-colors duration-100 data-highlighted:bg-raised-hover data-highlighted:text-ink";

function CopyMark({ mark, label, height }: { mark: Mark; label: string; height: number }) {
  const { copy, done, failed } = useCopy();
  return (
    // currentColor, so the pasted mark takes the colour of whatever it lands in
    <Menu.Item
      closeOnClick={false}
      onClick={() => void copy(svgOf(mark, "currentColor"))}
      className="flex cursor-pointer flex-col gap-2 rounded-lg p-2 outline-none transition-colors duration-100 data-highlighted:bg-raised-hover data-highlighted:text-ink"
    >
      <span className="grid h-[72px] place-items-center rounded-md bg-noir text-ink">
        <svg viewBox={`0 0 ${mark.width} ${mark.height}`} style={{ height }} fill="currentColor" aria-hidden>
          <path fillRule="evenodd" d={mark.path} />
        </svg>
      </span>
      <span className="flex items-center gap-1.5 px-0.5" aria-live="polite">
        <CopyIcon done={done} />
        {done ? "Copied" : failed ? "Couldn't copy" : label}
      </span>
    </Menu.Item>
  );
}

export function LogoMenu(props: ComponentProps<typeof HeatMark>) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLAnchorElement | null>(null);
  const show = (el: HTMLAnchorElement) => {
    anchor.current = el;
    setOpen(true);
  };
  const [wordmark, bi] = blank?.marks ?? [];
  if (!blank || !wordmark || !bi) return <HeatMark {...props} />;
  return (
    <>
      <HeatMark
        {...props}
        aria-haspopup="menu"
        aria-expanded={open}
        onContextMenu={(e) => {
          e.preventDefault();
          show(e.currentTarget);
        }}
        onClick={(e) => {
          if (!e.shiftKey) return;
          e.preventDefault();
          show(e.currentTarget);
        }}
      />
      <Menu.Root open={open} onOpenChange={setOpen} modal={false}>
        <Menu.Portal>
          <Menu.Positioner anchor={anchor} side="bottom" align="start" sideOffset={12} alignOffset={-8} collisionPadding={8} className="z-50">
            <Menu.Popup
              finalFocus={anchor}
              aria-label="Brand files"
              className="w-[328px] max-w-[calc(100vw-16px)] origin-top-left rounded-xl bg-overlay p-1.5 font-sans text-sm font-medium tracking-[-0.01em] text-ink-1 outline-none transition-[opacity,scale] duration-150 ease-out data-ending-style:opacity-0 data-ending-style:duration-100 data-starting-style:scale-[0.97] data-starting-style:opacity-0 motion-reduce:scale-100!"
            >
              <div className="mb-1.5 grid grid-cols-2">
                <CopyMark mark={wordmark} label="Copy wordmark" height={20} />
                <CopyMark mark={bi} label="Copy BI mark" height={24} />
              </div>
              <Menu.Item className={row} render={<a href={zipOf(blank.id)} download />}>
                <DownloadIcon />
                Download brand files
              </Menu.Item>
              <Menu.Item className={row} render={<Link href="/brand" />}>
                <svg viewBox="0 0 16 16" aria-hidden className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.5}>
                  <rect x="2.75" y="2.75" width="10.5" height="4.5" rx="1" />
                  <rect x="2.75" y="9.25" width="4.5" height="4" rx="1" />
                  <rect x="9.25" y="9.25" width="4" height="4" rx="1" />
                </svg>
                Open the brand library
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </>
  );
}
