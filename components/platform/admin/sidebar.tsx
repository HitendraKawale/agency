"use client";

// /admin's sidebar. Layout and spacing follow Bakai Tolondu uulu's sidebars and the size guide on his lab page
// (.plannotator/architecture/ui/sidebar-research): 16px sides, 4px between rows, 16px between groups, 8px from a
// group label to its first row, and two columns, icons and labels, that every row lines up on. No borders.
// It sits on the ground, dimmer than the work area (DIRECTION.md, rule 2).
//
// Motion: a row's glyph acts out its meaning once on hover (Bakai's animated icons, components/platform/glyphs);
// the selected row's fill slides to the new row; groups open by height; `[` folds it to a 64px rail (fold.tsx).
// Everything moves on the site's one curve, EXPO.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from "motion/react";
import { useId, useState, type ComponentType, type ReactNode } from "react";
import { signOut } from "@/lib/auth/client";
import { BI } from "@/lib/mark/bi-icon";
import { wordmark } from "@/lib/mark/wordmark";
import { EXPO } from "@/lib/motion/gsap";
import { useFavorites, type Favorite } from "@/lib/platform/favorites";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "@/components/platform/button";
import { openCommandMenu } from "@/components/platform/command-menu";
import {
  ChatLive,
  CpuLive,
  FolderLive,
  GearLive,
  GLYPH_CSS,
  KanbanLive,
  LineUpLive,
  ListChecksLive,
  MailLive,
  ReceiptLive,
  UsersThreeLive,
} from "@/components/platform/glyphs";
import { useIconGesture } from "@/components/platform/glyphs/use-icon-gesture";
import { Avatar, ProjectIcon } from "@/components/platform/primitives";
import { Tip } from "@/components/platform/tooltip";
import { useFold } from "./fold";
import { useMay } from "../access";
import { adminNav, isGroup, settingsNav, type NavEntry, type NavGroup } from "./nav";
import { GlobeGlyph } from "../projects/glyph";
import { ProjectNav, projectAt } from "./project-nav";

export type SidebarUser = { name: string; initials: string };
/** a figure beside a page's name, keyed by its slug: how many Inbox items are yours, how many invoices are overdue */
export type NavCounts = Partial<Record<string, number>>;

const WIDE = 240;
const RAIL = 64;

type Glyph = { Comp: ComponentType<{ size?: number; className?: string }>; cls: string };
/** Each top row's animated glyph, by page slug or group id. Pages inside a group have none. */
const glyphs: Record<string, Glyph> = {
  inbox: { Comp: MailLive, cls: "lg-mail" },
  pipeline: { Comp: KanbanLive, cls: "lg-kanban" },
  projects: { Comp: FolderLive, cls: "lg-folder" },
  invoices: { Comp: ReceiptLive, cls: "lg-receipt" },
  referrals: { Comp: UsersThreeLive, cls: "lg-u3" },
  outreach: { Comp: ChatLive, cls: "lg-chat" },
  site: { Comp: GlobeGlyph, cls: "" },
  decisions: { Comp: ListChecksLive, cls: "lg-checks" },
  analytics: { Comp: LineUpLive, cls: "lg-trendline" },
  system: { Comp: CpuLive, cls: "lg-cpu" },
  settings: { Comp: GearLive, cls: "lg-gear" },
};

const href = (slug: string) => `/admin/${slug}`;

