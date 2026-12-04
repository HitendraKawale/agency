import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogIndex } from "@/components/blog/blog-index";
import { Contact } from "@/components/sections/contact";
import { Footer } from "@/components/sections/footer";
import { Nav } from "@/components/sections/nav";
import { categoryById, getPosts, usedCategories } from "@/lib/blog/posts";

export const dynamicParams = false;
export const generateStaticParams = async () => (await usedCategories()).map((c) => ({ category: c.id }));

export async function generateMetadata({ params }: PageProps<"/blog/[category]">): Promise<Metadata> {
  const category = categoryById((await params).category);
  return category ? { title: `${category.label} · Blog · Blank Interfaces` } : {};
}

export default async function CategoryPage({ params }: PageProps<"/blog/[category]">) {
  const category = categoryById((await params).category);
  if (!category) notFound();
  const [all, used] = await Promise.all([getPosts(), usedCategories()]);
  const posts = all.filter((p) => p.categories.includes(category.label));
  return (
    <div className="page">
      <Nav current="Blog" />
      <BlogIndex posts={posts} total={all.length} used={used} current={category.label} />
      <Contact />
      <Footer />
    </div>
  );
}
