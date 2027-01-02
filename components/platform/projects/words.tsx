// What someone wrote, as they meant it: **bold**, lists, links and [words](https://...). Nothing else is read as formatting, and
// it is drawn as elements, never as HTML, because clients write it. The text is stored and emailed as it was typed.
import type { ReactNode } from "react";
import { blocksOf, type Inline } from "@/lib/platform/words";
import { cn } from "@/lib/utils";

const draw = (all: readonly Inline[]): ReactNode[] =>
  all.map((p, i) =>
    p.kind === "link" ? (
      <a key={i} href={p.href} target="_blank" rel="noreferrer" className="break-words text-ink underline decoration-ink-4 underline-offset-4 hover:decoration-ink">
        {p.text}
      </a>
    ) : p.kind === "bold" ? (
      <strong key={i} className="font-semibold text-ink">{p.text}</strong>
    ) : (
      p.text
    ),
  );

export function Words({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("grid gap-2 break-words", className)}>
      {blocksOf(text).map((b, i) =>
        b.kind === "text" ? (
          <p key={i} className="whitespace-pre-wrap">{draw(b.inline)}</p>
        ) : b.kind === "bullets" ? (
          <ul key={i} className="grid list-disc gap-1 pl-5 marker:text-faint">{b.items.map((item, j) => <li key={j}>{draw(item)}</li>)}</ul>
        ) : (
          <ol key={i} start={b.from} className="grid list-decimal gap-1 pl-5 marker:text-faint">{b.items.map((item, j) => <li key={j}>{draw(item)}</li>)}</ol>
        ),
      )}
    </div>
  );
}
