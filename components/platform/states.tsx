// The loading state every list and page shares (Doop SkeletonRow, frame "A2 Pipeline, loading skeleton"). The
// empty and error ones are StateNotice in primitives.tsx.

type Bar = { group?: boolean; length: "a" | "b" | "c" | "d" };
const bars = "gc a b c gb d a gd b ga c d a".split(" ").map((s): Bar => ({ group: s.length > 1, length: s.at(-1) as Bar["length"] }));

/** A list while it loads: the page's real title over rows of the height the real ones have, so nothing shifts. */
export function ListSkeleton({ title, className }: { title: string; className?: string }) {
  return (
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
  );
}
