"use client";
// One client entry for every mdxcn block in a post (`::chat`, `::graph-bars`, `> [!NOTE]` …).
// mdxcn's tag map lives in a client module, and a server component can't dot into one, so the post
// renderer passes the tag name here and this picks the component.
import { graphComponents } from "@/components/mdxcn/graph-comark/graph-comark";

export function Figure({ tag, ...props }: { tag: string } & Record<string, unknown>) {
  const Component = graphComponents[tag as keyof typeof graphComponents];
  return Component ? <Component {...props} /> : null;
}
