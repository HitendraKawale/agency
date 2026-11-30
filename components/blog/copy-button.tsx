"use client";
// basement's code-block copy button: top right of the caption row, shown on hover (and on focus, so
// a keyboard reaches it). Swaps to a check for 1.5s after copying.
import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={copied ? "Copied" : "Copy code"}
      className="absolute top-0 right-3 z-10 text-ink-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-visible:opacity-100"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}