export function Sidebar({ user, counts }: { user: SidebarUser; counts?: NavCounts }) {
  const { rail } = useFold();
  // inside a project the sidebar is that project's own: it slides over the pages, and back again
  const project = projectAt(usePathname());
  const came = project ? 1 : -1;
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.45, ease: EXPO }}>
      <style dangerouslySetInnerHTML={{ __html: GLYPH_CSS }} />
      <motion.aside
        initial={false}
        animate={{ width: rail ? RAIL : WIDE }}
        className="flex shrink-0 flex-col overflow-hidden max-md:hidden"
        aria-label="Sidebar"
      >
        {/* the header lines up with the work area's: both 48px tall, 8px down */}
        <div className="mt-2 flex h-12 shrink-0 items-center justify-between pl-6 pr-4">
          <Link href={href("inbox")} aria-label="Blank" className="relative block h-3.5 w-[60px] shrink-0">
            <motion.svg
              viewBox={`0 0 ${wordmark.width} ${wordmark.height}`}
              className="absolute left-0 top-0 h-3.5 w-auto fill-ink"
              fillRule="evenodd"
              initial={false}
              animate={{ opacity: rail ? 0 : 1 }}
              aria-hidden
            >
              <path d={wordmark.path} />
            </motion.svg>
            <motion.svg
              viewBox={`0 0 ${BI.width} ${BI.height}`}
              className="absolute left-0 top-0 h-3.5 w-auto fill-ink"
              fillRule="evenodd"
              initial={false}
              animate={{ opacity: rail ? 1 : 0 }}
              aria-hidden
            >
              <path d={BI.path} />
            </motion.svg>
          </Link>
          <motion.div initial={false} animate={{ opacity: rail ? 0 : 1 }} className={cn(rail && "pointer-events-none")} inert={rail}>
            <IconButton icon="search" label="Search" keys={["⌘", "K"]} onClick={openCommandMenu} />
          </motion.div>
        </div>

        <nav
          aria-label="Pages"
          // isolate: the selected fill sits at z -1, under every row's text, so it never covers a label it slides past
          className="isolate mt-3.5 flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-4 [scrollbar-width:none]"
        >
          <AnimatePresence initial={false} mode="popLayout" custom={came}>
            <motion.div
              key={project ?? "pages"}
              custom={came}
              variants={{ out: (way: number) => ({ x: way * 20, opacity: 0 }), in: { x: 0, opacity: 1 }, gone: (way: number) => ({ x: way * -20, opacity: 0, transition: { duration: 0.12 } }) }}
              initial="out"
              animate="in"
              exit="gone"
              className="flex flex-1 flex-col"
            >
              <LayoutGroup id={project ? "side-project" : "side"}>{project ? <ProjectNav id={project} rail={rail} /> : <NavList counts={counts} rail={rail} />}</LayoutGroup>
            </motion.div>
          </AnimatePresence>
          <div className="pb-4 pt-0.5">
            <UserRow user={user} rail={rail} />
          </div>
        </nav>
      </motion.aside>
    </MotionConfig>
  );
}

export function Wordmark() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/platform/wordmark.svg" alt="Blank" />;
}

/** Who is signed in, and the way out. In the rail only the avatar shows. */
export function UserRow({ user, rail = false }: { user: SidebarUser; rail?: boolean }) {
  return (
    <div className="flex h-8 items-center gap-2.5 px-2 text-[13px] text-ink-2">
      <span className="flex size-4 shrink-0 items-center justify-center">
        <Avatar initials={user.initials} title={user.name} />
      </span>
      <motion.span
        initial={false}
        animate={{ opacity: rail ? 0 : 1 }}
        className="flex min-w-0 flex-1 items-center justify-between gap-2 whitespace-nowrap font-medium"
        inert={rail}
      >
        {user.name}
        <Button tone="ghost" onClick={() => void signOut()}>
          Sign out
        </Button>
      </motion.span>
    </div>
  );
}

/**
 * Every page, Favorites, and Settings at the end. The sidebar and the phone's sheet (mobile-nav.tsx) both draw it;
 * `onNavigate` lets the sheet close itself. Each must sit in its own LayoutGroup, or the selected fill would jump
 * between them.
 */
