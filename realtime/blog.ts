// The blog, read by Ask the way an agent reads basement's: the post list from the site's llms.txt
// ("## Blog"), then the posts themselves as markdown twins (/post/<slug>.md). Posts live on the site
// (content/blog, later the internal dashboard), not in this bundle, so a new post reaches Ask without
// a redeploy. Plain fetch and no Cloudflare APIs, so this runs and tests in Node too.

export type BlogPost = { title: string; url: string; summary: string; md: string };

const TTL = 15 * 60_000;
/** what each question may add to the prompt: about 1,500 tokens of post text in all */
const BUDGET = 6000;
const cache = new Map<string, { value: unknown; until: number }>();

/** `load()` kept 15 minutes per isolate; on a failed read the last copy, or `fallback`, so a site blip never fails a question */
async function cached<T>(key: string, fallback: T, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value as T;
  try {
    const value = await load();
    cache.set(key, { value, until: Date.now() + TTL });
    return value;
  } catch {
    return (hit?.value as T | undefined) ?? fallback;
  }
}

async function text(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.text();
}

// one llms.txt line: "- [Title](https://…/post/slug): Summary. Markdown: https://…/post/slug.md"
const LINE = /^- \[(.+?)\]\((\S+?)\): (.*?) Markdown: (\S+)$/;

/** every published post, from llms.txt's "## Blog" section */
export const blogIndex = (siteUrl: string) =>
  cached<BlogPost[]>(`index ${siteUrl}`, [], async () => {
    // up to the next "## " heading or the end of the file (not `$`: with /m that's every line end)
    const section = (await text(new URL("/llms.txt", siteUrl).href)).match(/^## Blog\n+([\s\S]*?)(?=\n## |(?![\s\S]))/m)?.[1] ?? "";
    return section
      .split("\n")
      .map((line) => LINE.exec(line.trim()))
      .filter((m) => m !== null)
      .map(([, title, url, summary, md]) => ({ title: title!, url: url!, summary: summary!, md: md! }));
  });

/** a post's markdown without its twin header (title, author, date) and the closing sitemap link */
const postBody = (md: string) =>
  cached(`post ${md}`, "", async () =>
    (await text(md))
      .replace(/^[\s\S]*?\n---\n/, "")
      .replace(/\n---\n\n\[View all content\][\s\S]*$/, "")
      .trim(),
  );

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);
const ABOUT_THE_BLOG = /\b(blog|post|posts|article|articles|wrote|write|writing|read)\b/i;

/**
 * The posts a question is about, best first, at most two: by words shared with each post's title
 * and summary. A question about the blog itself with no match gets the newest post.
 */
export function relevantPosts(posts: readonly BlogPost[], question: string) {
  const q = words(question);
  const scored = posts
    .map((post) => ({ post, score: [...words(`${post.title} ${post.summary}`)].filter((w) => q.has(w)).length }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((s) => s.post);
  if (scored.length === 0 && ABOUT_THE_BLOG.test(question) && posts[0]) return [posts[0]];
  return scored.slice(0, 2);
}

/** The blog as prompt facts for one question: the list of posts, then the text of the relevant ones. */
export async function blogContext(siteUrl: string, question: string) {
  const posts = await blogIndex(siteUrl);
  // said outright: with no blog facts at all, the model answers a blog question from the work list
  if (posts.length === 0) return `Blog (${new URL("/blog", siteUrl).href}): no posts published yet.`;
  const list = posts.map((p) => `- ${p.title} (${p.url}): ${p.summary}`).join("\n");
  const picked = relevantPosts(posts, question);
  const share = Math.floor(BUDGET / Math.max(picked.length, 1));
  const bodies = await Promise.all(
    picked.map(async (p) => {
      // the twin's path on the site the list came from (llms.txt links the production domain)
      const body = await postBody(new URL(new URL(p.md).pathname, siteUrl).href);
      return body ? `Post "${p.title}" (${p.url}):\n${body.length > share ? `${body.slice(0, share)}…` : body}` : "";
    }),
  );
  return [`Blog posts (title, link, summary):\n${list}`, ...bodies.filter(Boolean)].join("\n\n");
}
