// basement's post (reference/basement-blog/post.html, post-1440.png): the title across ten columns,
// "← Blog" pinned in column 1, then an 846px column with the tags, the byline and share links, the
// body, the byline again, and More from the blog: three rows with a 136×60 image. basement's rules
// under the byline, above the closing byline and between the rows are spacing here (borderless site).
import Link from "next/link";
import { longDate, type Post } from "@/lib/blog/posts";
import { Byline, RowHatch, Share, Tags, Thumb } from "./parts";
import { PostBody } from "./post-body";

const column = "flex w-full flex-col gap-3 lg:max-w-[846px]";

export function PostPage({ post, more }: { post: Post; more: readonly Post[] }) {
  return (
    <div className="relative pt-12 lg:pb-24">
      <div className="flex flex-col gap-24 lg:pb-25">
        <section className="grid-12 text-f-h1-m lg:text-f-h1">
          <h1 className="col-span-full text-ink-1 lg:col-start-1 lg:col-end-11">{post.title}</h1>
        </section>

        <div className="grid-12">
          <div className="col-span-full lg:col-span-1">
            <Link className="text-f-p-m text-ink-1 lg:sticky lg:top-13 lg:text-f-p" href="/blog#list">
              <span className="tube inline-flex items-center gap-1">
                <svg fill="currentColor" viewBox="0 0 20 20" aria-hidden className="size-4 rotate-180">
                  <path d="m11.1075 14.2752 4.2763-4.29004-4.2625-4.2625h1.9112l4.2625 4.27625-4.2763 4.27629h-1.9112ZM2.5 10.8102V9.17391h13.8188v1.63629H2.5Z" />
                </svg>
                Blog
              </span>
            </Link>
          </div>
          <div className="col-span-full flex flex-col items-center justify-start max-lg:mt-6 lg:col-span-10 lg:col-start-2">
            <div className="relative flex w-full justify-center text-f-p-m lg:text-f-p">
              <div className={column}>
                <Tags categories={post.categories} />
                <div className="flex justify-between">
                  <Byline date={longDate(post.date)} author={post.author} />
                  <Share post={post} />
                </div>
                <div aria-hidden className="h-3" />
              </div>
            </div>
            <PostBody post={post} />
            <div className="relative flex w-full justify-center text-f-p-m lg:text-f-p">
              <div className={column}>
                <div aria-hidden className="mt-10" />
                <div className="flex justify-between">
                  <Byline date={longDate(post.date)} author={post.author} />
                  <Share post={post} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {more.length > 0 ? (
          <div className="grid-12">
            <div className="col-span-full mx-auto flex w-full flex-col justify-start gap-y-4 lg:col-span-10 lg:col-start-2 lg:max-w-[846px]">
              <h2 className="text-f-h4-m text-ink-3 lg:text-f-h4">More from the blog</h2>
              <div className="flex flex-col gap-2">
                {more.map((p) => (
                  <div key={p.slug} className="group relative">
                    <Link href={`/post/${p.slug}`} className="flex gap-x-2 py-2" aria-label={`View ${p.title}`}>
                      <RowHatch />
                      <Thumb post={p} sizes="136px" className="h-[60px] w-[136px] shrink-0" />
                      <div className="relative flex w-full justify-between gap-y-2">
                        <h3 className="line-clamp-2 w-full max-w-[70%] text-f-h3-m text-ink-2 lg:text-f-h3">{p.title}</h3>
                        <p className="flex-1 text-right text-f-p-m text-ink-3 lg:flex-auto lg:text-f-p">{longDate(p.date)}</p>
                      </div>
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
