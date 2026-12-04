// The markdown twins. proxy.ts sends /<path>.md and `Accept: text/markdown` requests here:
// /md is the home page, /md/sitemap the content index, /md/post/<slug> a post's own markdown,
// /md/<path> any other machine page.
import { allDocs, findDoc, postMarkdown } from "@/lib/machine/blog";
import { sitemap, toMarkdown } from "@/lib/machine/markdown";

export const dynamicParams = false;
export const generateStaticParams = async () => [
  { path: [] },
  { path: ["sitemap"] },
  ...(await allDocs()).filter((d) => d.path !== "home").map((d) => ({ path: d.path.split("/") })),
];

export async function GET(_: Request, { params }: RouteContext<"/md/[[...path]]">) {
  const path = (await params).path?.join("/") ?? "home";
  const body = path === "sitemap" ? await sitemap() : path.startsWith("post/") ? await postMarkdown(path.slice(5)) : await findDoc(path).then((d) => d && toMarkdown(d));
  if (!body) return new Response("Not found\n", { status: 404 });
  return new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8" } });
}
