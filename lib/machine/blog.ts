// The blog in the machine view, after basement's (reference/basement-blog/ai-blog.html, ai-post.html,
// blog.md, post.md). Posts are read from disk, so these docs are async and join the sync ones in
// pages.ts through `allDocs`. Drafts never appear here.
import { renderMarkdown } from "comark/render";
import { renderMermaidASCII } from "beautiful-mermaid";
import { coerceProps } from "@/components/mdxcn/graph-comark/coerce";
import * as ascii from "@/components/mdxcn/graph-knap/graphs";
import { site } from "@/content/home";
import { categories, getPublishedPosts, type Post } from "@/lib/blog/posts";
import { urls, type Doc, type Line, type Section } from "./doc";
import { sitePeople } from "@/lib/server/site-people";
import { docsWith } from "./pages";

const name = site.name.toLowerCase();
const abs = (path: string) => new URL(path, site.url).href;

// mdxcn's plain-text figure for each data block; blocks with no ASCII form (plot, heatmap, flow,
// activity, calendar, timer, countdown, and the prose blocks) keep their `::` source, which reads fine
const ASCII: Record<string, (props: never) => string> = {
  "graph-table": ascii.asciiTable,
  "graph-sheet": ascii.asciiSheet,
  "graph-bars": ascii.asciiBars,
  "graph-rank": ascii.asciiRank,
  "graph-cells": ascii.asciiCells,
  "graph-meter": ascii.asciiMeter,
  "graph-spark": ascii.asciiSpark,
  "graph-tree": ascii.asciiTree,
  "graph-timeline": ascii.asciiTimeline,
  "graph-check": ascii.asciiCheck,
  "graph-stack": ascii.asciiStack,
  "graph-funnel": ascii.asciiFunnel,
  "graph-gantt": ascii.asciiGantt,
  "graph-waffle": ascii.asciiWaffle,
  "graph-diff": ascii.asciiDiff,
  "graph-invoice": ascii.asciiInvoice,
  "graph-compare": ascii.asciiCompare,
  "graph-matrix": ascii.asciiMatrix,
  "graph-stat": ascii.asciiStat,
  "graph-kpi": ascii.asciiKpi,
  "graph-spec": ascii.asciiSpec,
  "graph-waterfall": ascii.asciiWaterfall,
  "graph-uptime": ascii.asciiUptime,
  "graph-slope": ascii.asciiSlope,
  "graph-bullet": ascii.asciiBullet,
  "graph-board": ascii.asciiBoard,
  "graph-score": ascii.asciiScore,
};

type Node = Post["doc"]["nodes"][number];
const pre = (text: string): Node => ["pre", { language: "text" }, ["code", {}, text]] as unknown as Node;

/** A post's markdown with each diagram and chart swapped for its ASCII drawing. */
async function plainBody(post: Post): Promise<string> {
  const nodes = post.doc.nodes.map((node): Node => {
    if (!Array.isArray(node)) return node;
    const [tag, attrs] = node as unknown as [string, Record<string, unknown>];
    if (tag === "mermaid" && typeof attrs.content === "string") {
      try {
        return pre(renderMermaidASCII(attrs.content, { colorMode: "none" }));
      } catch {
        return node;
      }
    }
    const draw = ASCII[tag];
    if (!draw) return node;
    try {
      return pre(draw(coerceProps(attrs) as never));
    } catch {
      return node;
    }
  });
  return (await renderMarkdown({ nodes })).trim();
}

const postLine = (p: Post): Line => [`${p.date} `, { text: p.title, page: `post/${p.slug}` }, ` ${p.categories.map((c) => `[${c}]`).join(" ")}`];

function blogDoc(posts: readonly Post[]): Doc {
  const sections: Section[] = [];
  if (posts[0]) sections.push({ name: "FEATURED", blocks: [{ kind: "list", lines: [postLine(posts[0])] }] });
  sections.push({ name: "ALL_WRITING", blocks: [{ kind: "list", lines: posts.map(postLine) }] });
  const used = categories.filter((c) => posts.some((p) => p.categories.includes(c.label)));
  return {
    path: "blog",
    title: `${name} :: blog index`,
    note: `# every post from the ${name} blog, machine-readable. append .md to any post url for raw markdown.`,
    meta: [
      { key: "posts", value: [String(posts.length)] },
      { key: "categories", value: [used.map((c) => `[ ${c.label} ]`).join(" ")] },
    ],
    upper: true,
    head: { title: `Blog machine view | ${site.name}`, description: `Every post from the ${site.name} blog, as plain text.` },
    sections,
  };
}

async function postDoc(p: Post): Promise<Doc> {
  return {
    path: `post/${p.slug}`,
    title: p.title,
    meta: [
      { key: "published", value: [p.date] },
      { key: "authors", value: [p.author] },
      { key: "tags", value: [p.categories.map((c) => `[${c}]`).join(" ")] },
    ],
    upper: false,
    head: { title: `${p.title} | Machine view`, description: p.summary },
    sections: [{ name: "POST", blocks: [{ kind: "raw", text: await plainBody(p) }] }],
  };
}

/** the home doc with a BLOG section after SHOWCASE, and blog.md in FOR_AGENTS */
function homeWithBlog(home: Doc, posts: readonly Post[]): Doc {
  const at = home.sections.findIndex((s) => s.name === "SHOWCASE") + 1;
  const blog: Section = { name: "BLOG", blocks: [{ kind: "list", lines: posts.map(postLine) }] };
  const sections = posts.length ? [...home.sections.slice(0, at), blog, ...home.sections.slice(at)] : [...home.sections];
  return {
    ...home,
    sections: sections.map((s) =>
      s.name !== "FOR_AGENTS"
        ? s
        : {
            ...s,
            blocks: s.blocks.map((b) =>
              b.kind === "rows" ? { ...b, rows: [...b.rows, { key: "blog.md", value: [{ text: "/blog.md", href: "/blog.md" }] }] } : b,
            ),
          },
    ),
  };
}

/** every machine page, the blog's included */
export async function allDocs(): Promise<readonly Doc[]> {
  const [posts, crew] = await Promise.all([getPublishedPosts(), sitePeople()]);
  const [home, ...rest] = docsWith(crew);
  const at = rest.findIndex((d) => d.path === "lab");
  return [homeWithBlog(home!, posts), ...rest.slice(0, at), blogDoc(posts), ...(await Promise.all(posts.map(postDoc))), ...rest.slice(at)];
}

export async function findDoc(path: string) {
  return (await allDocs()).find((d) => d.path === path);
}

/** /post/<slug>.md: the post's own markdown under basement's header */
export async function postMarkdown(slug: string) {
  const post = (await getPublishedPosts()).find((p) => p.slug === slug);
  if (!post) return undefined;
  const head = [`# ${post.title}`, [`**Author:** ${post.author}`, `**Published:** ${post.date}`, `**Categories:** ${post.categories.join(", ")}`].join("\n")];
  return [...head, "---", post.body.trim(), "---", `[View all content](${abs("/sitemap.md")})`, ""].join("\n\n");
}

/** the posts as llms.txt and sitemap.md lines */
export async function postLinks() {
  return (await getPublishedPosts()).map((p) => ({ title: p.title, summary: p.summary, md: abs(urls(`post/${p.slug}`).md), human: abs(`/post/${p.slug}`) }));
}
