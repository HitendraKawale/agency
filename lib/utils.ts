import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"
import type { CSSProperties } from "react"

// globals.css adds basement's type scale as font sizes (`text-f-h2`, `text-f-p-m`, `text-blog`).
// Without this, tailwind-merge reads them as colours and drops them next to `text-ink-*`.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["f-h0", "f-h0-m", "f-h1", "f-h1-m", "f-h2", "f-h2-m", "f-h3", "f-h3-m", "f-h4", "f-h4-m", "f-p", "f-p-m", "blog"] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Inline CSS custom properties, typed: `style={vars({ "--a": 5.71 })}`. */
export function vars(v: Record<`--${string}`, string | number>, rest?: CSSProperties): CSSProperties {
  return { ...v, ...rest } as CSSProperties
}
