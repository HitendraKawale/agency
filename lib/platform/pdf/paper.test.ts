import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { paper } from "./paper";

const tokens = readFileSync(new URL("../../../reference/doop/tokens.css", import.meta.url), "utf8");
const token = (name: string) => tokens.match(new RegExp(`--${name}:(#[0-9a-f]{6})`))?.[1];
const mix = (a: string, b: string, share: number) =>
  `#${[1, 3, 5]
    .map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * share + parseInt(b.slice(i, i + 2), 16) * (1 - share)))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;

describe("paper", () => {
  it("is the pinned paper tokens", () => {
    assert.equal(paper.ground, token("color-paper"));
    assert.equal(paper.ink, token("color-paper-ink"));
    assert.equal(paper.ink2, mix(paper.ink, paper.ground, 0.62));
  });
});
