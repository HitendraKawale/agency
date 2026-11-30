import type { Metadata } from "next";
import { BlogIndex } from "@/components/blog/blog-index";
import { Contact } from "@/components/sections/contact";
import { Footer } from "@/components/sections/footer";
import { Nav } from "@/components/sections/nav";
import { getPosts, usedCategories } from "@/lib/blog/posts";

export const metadata: Metadata = {
  title: "Blog · Blank Interfaces",
  description: "Writing from Blank Interfaces: how we design and build websites, brands and software.",
  alternates: { types: { "text/markdown": "/blog.md" } },
};

export default async function BlogPage() {
  const [posts, used] = await Promise.all([getPosts(), usedCategories()]);
  return (
    <div className="page">
      <Nav current="Blog" />
      <BlogIndex posts={posts} total={posts.length} used={used} />
      <Contact />
      <Footer />
    </div>
  );
}
