// basement's /blog (reference/basement-blog/blog.html, blog-1440.png): "Blog" and the count, the
// newest post as one big row under Latest News, then More News beside the categories and a row per
// post. /blog/<category> is the same page holding only that category, the category lit.
// basement's grid is 4 columns below lg and 12 above; ours is 12 throughout, so their mobile spans
// are written in twelfths. basement's rules between rows are left out (the site is borderless):
// spacing separates the rows, and the hatch marks the one under the pointer.
import Link from "next/link";
import { categories, longDate, type Category, type Post } from "@/lib/blog/posts";
import { cn } from "@/lib/utils";
import { RowHatch, Tags, Thumb } from "./parts";

export function BlogIndex({
  posts,
  total,
  used,
  current,
}: {
  posts: readonly Post[];
  /** every post, for the count beside "Blog" */
  total: number;
  /** the categories that have posts */
  used: readonly (typeof categories)[number][];
  current?: Category;
}) {
  const [latest, ...more] = posts;
  return (
    <div className="mt-24 flex flex-col gap-12 pb-25 max-lg:mt-16 lg:gap-20">
      <section className="grid-12 text-f-h0-m lg:text-f-h0">
        <h1 className="col-span-9 text-ink-2 lg:col-start-1 lg:col-end-5">Blog</h1>
        <p className="col-span-3 text-end text-ink-3 tabular-nums lg:col-start-5 lg:text-start" aria-label={`${total} posts`}>
          {total}
        </p>
      </section>

      {latest ? (
        <section className="grid-12">
          <div className="col-span-full grid grid-cols-12">
            <div className="col-span-full grid grid-cols-12 items-end gap-2 pb-2">
              <h2 className="col-span-full text-f-h3-m text-ink-3 lg:col-span-3 lg:col-start-5 lg:text-f-h3">Latest News</h2>
            </div>
            <div className="group relative col-span-full">
              <Link className="col-span-full grid grid-cols-12 gap-2 py-2" aria-label={`View ${latest.title}`} href={`/post/${latest.slug}`}>
                <RowHatch />
                <Thumb post={latest} eager sizes="(min-width: 1024px) 25vw, 100vw" className="col-span-full my-auto aspect-[418/228] lg:col-span-3" />
                <h2 className="relative col-span-full py-1 text-f-h2-m text-ink-2 lg:col-start-5 lg:col-end-8 lg:text-f-h2">{latest.title}</h2>
                <div className="relative col-span-full grid grid-cols-4 content-start gap-y-4 py-1 lg:col-span-4 lg:col-start-9">
                  <p className="col-span-full text-f-p-m text-ink-2 lg:col-span-4 lg:text-f-p">{latest.summary}</p>
                  <Tags categories={latest.categories} className="relative col-span-2 col-start-1" />
                  <p className="relative col-span-2 col-start-3 text-right text-f-p-m text-ink-2 lg:text-left lg:text-f-p">{longDate(latest.date)}</p>
                </div>
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <section className="grid-12 pb-[35px] lg:pt-12" id="list">
        <div className="col-span-full grid grid-cols-12 lg:pb-2">
          <h2 className="col-span-full mt-auto text-f-h3-m text-ink-3 lg:col-span-3 lg:col-start-5 lg:text-f-h3">More News</h2>
          <div className="col-span-full row-start-1 flex flex-col gap-1 pb-8 lg:col-span-3 lg:col-start-9 lg:row-start-auto lg:gap-2">
            <p className="text-f-p-m text-ink-3 lg:text-f-h3">Categories</p>
            <ul className="flex flex-col gap-y-1 lg:flex-row lg:flex-wrap lg:gap-x-4">
              {used.map((c) => {
                const on = current === c.label;
                return (
                  <li key={c.id}>
                    <Link
                      className={cn(
                        "flex w-max text-left text-f-h2-m transition-colors duration-300 lg:text-f-h2",
                        current && !on ? "text-ink-3 hover:text-ink-1" : "text-ink-1",
                      )}
                      href={on ? "/blog#list" : `/blog/${c.id}#list`}
                      aria-current={on ? "page" : undefined}
                    >
                      <span className="tube">{c.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <div className="col-span-full flex flex-col gap-12 lg:gap-4">
          {more.map((p) => (
            <div key={p.slug} className="group relative col-span-full">
              <Link className="col-span-full grid grid-cols-12 gap-2 py-2" aria-label={`View ${p.title}`} href={`/post/${p.slug}`}>
                <RowHatch />
                <Thumb
                  post={p}
                  sizes="(min-width: 1024px) 276px, 100vw"
                  className="col-span-full my-auto aspect-[418/228] w-full lg:col-span-2 lg:aspect-auto lg:h-[124px] lg:max-w-[276px]"
                />
                <p className="relative col-span-full text-f-h3-m text-ink-2 lg:col-start-5 lg:col-end-8 lg:text-f-h3">{p.title}</p>
                <Tags categories={p.categories} className="relative col-span-6 self-start lg:col-span-1 lg:col-start-9" />
                <p className="relative col-span-6 text-right text-f-p-m text-ink-2 lg:col-span-2 lg:col-start-11 lg:text-left lg:text-f-p">{longDate(p.date)}</p>
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
