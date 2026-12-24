// The loading and error states every list and page shares (Doop SkeletonRow and StateNotice, frames
// "A2 Pipeline, loading skeleton" and "error, the database did not answer").
import type { ReactNode } from "react";

type Bar = { group?: boolean; length: "a" | "b" | "c" | "d" };
const bars = "gc a b c gb d a gd b ga c d a".split(" ").map((s): Bar => ({ group: s.length > 1, length: s.at(-1) as Bar["length"] }));

/** A list while it loads: the page's real title over rows of the height the real ones have, so nothing shifts. `beside` adds the empty panel next to it. */
export function ListSkeleton({ title, className, beside }: { title: string; className?: string; beside?: boolean }) {
  return (
    <>
    <section className={`pf-page ${className ?? ""}`} aria-label={title} aria-busy>
      <header className="pf-head">
        <h1>{title}</h1>
      </header>
      <div className="pf-scroll">
        {bars.map((b, i) => (
          <div key={i} className="skr" data-kind={b.group ? "group" : "row"} data-length={b.length} aria-hidden>
            <span className="skg" />
            <span className="skt" />
            <span className="sks" />
            <span className="sksp" />
            <span className="skm" />
          </div>
        ))}
      </div>
    </section>
      {beside && <section className="pf-thread" aria-busy />}
    </>
  );
}

/** Says what is true, the one fact that helps, and one way out. */
export function StateNotice({ glyph, title, body, action, meta }: { glyph: ReactNode; title: string; body: string; action: ReactNode; meta?: string }) {
  return (
    <div className="pf-notice" role="alert">
      <div className="sn">
        <span className="sng">{glyph}</span>
        <h2 className="snt">{title}</h2>
        <p className="snb">{body}</p>
        <div className="sna">{action}</div>
        {meta && <p className="snm">{meta}</p>}
      </div>
    </div>
  );
}
