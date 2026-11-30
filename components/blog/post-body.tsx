// A post's body: Comark's parsed tree rendered with basement's article styles
// (reference/basement-blog/post.html). Prose is styled from the article by direct-child selectors,
// as basement does, so nothing leaks into the figures. Code, diagrams, images and alerts get their
// own components; every mdxcn block (`::chat`, `::graph-*` …) goes through <Figure>.
import Image from "next/image";
import type { ComponentProps, ReactNode } from "react";
import { highlight } from "sugar-high";
import { lang } from "sugar-high/lang";
import { renderMermaidSVG } from "beautiful-mermaid";
import { MarkdownDocument, type NodeTransform } from "@comark/react";
import { GRAPH_ADAPTERS } from "@/components/mdxcn/graph-comark/adapters";
import type { Post } from "@/lib/blog/posts";
import { cn, vars } from "@/lib/utils";
import { CopyButton } from "./copy-button";
import { Figure } from "./figure";

type ElementNode = [string, Record<string, unknown>, ...unknown[]];

const textOfNode = (node: unknown): string =>
  typeof node === "string" ? node : Array.isArray(node) ? node.slice(2).map(textOfNode).join("") : "";

// Comark hands `pre` its rendered children, not the code. Read the text off the tree instead, and
// lift an image out of the paragraph Comark wraps it in, so the figure isn't nested in a <p>.
// A fence inside an mdxcn block (::terminal, ::annotate, ::env …) stays a plain <pre>: the block
// reads it as its own data.
const transformNode: NodeTransform = ({ tag, props, node, parent }) => {
  const n = node as unknown as ElementNode;
  if (tag === "pre" && parent && parent[0] in GRAPH_ADAPTERS) return { tag: "fence" };
  if (tag === "pre") return { props: { ...props, code: textOfNode(n).replace(/\n$/, "") } };
  if (tag === "p" && n.length === 3 && Array.isArray(n[2]) && n[2][0] === "img") return { tag: "image-block" };
};

/** The five Rerun swatches (globals.css --color-heat-*), in the identity page's order. Each figure
    in a post leads with the next of the five and takes the two after it as its second and third
    colour, so all five appear equally and none takes the page. */
const LEAD = ["blue", "sky", "mint", "yellow", "red"] as const;
const HEX = { blue: "#186add", sky: "#9bbfd3", mint: "#86d9a6", yellow: "#f6da75", red: "#d72f21" } as const;
const leadOf = (i: number) => [0, 1, 2].map((k) => LEAD[(i + k) % LEAD.length]!) as [Lead, Lead, Lead];
type Lead = (typeof LEAD)[number];

/** mdxcn's three colour variables for figure `i` */
const heatVars = (i: number) => {
  const [a, b, c] = leadOf(i);
  return vars({ "--graph-accent": `var(--color-heat-${a})`, "--graph-accent-2": `var(--color-heat-${b})`, "--graph-accent-3": `var(--color-heat-${c})` });
};

/** The post's transform: the shared one, plus `heat`, the figure's place among the post's figures. */
function transformFor(post: Post): NodeTransform {
  const order = new WeakMap<object, number>();
  let i = 0;
  for (const node of post.doc.nodes) {
    const tag: unknown = Array.isArray(node) ? node[0] : undefined;
    if (typeof tag === "string" && (tag in GRAPH_ADAPTERS || tag === "mermaid")) order.set(node as object, i++);
  }
  return (ctx) => {
    const base = transformNode(ctx);
    const heat = order.get(ctx.node as object);
    return heat === undefined ? base : { ...base, props: { ...(base?.props ?? ctx.props), heat } };
  };
}

/** Code and figures sit on the tile ground with their caption above in basement's grey. No edge:
    the site is borderless, so the fill does the separating that basement's 1px frame does. */
const frame = "bg-tile";
const caption = "text-f-p-m text-ink-3 lg:text-f-p";

/** Names in code (variables, properties, functions, types) carry the colour, so the five swatches
    share each block evenly: count every name's characters, then give names out largest first, each
    to the colour with the least so far. A name keeps one colour within its block. Fixed colours per
    token type can't be even (names alone are most of the text), and a hash let one frequent name
    tip a block. Keywords, strings, punctuation and comments stay neutral (globals.css --sh-*).
    Measured on our TypeScript: about 20% each. */
const NAMES = new Set(["identifier", "property", "entity", "class"]);

function namePalette(code: string, sh: NonNullable<ReturnType<typeof lang>>) {
  const size = new Map<string, number>();
  highlight(code, { lang: sh, mark: (t) => void (NAMES.has(t.type) && size.set(t.value, (size.get(t.value) ?? 0) + t.value.length)) });
  const load = LEAD.map(() => 0);
  const colour = new Map<string, string>();
  for (const [name, chars] of [...size].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const i = load.indexOf(Math.min(...load));
    load[i]! += chars;
    colour.set(name, `var(--color-heat-${LEAD[i]})`);
  }
  return colour;
}

