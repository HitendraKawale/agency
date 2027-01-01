"use client";

// The client's side of a project: the same sections as the crew's, in the same place, told to them. On a wide screen the
// sections are the sidebar; on a phone they are a bar under the thumb, with the rest in a sheet that grows out of More.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGroup, MotionConfig, motion } from "motion/react";
import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AccessProvider } from "@/components/platform/access";
import { paths, ProjectNav, sectionAt } from "@/components/platform/admin/project-nav";
import { UserRow } from "@/components/platform/admin/sidebar";
import { Button } from "@/components/platform/button";
import { MorphSheet } from "@/components/platform/morph-sheet";
import { ProjectIcon } from "@/components/platform/primitives";
import { Glyph, glyphs } from "@/components/platform/projects/glyph";
import { ProjectProvider, useProject, type Given } from "@/components/platform/projects/project-provider";
import { Toaster } from "@/components/platform/toast";
import { TooltipGroup } from "@/components/platform/tooltip";
import { EXPO } from "@/lib/motion/gsap";
import { firstName } from "@/lib/platform/format";
import { sections, type SectionId } from "@/lib/platform/project";
import { cn } from "@/lib/utils";

export function ClientShell({ children, ...given }: Omit<Given, "side"> & { children: ReactNode }) {
  return (
    // a client sees their own prices, and changes nothing of ours
    <AccessProvider role="member" can={["money"]}>
      <TooltipGroup>
        <ProjectProvider {...given} side="client">
          <Shell>{children}</Shell>
        </ProjectProvider>
        <Toaster />
      </TooltipGroup>
    </AccessProvider>
  );
}

const onBar: SectionId[] = ["overview", "activity", "calendar", "money"];

function Shell({ children }: { children: ReactNode }) {
  const { row, them, turns, lead, write, live } = useProject();
  const section = sectionAt(usePathname());
  const user = { name: firstName(them.name), initials: them.initials };
  const waiting = turns.length || undefined;
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.45, ease: EXPO }}>
      <div className="flex h-dvh max-md:[--bar:72px]">
        <aside className="flex w-60 shrink-0 flex-col max-md:hidden" aria-label="Sidebar">
          <div className="mt-2 flex h-12 shrink-0 items-center px-6">
            {/* eslint-disable-next-line @next/next/no-img-element -- our own wordmark */}
            <img src="/platform/wordmark.svg" alt="Blank" className="h-3.5 w-auto" />
          </div>
          <nav aria-label="Your project" className="isolate mt-3.5 flex flex-1 flex-col px-4">
            <LayoutGroup id="desk">
              <ProjectNav id={row.id} side="client" waiting={waiting} />
            </LayoutGroup>
            <div className="mt-auto pb-4">
              <UserRow user={user} />
            </div>
          </nav>
        </aside>
        <main className="pf-main">
          <section className="pf-page" data-noir aria-label={row.name}>
            <header className="pf-head max-md:pl-4!">
              <span className="flex min-w-0 items-center gap-2 text-[15px] font-semibold text-ink">
                <ProjectIcon src={row.favicon} />
                <span className="truncate">{row.name}</span>
              </span>
              <span className="pf-grow" />
              {!live && <Button size="md" onClick={() => write({ title: `Write to ${lead?.name ?? "us"}`, placeholder: "Tell us something, or ask" })}>{`Write to ${lead?.name ?? "us"}`}</Button>}
            </header>
            {children}
          </section>
        </main>
        <Bar section={section} waiting={waiting} user={user} />
      </div>
    </MotionConfig>
  );
}

function Bar({ section, waiting, user }: { section: SectionId; waiting?: number; user: { name: string; initials: string } }) {
  const { row, href } = useProject();
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const origin = useCallback(() => more.current, []);
  const item = (on: boolean) => cn("relative flex h-12 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-150", on ? "text-ink" : "text-faint");
  const fill = <motion.span layoutId="bar" className="absolute inset-0 -z-10 rounded-full bg-[#2b2b2b]" />;
  return (
    <>
      <nav aria-label="Your project" style={{ "--w": "min(400px, calc(100vw - 16px))" } as CSSProperties} className="desk-bar fixed bottom-[max(8px,env(safe-area-inset-bottom))] left-1/2 isolate z-20 grid w-(--w) -translate-x-1/2 grid-cols-5 rounded-full bg-[#161616]/95 p-1 backdrop-blur-md md:hidden">
        <LayoutGroup id="bar">
          {onBar.map((id) => (
            <Link key={id} href={href(id)} aria-current={id === section ? "page" : undefined} className={item(id === section)}>
              {id === section && fill}
              <Glyph d={paths[id]} size={18} />
              {id === "overview" ? "Home" : sections.find((s) => s.id === id)!.label}
              {id === "overview" && waiting && (
                <span className="absolute left-1/2 top-1 ml-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-[10px] font-semibold tabular-nums text-noir" aria-label={`${waiting} waiting on you`}>
                  {waiting}
                </span>
              )}
            </Link>
          ))}
          <button ref={more} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={item(!onBar.includes(section))}>
            {!onBar.includes(section) && fill}
            <Glyph d={glyphs.more} size={18} />
            {onBar.includes(section) ? "More" : sections.find((s) => s.id === section)!.label}
          </button>
        </LayoutGroup>
      </nav>
      <MorphSheet open={open} onClose={close} origin={origin} label="Your project" className="pf-morph-nav">
        <LayoutGroup id="desk-sheet">
          <ProjectNav id={row.id} side="client" waiting={waiting} onNavigate={close} />
        </LayoutGroup>
        <div className="mt-3">
          <UserRow user={user} />
        </div>
      </MorphSheet>
    </>
  );
}
