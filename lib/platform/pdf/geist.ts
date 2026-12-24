// What every PDF is set in. The files are read from disk when a PDF is drawn, so next.config.ts ships them with the
// routes that draw one.
import { Font } from "@react-pdf/renderer";
import path from "node:path";

export const fontDir = path.join(process.cwd(), "lib/platform/pdf/fonts");

Font.register({
  family: "Geist",
  fonts: [
    { src: path.join(fontDir, "Geist-Regular.ttf"), fontWeight: 400 },
    { src: path.join(fontDir, "Geist-Medium.ttf"), fontWeight: 500 },
    { src: path.join(fontDir, "Geist-SemiBold.ttf"), fontWeight: 600 },
  ],
});
// words break where they would in the frame, never mid-word with a hyphen
Font.registerHyphenationCallback((word) => [word]);

/** The frames are drawn at 96 dpi and a PDF counts in points, so every size is the frame's pixels times 0.75. */
export const px = (n: number) => n * 0.75;
