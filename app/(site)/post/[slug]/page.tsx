import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostPage } from "@/components/blog/post-page";
import { Contact } from "@/components/sections/contact";
import { Footer } from "@/components/sections/footer";
import { Nav } from "@/components/sections/nav";
import { getPost, getPosts } from "@/lib/blog/posts";

export const dynamicParams = false;
export const generateStaticParams = async () => (await getPosts()).map((p) => ({ slug: p.slug }));

export async function generateMetadata({ params }: PageProps<"/post/[slug]">): Promise<Metadata> {
  const post = await getPost((await params).slug);
  if (!post) return {};
  return {
    title: `${post.title} · Blank Interfaces`,
    description: post.summary,
    authors: [{ name: post.author }],
    alternates: { types: { "text/markdown": `/post/${post.slug}.md` } },
    openGraph: { type: "article", title: post.title, description: post.summary, publishedTime: post.date },
  };
}

export default async function Post({ params }: PageProps<"/post/[slug]">) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();
  // basement's More from the blog: the next three posts after this one, wrapping round
  const all = await getPosts();
  const at = all.findIndex((p) => p.slug === slug);
  const more = [1, 2, 3].map((n) => all[(at + n) % all.length]).filter((p): p is (typeof all)[number] => !!p && p.slug !== slug);
  return (
    <div className="page">
      <Nav current="Blog" />
      <PostPage post={post} more={[...new Map(more.map((p) => [p.slug, p])).values()]} />
      <Contact />
      <Footer />
    </div>
  );
}
