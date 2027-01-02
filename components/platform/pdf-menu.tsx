"use client";

import { Menu } from "@base-ui/react/menu";
import { useState } from "react";
import type { PdfLook } from "@/lib/proposals/content";
import { cn } from "@/lib/utils";
import { pfPortal } from "./fonts";
import { useViewer } from "./viewer";

const looks: { id: PdfLook; name: string }[] = [
  { id: "colour", name: "Colour" },
  { id: "bw", name: "Black and white" },
];

/**
 * A PDF to see or to download, in the look you pick from two small covers. The client and the crew get the same one.
 * `href` is the PDF's address with its version; nothing is drawn until one of the two is pressed.
 */
export function PdfMenu({ href, name = "Contract", size = "sm", tone = "quiet", align = "end" }: { href: string; /** what it is called once it is open */ name?: string; align?: "start" | "end"; size?: "sm" | "md"; tone?: "primary" | "quiet" }) {
  const [look, setLook] = useState<PdfLook>("colour");
  const show = useViewer();
  const at = `${href}${href.includes("?") ? "&" : "?"}look=${look}`;
  return (
    <Menu.Root>
      <Menu.Trigger className="btn group/pdf" data-pf="Button" data-tone={tone} data-size={size} aria-label="PDF, see or download">
        <span>PDF</span>
        <svg viewBox="0 0 24 24" className="-mr-1 ml-1 size-3.5 fill-none stroke-current stroke-2 transition-transform duration-200 ease-expo group-data-[popup-open]/pdf:rotate-180 motion-reduce:transition-none" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align={align} sideOffset={6} collisionPadding={8} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu w-[264px]">
            <Menu.RadioGroup value={look} onValueChange={(v) => setLook(v as PdfLook)} className="grid grid-cols-2 gap-1.5">
              {looks.map((l) => (
                <Menu.RadioItem key={l.id} value={l.id} closeOnClick={false} className="group/look cursor-default select-none rounded-lg p-2 text-[12px] font-medium text-faint outline-none transition-colors duration-150 data-[highlighted]:text-ink data-[checked]:bg-raised data-[checked]:text-ink">
                  <span className={cn("block aspect-[210/297] overflow-hidden rounded-[4px] p-[7%]", l.id === "bw" ? "bg-white" : "bg-noir")} aria-hidden>
                    <span className="block h-[20%] [mask:url(/platform/wordmark.svg)_top/100%_auto_no-repeat]" style={{ background: l.id === "bw" ? "#000" : "#fff" }} />
                    {/* eslint-disable-next-line @next/next/no-img-element -- a cover this small needs no resizing */}
                    <img src={`/platform/pdf/${l.id}.webp`} alt="" width={96} height={177} className="ml-auto h-[80%] w-[66%] object-cover" />
                  </span>
                  <span className="mt-2 block text-center">{l.name}</span>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
            <span className="mt-1.5 grid">
              <Menu.Item onClick={() => show([{ id: at, name, kind: "pdf", src: at, save: `${at}&save` }])} className="menu-item">
                <span className="grow">See it</span>
              </Menu.Item>
              <Menu.LinkItem closeOnClick href={`${at}&save`} download className="menu-item">
                <span className="grow">Download</span>
              </Menu.LinkItem>
            </span>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
