// Every blog post, read from content/blog/<slug>.md. This is the only file that knows posts are files:
// when the internal dashboard stores posts, `loadAll` reads from it instead and nothing else changes.
// A post is plain markdown with a YAML header. Comark parses it once here; the page renders the
// parsed tree, and the .md twin serves the file's own text.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { parseMarkdown } from "comark";
import alert from "comark/plugins/alert";
import footnotes from "comark/plugins/footnotes";
import mermaid from "comark/plugins/mermaid";

/** basement's categories that fit our work; each one gets /blog/<id> once a post uses it */
export const categories = [
  { id: "case-study", label: "Case Study" },
  { id: "design", label: "Design" },
  { id: "development", label: "Development" },
  { id: "laboratory", label: "Laboratory" },
] as const;

export type Category = (typeof categories)[number]["label"];

export type PostMeta = {
  slug: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  author: string;
  categories: readonly Category[];
  /** one or two sentences: the index row, the machine view and the page description */
  summary: string;
  /** a 16:9 image under /public, shown in the index rows and More from the blog */
  image?: string;
  /** drafts render in `pnpm dev` only: never in a build, the machine view or llms.txt */
  draft: boolean;
};

export type Post = PostMeta & {
  /** the markdown under the YAML header, as written */
  body: string;
  doc: Awaited<ReturnType<typeof parse>>;
};

const dir = path.join(process.cwd(), "content/blog");
const parse = (source: string) => parseMarkdown(source, { plugins: [alert(), footnotes(), mermaid()] });

const labels: readonly string[] = categories.map((c) => c.label);

/** A typo in the header fails the build, naming the file and the field. */
function check(slug: string, fm: Record<string, unknown>): Omit<PostMeta, "slug"> {
  const fail = (field: string, want: string): never => {
    throw new Error(`content/blog/${slug}.md: \`${field}\` should be ${want}, got ${JSON.stringify(fm[field])}`);
  };
  const text = (field: string) => (typeof fm[field] === "string" && fm[field] !== "" ? (fm[field] as string) : fail(field, "text"));
  // YAML reads an unquoted 2026-11-30 as a Date
  const rawDate = fm.date instanceof Date ? fm.date.toISOString().slice(0, 10) : fm.date;
  const date = typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : fail("date", "YYYY-MM-DD");
  const cats = Array.isArray(fm.categories) && fm.categories.length > 0 && fm.categories.every((c) => labels.includes(c))
    ? (fm.categories as Category[])
    : fail("categories", `a list of ${labels.join(", ")}`);
  const image = fm.image === undefined ? undefined : typeof fm.image === "string" && fm.image.startsWith("/") ? fm.image : fail("image", "a path under /public");
  const draft = fm.draft === undefined ? false : typeof fm.draft === "boolean" ? fm.draft : fail("draft", "true or false");
  return { title: text("title"), date, author: text("author"), categories: cats, summary: text("summary"), image, draft };
}

const loadAll = cache(async (): Promise<Post[]> => {
  // git keeps no empty folders, so with no posts yet content/blog may not exist on a fresh checkout
  const files = (await readdir(dir).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? [] : Promise.reject(e)))).filter((f) =>
    f.endsWith(".md"),
  );
  const posts = await Promise.all(
    files.map(async (file) => {
      const slug = file.slice(0, -3);
      const source = await readFile(path.join(dir, file), "utf8");
      const doc = await parse(source);
      const body = source.replace(/^---\n[\s\S]*?\n---\n+/, "");
      return { slug, ...check(slug, doc.frontmatter), body, doc };
    }),
  );
  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
});

const showDrafts = process.env.NODE_ENV === "development";

/** published posts, newest first; drafts too while developing */
export async function getPosts(): Promise<Post[]> {
  const all = await loadAll();
  return showDrafts ? all : all.filter((p) => !p.draft);
}

/** published posts only, for the machine view, llms.txt and Ask anything */
export async function getPublishedPosts(): Promise<Post[]> {
  return (await loadAll()).filter((p) => !p.draft);
}

export async function getPost(slug: string): Promise<Post | undefined> {
  return (await getPosts()).find((p) => p.slug === slug);
}

/** the categories at least one visible post uses, in the fixed order */
export async function usedCategories() {
  const posts = await getPosts();
  return categories.filter((c) => posts.some((p) => p.categories.includes(c.label)));
}

export const categoryById = (id: string) => categories.find((c) => c.id === id);

/** "November 25, 2026", as basement prints dates */
export const longDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
