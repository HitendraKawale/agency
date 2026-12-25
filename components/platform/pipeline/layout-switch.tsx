"use client";

import { LayoutGroup, MotionConfig, motion } from "motion/react";
import { useId } from "react";
import { Icon } from "@/components/platform/icon";
import { Tip } from "@/components/platform/tooltip";
import { tabSlide } from "@/lib/platform/motion";
import type { Layout } from "@/lib/platform/pipeline";
import { cn } from "@/lib/utils";

const layouts = [
  { id: "list", label: "List" },
  { id: "board", label: "Board" },
] as const;

/** List or Board (V switches). The fill slides to the one you choose, as in the page's tabs. */
export function LayoutSwitch({ layout, onChange }: { layout: Layout; onChange: (layout: Layout) => void }) {
  const group = useId();
  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id={group}>
        <div role="group" aria-label="Layout" className="isolate mr-1 flex flex-none gap-0.5 rounded-md bg-ground p-0.5">
          {layouts.map(({ id, label }) => (
            <Tip key={id} label={label} keys={["V"]}>
              <button
                type="button"
                aria-label={label}
                aria-pressed={layout === id}
                className={cn("relative flex h-6 w-8 items-center justify-center rounded-sm", layout === id ? "text-ink" : "text-ink-3 hover:text-ink-2")}
                onClick={(e) => {
                  // a mouse click leaves the keyboard to the page
                  if (e.detail > 0) e.currentTarget.blur();
                  onChange(id);
                }}
              >
                {layout === id && <motion.span layoutId="layout" layoutDependency={layout} className="absolute inset-0 -z-1 rounded-sm bg-raised-hover" transition={tabSlide} />}
                <Icon name={id} />
              </button>
            </Tip>
          ))}
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