function CodeBlock({ code, language, filename }: { code: string; language?: string; filename?: string }) {
  const sh = lang(language ?? "plaintext") ?? "plaintext";
  // plain text (a file tree, a log) isn't code: no colour
  const colour = sh === "plaintext" ? undefined : namePalette(code, sh);
  const html = highlight(code, {
    lang: sh,
    mark: (token) => {
      const c = NAMES.has(token.type) ? colour?.get(token.value) : undefined;
      if (c) token.style.color = c;
    },
  });
  return (
    <div className="custom-block group flex w-full flex-col gap-y-2">
      <header className="relative min-h-4">
        {filename ? <span className={caption}>{filename}</span> : null}
        <CopyButton text={code} />
      </header>
      <div
        className={cn(
          frame,
          "max-h-150 overflow-auto py-4 font-mono text-f-p-m text-ink-2 lg:text-f-p",
          // basement's gutter: line numbers 44px wide, pinned while the code scrolls; #4A4A4A so they
          // still read on the tile ground (their #2E2E2E disappears on it)
          "[counter-reset:line] [&_code>span]:inline-block [&_code>span]:min-w-full [&_code>span]:[counter-increment:line]",
          "[&_code>span]:before:sticky [&_code>span]:before:left-0 [&_code>span]:before:inline-block [&_code>span]:before:w-11 [&_code>span]:before:bg-tile [&_code>span]:before:pr-4 [&_code>span]:before:text-end [&_code>span]:before:text-ink-4 [&_code>span]:before:select-none [&_code>span]:before:content-[counter(line)]",
        )}
      >
        <pre className="m-0 pr-4">
          {/* sugar-high escapes the source and returns only its own spans */}
          <code dangerouslySetInnerHTML={{ __html: html }} />
        </pre>
      </div>
    </div>
  );
}

/** Mermaid as SVG at build time (beautiful-mermaid) on the tile ground. Borderless like the rest of
    the site: nodes are filled tiles (#262626), groups a lighter area (#191919, header #1E1E1E), and
    only connecting lines are drawn. Arrowheads and chart series take the figure's lead colours
    (`leadOf`): solid, unedged bars and lines. The library styles all of this through variables in
    its own unlayered <style> blocks, which Tailwind's layered utilities can't beat, so these
    overrides go into one more <style> at the end of the SVG, after all of the library's. */
const diagram = "custom-block flex w-full justify-center overflow-x-auto p-6 [&_svg]:h-auto [&_svg]:max-w-full";
const diagramStyle = (heat: number) =>
  `<style>svg{--_node-stroke:transparent;--_inner-stroke:transparent;--_group-fill:#191919;--_group-hdr:#1e1e1e;${leadOf(heat)
    .map((c, i) => `--xychart-color-${i}:var(--color-heat-${c});--xychart-bar-fill-${i}:var(--color-heat-${c});`)
    .join("")}}.xychart-bar{stroke-width:0}</style>`;

function Diagram({ content, heat = 0 }: { content: string; heat?: number }) {
  let svg: string;
  try {
    svg = renderMermaidSVG(content, {
      bg: "#141414",
      fg: "#e6e6e6",
      line: "#757575",
      muted: "#757575",
      surface: "#262626",
      // arrowheads and highlights: the figure's lead colour, as a hex (not the variable: the library
      // derives its chart series from it)
      accent: HEX[leadOf(heat)[0]],
      // next/font registers Geist under its own name, so the page's font applies inside the SVG
      font: "Geist",
      transparent: true,
    });
  } catch (cause) {
    // gantt, pie, mindmap and git graphs aren't supported: fail the build rather than ship a hole
    throw new Error(`A mermaid block can't be drawn: "${content.split("\n")[0]}"`, { cause });
  }
  // the library @imports its font from Google Fonts; the page already has Geist, so drop the request
  svg = svg.replace(/@import url\([^)]*\);?/g, "").replace(/<\/svg>\s*$/, `${diagramStyle(heat)}</svg>`);
  return <figure className={cn(frame, diagram)} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function PostImage({ src, alt, title }: { src: string; alt?: string; title?: string }) {
  return (
    <figure className="custom-block flex w-full flex-col gap-y-2">
      <div className="relative overflow-clip bg-tile">
        <Image src={src} alt={alt ?? ""} width={1920} height={1080} sizes="(min-width: 1024px) 846px, 100vw" className="h-auto w-full" />
      </div>
      {title ? <figcaption className={caption}>{title}</figcaption> : null}
    </figure>
  );
}

/** `> [!NOTE]` and the other GitHub alerts become mdxcn's Callout; a plain quote stays a quote. */
const calloutType = { note: "note", tip: "tip", important: "note", warning: "warning", caution: "danger" } as const;

