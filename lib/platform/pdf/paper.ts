// The paper colours for PDFs, which cannot read CSS custom properties. They are the Doop tokens --color-paper
// and --color-paper-ink (reference/doop/tokens.css); paper.test.ts fails if they drift.
export const paper = {
  ground: "#f1efeb",
  ink: "#171616",
  /** the frame's `color-mix(in srgb, paper-ink 62%, paper)`, for labels */
  ink2: "#6a6867",
} as const;