export function NavList({ onNavigate, counts, rail = false }: { onNavigate?: () => void; counts?: NavCounts; rail?: boolean }) {
  const pathname = usePathname();
  const [mayPrice, mayWrite] = [useMay("money"), useMay("clients")]; // what a page takes so far
  const mine = (e: NavEntry) => !e.takes || (e.takes === "money" ? mayPrice : mayWrite);
  const shown = adminNav.map((i) => (isGroup(i) ? { ...i, items: i.items.filter(mine) } : i)).filter((i) => (isGroup(i) ? i.items.length > 0 : mine(i)));
  const favorites = useFavorites();
  const pinned = favorites.find((f) => pathname === `/admin/clients/${f.id}`);
  // a client page sits under the Pipeline, unless it is pinned and its favorite is the current row
  const current = pinned ? `fav:${pinned.id}` : pathname.startsWith("/admin/clients/") ? "pipeline" : (pathname.split("/")[2] ?? "");
  const groupOf = (slug: string) => adminNav.find((i): i is NavGroup => isGroup(i) && i.items.some((e) => e.slug === slug));
  // in the rail a group's pages are hidden, so the group carries the selection
  const selected = rail ? (groupOf(current)?.id ?? current) : current;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([groupOf(current)?.id].filter((v): v is string => !!v)));
  // landing on a page inside a folded group (G then a key, Cmd K) unfolds it, so the current page always shows
  const [at, setAt] = useState(current);
  if (at !== current) {
    setAt(current);
    const group = groupOf(current)?.id;
    if (group && !open.has(group)) setOpen(new Set([...open, group]));
  }
  const toggle = (id: string) =>
    setOpen((o) => {
      const next = new Set(o);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      <ul>
        {shown.map((item) =>
          isGroup(item) ? (
            <Group
              key={item.id}
              group={item}
              open={open.has(item.id)}
              onToggle={() => toggle(item.id)}
              rail={rail}
              selected={selected}
              counts={counts}
              onNavigate={onNavigate}
            />
          ) : (
            <Row key={item.slug} entry={item} active={selected === item.slug} rail={rail} count={counts?.[item.slug]} onNavigate={onNavigate} />
          ),
        )}
      </ul>

      {favorites.length > 0 && (
        <>
          <GroupLabel rail={rail}>Favorites</GroupLabel>
          <ul>
            {favorites.map((f) => (
              <FavoriteRow key={f.id} favorite={f} active={selected === `fav:${f.id}`} rail={rail} onNavigate={onNavigate} />
            ))}
          </ul>
        </>
      )}

      <ul className="mt-auto pt-4">
        <Row entry={settingsNav} active={selected === settingsNav.slug} rail={rail} onNavigate={onNavigate} />
      </ul>
    </>
  );
}

function GroupLabel({ rail, children }: { rail: boolean; children: ReactNode }) {
  // keeps its height in the rail, so the groups stay apart by the same space
  return (
    <motion.p
      initial={false}
      animate={{ opacity: rail ? 0 : 1 }}
      className="whitespace-nowrap px-2 pb-1.5 pt-3.5 text-[12px] font-medium text-ink-3"
    >
      {children}
    </motion.p>
  );
}

/** A page with its own glyph. In the rail its tooltip names it, with its G key. */
function Row({
  entry,
  active,
  rail,
  count,
  onNavigate,
  as,
}: {
  entry: NavEntry;
  active: boolean;
  rail: boolean;
  count?: number;
  onNavigate?: () => void;
  /** a folded group's row: its glyph and label, linking to its first page */
  as?: NavGroup;
}) {
  const reduce = useReducedMotion();
  const glyph = glyphs[as?.id ?? entry.slug];
  // a dwell on the row plays its glyph once; leaving early speeds it up to finish, never snaps back
  const ref = useIconGesture<HTMLAnchorElement>(!reduce && !!glyph);
  const label = as?.label ?? entry.label;
  return (
    <li>
      <Tip label={label} keys={as ? undefined : ["G", entry.key.toUpperCase()]} side="right" disabled={!rail}>
        <Link
          ref={ref}
          href={href(entry.slug)}
          aria-current={active ? "page" : undefined}
          aria-label={rail ? label : undefined}
          onClick={onNavigate}
          className="icon-gesture group/row block py-0.5"
        >
          <RowBody label={label} count={count} active={active} rail={rail}>
            {glyph && (
              <span className={cn("flex size-4", glyph.cls)}>
                <glyph.Comp size={16} />
              </span>
            )}
          </RowBody>
        </Link>
      </Tip>
    </li>
  );
}

