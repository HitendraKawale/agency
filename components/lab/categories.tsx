"use client";

// The Lab's categories, after Showcase's block (components/showcase/index.tsx): the grey "Categories"
// label over the registry groups by their short names, at 24/24 and 16/20 on a phone (Showcase's
// 38/36 ran to seven lines), the picked one white and the rest grey. Showcase dims the projects
// outside a category in place; the Lab has a few hundred clips in long sections, so picking a group
// shows only that section, and picking it again shows them all. The sections stay server rendered:
// this wraps them and hides the others with one style rule keyed on their data-lab-group.
import { useState, type ReactNode } from "react";
import s from "@/components/showcase/showcase.module.css";
import { cn } from "@/lib/utils";

export function LabCategories({ groups, children }: { groups: { id: string; label: string }[]; children: ReactNode }) {
  const [picked, setPicked] = useState<string | null>(null);

  return (
    <>
      <section className="grid-12 font-semibold" aria-label="Categories">
        <div className="group col-start-7 col-end-13 max-lg:col-span-full" data-picked={picked ? "" : undefined}>
          <p className={cn(s.h3, "mb-2 text-ink-3")}>Categories</p>
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            {groups.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  className="tube text-left text-[24px]/[24px] tracking-[-0.72px] text-ink-1 transition-colors duration-300 group-data-picked:not-aria-pressed:text-ink-3 max-sm:text-[16px]/[20px] max-sm:tracking-[-0.32px]"
                  aria-pressed={picked === g.id}
                  onClick={() => setPicked((p) => (p === g.id ? null : g.id))}
                >
                  {g.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
      {picked && <style>{`[data-lab-group]:not([data-lab-group="${picked.replace(/["\\]/g, "\\$&")}"]){display:none}`}</style>}
      {children}
    </>
  );
}
