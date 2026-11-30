// Small pieces both blog pages use, copied from basement (reference/basement-blog).
import Image from "next/image";
import { site } from "@/content/home";
import type { Category, PostMeta } from "@/lib/blog/posts";
import { cn } from "@/lib/utils";

/** basement's category tag: #2E2E2E, 4px either side */
export function Tags({ categories, className }: { categories: readonly Category[]; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {categories.map((c) => (
        <p key={c} className="h-max w-max bg-tag px-1 text-f-p-m text-ink-2 lg:text-f-p">
          {c}
        </p>
      ))}
    </div>
  );
}

/** The row hover: their drifting diagonals, fading in over 300ms. Sits in a `group relative` row. */
export function RowHatch() {
  return (
    <span
      aria-hidden
      className="hatch pointer-events-none !absolute -inset-y-px inset-x-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-within:opacity-100"
    />
  );
}

/** A post's image, unframed (basement's 20% edge and corner ticks are left out: the site is
    borderless); the tile ground shows when a post has no image. */
export function Thumb({ post, sizes, className, eager }: { post: PostMeta; sizes: string; className?: string; eager?: boolean }) {
  return (
    <div className={cn("relative overflow-clip bg-tile", className)}>
      {post.image ? <Image src={post.image} alt="" fill sizes={sizes} loading={eager ? "eager" : undefined} className="object-cover" /> : null}
    </div>
  );
}

/** "August 25, 2026 ▪ Author", their 4px square between */
export function Byline({ date, author }: { date: string; author: string }) {
  return (
    <p className="inline-flex items-center gap-x-2 text-ink-2">
      {date}
      <span aria-hidden className="inline-block size-1 bg-ink-3" />
      {author}
    </p>
  );
}

/** LinkedIn and X share links, basement's 16px marks */
export function Share({ post }: { post: PostMeta }) {
  const url = encodeURIComponent(new URL(`/post/${post.slug}`, site.url).href);
  const text = encodeURIComponent(`Check out "${post.title}" from ${site.name} `);
  const link = "transition-opacity hover:opacity-80";
  return (
    <div className="flex gap-2 text-ink-1">
      <a className={link} target="_blank" rel="noopener noreferrer" aria-label="Share on LinkedIn" href={`https://www.linkedin.com/sharing/share-offsite/?url=${url}`}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="currentColor">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M3.5 2C2.67157 2 2 2.67157 2 3.5V12.5C2 13.3284 2.67157 14 3.5 14H12.5C13.3284 14 14 13.3284 14 12.5V3.5C14 2.67157 13.3284 2 12.5 2H3.5ZM4.74556 5.5C5.21057 5.5 5.5 5.16665 5.5 4.75006C5.49133 4.3241 5.21057 4 4.75438 4C4.29824 4 4 4.3241 4 4.75006C4 5.16665 4.28937 5.5 4.73687 5.5H4.74556ZM5.5 6.5V12H4V6.5H5.5ZM7 12H8.5V8.89479C8.5 8.89479 8.60415 7.78962 9.55208 7.78962C10.5 7.78962 10.5 9.02275 10.5 9.02275V12H12V8.8133C12 7.13837 11.25 6.5025 10.125 6.5025C9 6.5025 8.5 7.27778 8.5 7.27778V6.5025H7.00005C7.02383 7.01418 7 12 7 12Z"
          />
        </svg>
      </a>
      <a className={link} target="_blank" rel="noopener noreferrer" aria-label="Share on X" href={`https://twitter.com/intent/tweet?text=${text}&url=${url}`}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="currentColor">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M1.59961 2H5.79961L8.78698 6.16842L12.3996 2H13.9996L9.51119 7.17895L14.3996 14H10.1996L7.21224 9.83158L3.59961 14H1.99961L6.48803 8.82105L1.59961 2ZM10.816 12.8L3.93596 3.2H5.18326L12.0633 12.8H10.816Z"
          />
        </svg>
      </a>
    </div>
  );
}