function FavoriteRow({ favorite, active, rail, onNavigate }: { favorite: Favorite; active: boolean; rail: boolean; onNavigate?: () => void }) {
  return (
    <li>
      <Tip label={favorite.name} side="right" disabled={!rail}>
        <Link
          href={`/admin/clients/${favorite.id}`}
          aria-current={active ? "page" : undefined}
          aria-label={rail ? favorite.name : undefined}
          onClick={onNavigate}
          className="group/row block py-0.5"
        >
          <RowBody label={favorite.name} active={active} rail={rail}>
            <ProjectIcon src={favorite.favicon} />
          </RowBody>
        </Link>
      </Tip>
    </li>
  );
}

/** The 28px row that links and group buttons both draw: the fill, the icon column, the label column. */
export function RowBody({
  label,
  count,
  active,
  rail,
  indent,
  children,
  after,
}: {
  label: string;
  count?: number;
  active: boolean;
  rail: boolean;
  /** a group's page: no icon, its label 12px in from the label column */
  indent?: boolean;
  children?: ReactNode;
  after?: ReactNode;
}) {
  return (
    <span
      className={cn(
        "relative flex h-7 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors duration-150 ease-[cubic-bezier(0.25,0.46,0.45,0.94)] group-hover/row:duration-0",
        indent && "pl-[46px]",
        active ? "text-ink" : "text-faint group-hover/row:bg-overlay group-hover/row:text-ink-1",
      )}
    >
      {active && <motion.span layoutId="admin-selected" className="absolute inset-0 -z-10 rounded-md bg-raised" />}
      {!indent && <span className="relative flex size-4 shrink-0 items-center justify-center">{children}</span>}
      {/* the fade lives on a wrapper: Motion's inline opacity would pin the label's tube flicker */}
      <motion.span
        initial={false}
        animate={{ opacity: rail ? 0 : 1 }}
        className="relative flex min-w-0 flex-1 items-center gap-1.5"
      >
        <span className="tube whitespace-nowrap font-medium">{label}</span>
        {after}
        {count ? <span className="ml-auto text-[12px] tabular-nums text-ink-3">{count}</span> : null}
      </motion.span>
    </span>
  );
}

function Group({
  group,
  open,
  onToggle,
  rail,
  selected,
  counts,
  onNavigate,
}: {
  group: NavGroup;
  open: boolean;
  onToggle: () => void;
  rail: boolean;
  selected: string;
  counts?: NavCounts;
  onNavigate?: () => void;
}) {
  const reduce = useReducedMotion();
  const id = useId();
  const ref = useIconGesture<HTMLButtonElement>(!reduce);
  const first = group.items[0]!;
  const childActive = group.items.some((e) => e.slug === selected);

  // In the rail the pages are hidden, so the group goes straight to its first page.
  if (rail) return <Row entry={first} as={group} active={selected === group.id} rail onNavigate={onNavigate} />;

  const glyph = glyphs[group.id]!;
  return (
    <li>
      <button
        ref={ref}
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={id}
        className="icon-gesture group/row block w-full py-0.5 text-left"
      >
        <RowBody label={group.label} active={false} rail={false} after={<Caret open={open} />}>
          <span className={cn("flex size-4", glyph.cls, childActive && "text-ink-1")}>
            <glyph.Comp size={16} />
          </span>
        </RowBody>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul
            id={id}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            {group.items.map((e) => (
              <li key={e.slug}>
                <Link
                  href={href(e.slug)}
                  aria-current={selected === e.slug ? "page" : undefined}
                  onClick={onNavigate}
                  className="group/row block py-0.5"
                >
                  <RowBody label={e.label} count={counts?.[e.slug]} active={selected === e.slug} rail={false} indent />
                </Link>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </li>
  );
}

function Caret({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 256 256"
      aria-hidden
      className={cn("size-2.5 shrink-0 fill-ink-3 transition-transform duration-300 ease-expo motion-reduce:transition-none", open && "rotate-90")}
    >
      {/* Phosphor CaretRight, fill */}
      <path d="M181.66,133.66l-80,80A8,8,0,0,1,88,208V48a8,8,0,0,1,13.66-5.66l80,80A8,8,0,0,1,181.66,133.66Z" />
    </svg>
  );
}