function Blockquote({ as, children, ...rest }: ComponentProps<"blockquote"> & { as?: string }) {
  const type = as ? calloutType[as as keyof typeof calloutType] : undefined;
  if (type) return <Figure tag="callout" type={type} className="custom-block">{children}</Figure>;
  return (
    <blockquote {...rest} className="pl-6 text-f-h3-m text-ink-1 lg:text-f-h3">
      {children}
    </blockquote>
  );
}

const figures = Object.fromEntries(
  Object.keys(GRAPH_ADAPTERS).map((tag) => [
    tag,
    // the colour variables go on a wrapper: mdxcn's components pass only named props to their frame
    function MdxcnBlock({ heat, ...props }: Record<string, unknown> & { heat?: number }) {
      return (
        <div className="custom-block w-full" style={heat === undefined ? undefined : heatVars(heat)}>
          <Figure tag={tag} {...props} />
        </div>
      );
    },
  ]),
);

const components = {
  ...figures,
  pre: CodeBlock,
  mermaid: Diagram,
  img: PostImage,
  "image-block": ({ children }: { children?: ReactNode }) => <>{children}</>,
  // Comark's `language` and `filename` go to data attributes, not unknown attributes on <pre>
  fence: ({ language, filename, ...props }: ComponentProps<"pre"> & { language?: string; filename?: string }) => (
    <pre data-language={language} data-filename={filename} {...props} />
  ),
  blockquote: Blockquote,
};

// basement's article: 846px, 24px between blocks and 48px above an h2. The first paragraph is the
// lead at h3 size in #C4C4C4; body paragraphs are their 16/24 blog size in #E6E6E6.
const article = cn(
  "flex w-full flex-col items-start text-ink-2 lg:max-w-[846px]",
  "[&>*]:mt-6 [&>h2]:mt-12 [&>h3]:mt-10",
  "[&>p]:text-blog [&>p]:text-pretty [&>p]:text-ink-1",
  "[&>p:first-child]:text-f-h3-m [&>p:first-child]:text-ink-2 lg:[&>p:first-child]:text-f-h3",
  "[&>h2]:text-f-h2-m [&>h2]:text-balance [&>h2]:text-ink-1 lg:[&>h2]:text-f-h2",
  "[&>h3]:text-f-h3-m [&>h3]:text-balance [&>h3]:text-ink-1 lg:[&>h3]:text-f-h3",
  "[&>ul]:list-disc [&>ol]:list-decimal [&>ul,&>ol]:pl-5 [&>ul,&>ol]:text-blog [&>ul,&>ol]:text-ink-1",
  "[&>ul_ul,&>ol_ol,&>ul_ol,&>ol_ul]:mt-1 [&>ul_ul]:list-[circle] [&>ul_ul,&>ol_ol,&>ul_ol,&>ol_ul]:pl-5 [&_li]:mt-1 [&_li]:marker:text-ink-3",
  // the site is borderless: a `---` in a post is a section break of extra space, not a drawn rule
  "[&>hr]:mt-12 [&>hr]:w-full [&>hr]:border-0",
  // GFM tables: no row rules; the header in #757575 and 8px above and below each row keep them apart
  "[&>table]:w-full [&>table]:text-left [&>table]:text-f-p-m lg:[&>table]:text-f-p [&>table_th]:pb-2 [&>table_th]:text-ink-3",
  "[&>table_td]:py-2 [&>table_td]:pr-4 [&>table_td]:text-ink-1",
  // inline, anywhere in prose: bold in #E6E6E6, links underlined, code on the tile ground
  "[&>:is(p,ul,ol,h2,h3,blockquote,table)_strong]:font-bold [&>:is(p,ul,ol,h2,h3,blockquote,table)_strong]:text-ink-1",
  "[&>:is(p,ul,ol,blockquote,table)_a]:font-semibold [&>:is(p,ul,ol,blockquote,table)_a]:text-ink-1 [&>:is(p,ul,ol,blockquote,table)_a]:underline",
  "[&>:is(p,ul,ol,h2,h3,blockquote,table)_code]:rounded-md [&>:is(p,ul,ol,h2,h3,blockquote,table)_code]:bg-tile [&>:is(p,ul,ol,h2,h3,blockquote,table)_code]:px-1 [&>:is(p,ul,ol,h2,h3,blockquote,table)_code]:font-mono [&>:is(p,ul,ol,h2,h3,blockquote,table)_code]:text-f-p-m lg:[&>:is(p,ul,ol,h2,h3,blockquote,table)_code]:text-f-p",
  // footnotes: Comark's section at the end, kept small, its rule turned into space
  "[&>.footnotes]:mt-12 [&>.footnotes]:w-full [&>.footnotes]:text-f-p-m [&>.footnotes]:text-ink-3 lg:[&>.footnotes]:text-f-p [&>.footnotes_h2]:sr-only [&>.footnotes_hr]:hidden [&>.footnotes_ol]:list-decimal [&>.footnotes_ol]:pl-5",
);

export function PostBody({ post }: { post: Post }) {
  return <MarkdownDocument value={post.doc} components={components} transformNode={transformFor(post)} className={article} />;
}
