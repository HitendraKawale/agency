"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LayoutGroup, MotionConfig, motion } from "motion/react";
import { startTransition, useId, useOptimistic } from "react";
import { tabSlide } from "@/lib/platform/motion";

/** The fill behind the chosen tab. It slides to the next one, like the sidebar's selected row. */
function Pill({ on }: { on: string }) {
  return <motion.span layoutId="pill" layoutDependency={on} className="pf-tab-pill" transition={tabSlide} />;
}

/** Tabs that are links (a view, a client's section). The chosen one shows at once; the page follows. */
export function LinkTabs({ tabs, active: served, label, className }: { tabs: { id: string; label: string; href: string }[]; active: string; label: string; className?: string }) {
  const router = useRouter();
  const [active, choose] = useOptimistic(served);
  const group = useId();
  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id={group}>
        <nav className={`pf-viewtabs ${className ?? ""}`} aria-label={label}>
          {tabs.map((t) => (
            <Link
              key={t.id}
              href={t.href}
              scroll={false}
              className="vt"
              data-pf="ViewTab"
              data-pill=""
              data-active={t.id === active ? "true" : "false"}
              aria-current={t.id === active ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                // a mouse click leaves the keyboard to the page: Space peeks, Enter opens the row
                if (e.detail > 0) e.currentTarget.blur();
                startTransition(() => {
                  choose(t.id);
                  router.push(t.href, { scroll: false });
                });
              }}
            >
              {t.id === active && <Pill on={active} />}
              {t.label}
            </Link>
          ))}
        </nav>
      </LayoutGroup>
    </MotionConfig>
  );
}

/** Tabs that switch something in place (reply or crew note). */
export function SwitchTabs<T extends string>({ tabs, active, onChange, label, className }: { tabs: { id: T; label: string }[]; active: T; onChange: (id: T) => void; label: string; className?: string }) {
  const group = useId();
  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id={group}>
        <div className={className} role="tablist" aria-label={label}>
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={t.id === active} className="vt" data-pf="ViewTab" data-pill="" data-active={t.id === active ? "true" : "false"} onClick={() => onChange(t.id)}>
              {t.id === active && <Pill on={active} />}
              {t.label}
            </button>
          ))}
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
