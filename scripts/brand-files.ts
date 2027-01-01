// Writes public/brand from content/brand.ts: each mark as SVG and a 2400px PNG in white and black, the
// colours as CSS and JSON, and one zip for each library, which also carries its downloadable films.
//   pnpm brand:files
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import sharp from "sharp";
import { colours, inks, libraries, markFile, svgOf, zipOf, type Library } from "../content/brand";

const pub = join(__dirname, "../public");

const css = [
  ":root {",
  ...colours.depth.map((hex, i) => `  --depth-${i}: ${hex};`),
  ...colours.heat.map((c) => `  --heat-${c.name.toLowerCase()}: ${c.hex};`),
  ...colours.neutral.map((c) => `  --${c.name.toLowerCase()}: ${c.hex};`),
  "}",
  "",
].join("\n");

async function write(lib: Library) {
  const dir = join(pub, "brand", lib.id);
  mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  for (const m of lib.marks)
    for (const ink of inks) {
      const svg = svgOf(m, ink.hex);
      const [s, p] = [join(pub, markFile(lib.id, m, ink.id, "svg")), join(pub, markFile(lib.id, m, ink.id, "png"))];
      writeFileSync(s, `${svg}\n`);
      await sharp(Buffer.from(svg), { density: (72 * 2400) / m.width }).resize({ width: 2400 }).png().toFile(p);
      files.push(s, p);
    }
  if (lib.colours) {
    writeFileSync(join(dir, "colours.css"), css);
    writeFileSync(join(dir, "colours.json"), `${JSON.stringify(colours, null, 2)}\n`);
    files.push(join(dir, "colours.css"), join(dir, "colours.json"));
  }
  const films = [lib.lead, ...(lib.motion ?? []).flat()].filter((f) => f?.kind === "film" && f.download);
  files.push(...films.map((f) => join(pub, f!.src)));

  // the files sit in one folder inside the zip, so unpacking never spills over the desktop
  const tmp = mkdtempSync(join(tmpdir(), "brand-"));
  const inner = join(tmp, lib.name);
  mkdirSync(inner);
  for (const f of files) copyFileSync(f, join(inner, basename(f)));
  const zip = join(pub, zipOf(lib.id));
  rmSync(zip, { force: true });
  execFileSync("zip", ["-rqX", zip, lib.name], { cwd: tmp });
  rmSync(tmp, { recursive: true });
  console.log(lib.name, files.length, "files");
}

// this package is CommonJS, where a file can't await at its top level
void Promise.all(libraries.map(write));
