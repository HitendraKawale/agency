"use client";

// The sidebar while you are inside a project, as Vercel does it: the pages give way to this project's own sections, and
// the first row goes back to all of them. A number opens a section from anywhere in the project.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Tip } from "@/components/platform/tooltip";
import { useKey } from "@/components/platform/use-key";
import type { Side } from "@/lib/platform/desk";
import { sectionHref, sections, type SectionId } from "@/lib/platform/project";
import { Glyph, glyphs } from "../projects/glyph";
import { RowBody } from "./sidebar";

/** The project a path is inside, if it is in one. */
export const projectAt = (path: string): string | null => /^\/admin\/projects\/([^/]+)/.exec(path)?.[1] ?? null;
/** The section a path is, on the crew's side (/admin/projects/<id>/money) or the client's (/c/<id>/money). */
export const sectionAt = (path: string): SectionId => {
  const at = path.split("/").at(path.startsWith("/c/") ? 3 : 4);
  // a document is listed with the files
  return at === "docs" ? "files" : (sections.find((s) => s.id === at)?.id ?? "overview");
};

export const paths: Record<SectionId, string> = {
  overview: "M120,56v48a16,16,0,0,1-16,16H56a16,16,0,0,1-16-16V56A16,16,0,0,1,56,40h48A16,16,0,0,1,120,56Zm80-16H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,200,40Zm-96,96H56a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,104,136Zm96,0H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,200,136Z",
  contract: "M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM160,176H96a8,8,0,0,1,0-16h64a8,8,0,0,1,0,16Zm0-32H96a8,8,0,0,1,0-16h64a8,8,0,0,1,0,16Zm-8-56V44l44,44Z",
  activity: "M232,64a32,32,0,1,0-40,31v17a8,8,0,0,1-8,8H96a23.84,23.84,0,0,0-8,1.38V95a32,32,0,1,0-16,0v66a32,32,0,1,0,16,0V144a8,8,0,0,1,8-8h88a24,24,0,0,0,24-24V95A32.06,32.06,0,0,0,232,64ZM64,64A16,16,0,1,1,80,80,16,16,0,0,1,64,64ZM96,192a16,16,0,1,1-16-16A16,16,0,0,1,96,192Z",
  calendar: "M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM84,184a12,12,0,1,1,12-12A12,12,0,0,1,84,184Zm44,0a12,12,0,1,1,12-12A12,12,0,0,1,128,184Zm0-40a12,12,0,1,1,12-12A12,12,0,0,1,128,144Zm44,40a12,12,0,1,1,12-12A12,12,0,0,1,172,184Zm0-40a12,12,0,1,1,12-12A12,12,0,0,1,172,144Zm36-64H48V48H72v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24Z",
  money: "M184,89.57V84c0-25.08-37.83-44-88-44S8,58.92,8,84v40c0,20.89,26.25,37.49,64,42.46V172c0,25.08,37.83,44,88,44s88-18.92,88-44V132C248,111.3,222.58,94.68,184,89.57ZM56,146.87C36.41,141.4,24,132.39,24,124V109.93c8.16,5.78,19.09,10.44,32,13.57Zm80-23.37c12.91-3.13,23.84-7.79,32-13.57V124c0,8.39-12.41,17.4-32,22.87Zm-16,71.37C100.41,189.4,88,180.39,88,172v-4.17c2.63.1,5.29.17,8,.17,3.88,0,7.67-.13,11.39-.35A121.92,121.92,0,0,0,120,171.41Zm0-44.62A163,163,0,0,1,96,152a163,163,0,0,1-24-1.75V126.46A183.74,183.74,0,0,0,96,128a183.74,183.74,0,0,0,24-1.54Zm64,48a165.45,165.45,0,0,1-48,0V174.4a179.48,179.48,0,0,0,24,1.6,183.74,183.74,0,0,0,24-1.54ZM232,172c0,8.39-12.41,17.4-32,22.87V171.5c12.91-3.13,23.84-7.79,32-13.57Z",
  site: glyphs.globe,
  files: glyphs.files,
};

function NavLink({ href, label, active = false, rail, hint, count, onNavigate, children }: { href: string; label: string; active?: boolean; rail: boolean; hint?: string; count?: number; onNavigate?: () => void; children: ReactNode }) {
  return (
    <li>
      <Tip label={label} keys={hint ? [hint] : undefined} side="right" disabled={!rail}>
        <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} aria-label={rail ? label : undefined} className="group/row block py-0.5">
          <RowBody label={label} count={count} active={active} rail={rail}>
            {children}
          </RowBody>
        </Link>
      </Tip>
    </li>
  );
}

/**
 * `side` is whose sidebar it is. `home` is whether the client has a page of all their projects to go back to, and `more` the
 * pages of theirs that aren't sections. `waiting` is how much is theirs to do.
 */
export function ProjectNav({ id, side = "crew", home = false, more = [], waiting, rail = false, only, onNavigate }: { /** the sections there is something in; all of them without it */ only?: readonly SectionId[]; id: string; side?: Side; home?: boolean; more?: { label: string; href: string }[]; waiting?: number; rail?: boolean; onNavigate?: () => void }) {
  const section = sectionAt(usePathname());
  const router = useRouter();
  const shown = sections.filter((s) => !only || only.includes(s.id));
  useKey(sections.map((s) => s.key).join(","), (e) => {
    const s = shown.find((x) => x.key === e.key);
    if (s) router.push(sectionHref(id, s.id, side));
  }, [id, side, router, only]);
  return (
    <>
      {(side === "crew" || home) && (
        <ul className="mb-3">
          <NavLink href={side === "crew" ? "/admin/projects" : "/c"} label={side === "crew" ? "All projects" : "Your projects"} rail={rail} onNavigate={onNavigate}>
            <Glyph d={glyphs.back} />
          </NavLink>
        </ul>
      )}
      <ul>
        {shown.map((s) => (
          <NavLink key={s.id} href={sectionHref(id, s.id, side)} label={side === "client" && s.id === "overview" ? "Home" : s.label} active={s.id === section} rail={rail} hint={s.key} count={s.id === "overview" ? waiting : undefined} onNavigate={onNavigate}>
            <Glyph d={paths[s.id]} />
          </NavLink>
        ))}
      </ul>
      {more.length > 0 && (
        <ul className="mt-3">
          {more.map((m) => (
            <NavLink key={m.href} href={m.href} label={m.label} rail={rail} onNavigate={onNavigate}>
              <Glyph d={glyphs.sheet} />
            </NavLink>
          ))}
        </ul>
      )}
    </>
  );
}
