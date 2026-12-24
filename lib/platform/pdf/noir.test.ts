import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { noir, wordmark } from "./noir";

const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
const css = read("app/globals.css");
const token = (name: string) => css.match(new RegExp(`--color-${name}: (#[0-9a-f]{3,6});`))?.[1]?.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3");

describe("noir", () => {
  it("is the site's tokens", () => {
    const names = { ground: "ground", surface: "surface", raised: "raised", ink: "ink", ink2: "ink-2", ink3: "ink-3", ink4: "ink-4", paperInk: "paper-ink" } as const;
    for (const [key, name] of Object.entries(names)) assert.equal(noir[key as keyof typeof noir], token(name), name);
  });
  it("draws the wordmark the pages show", () => {
    assert.equal(wordmark, read("public/platform/wordmark.svg").match(/ d="([^"]+)"/)?.[1]);
  });
});
