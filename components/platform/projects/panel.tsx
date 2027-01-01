import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import "./projects.css";

/** One part of a project on its Overview: its name, which opens the whole of it, and a look inside. */
export function Panel({ title, href, note, className, children }: { title: string; href?: string; note?: ReactNode; className?: string; children: ReactNode }) {
  const name = (
    <>
      {title}
      {note !== undefined && note !== null && note !== false && <span className="font-normal text-faint">{note}</span>}
    </>
  );
  return (
    <section className={cn("@container flex min-w-0 flex-col rounded-2xl bg-overlay p-4", className)} aria-label={title}>
      <h2 className="mb-3 text-[13px] font-medium text-ink">
        {href ? (
          <Link href={href} className="group/panel -mx-2 -my-1 flex items-center gap-2 rounded-md px-2 py-1">
            {name}
            <svg viewBox="0 0 24 24" className="ml-auto size-3.5 fill-none stroke-faint stroke-2 transition-transform duration-200 ease-expo group-hover/panel:translate-x-0.5 group-hover/panel:stroke-ink motion-reduce:transition-none" aria-hidden>
              <path d="m9 6 6 6-6 6" />
            </svg>
          </Link>
        ) : (
          <span className="flex items-center gap-2 py-px">{name}</span>
        )}
      </h2>
      {children}
    </section>
  );
}

/** A project's page: one column, as wide as it reads well. */
export function Body({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-after tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none!">
      <div className={cn("mx-auto max-w-[1240px] px-6 pb-[calc(80px+var(--bar,0px))] pt-4 max-md:px-4", className)}>{children}</div>
    </div>
  );
}

export function None({ children }: { children: ReactNode }) {
  return <p className="text-[13px] text-faint">{children}</p>;
}
