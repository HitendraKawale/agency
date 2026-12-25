import assert from "node:assert/strict";
import { test } from "node:test";
import { lengthOf, missing, postAddress, taggedLink, webAddress, type Channel } from "./channels";

const post = (channel: Channel, body: string, link = "") => ({ id: 12, channel, body, link });

test("a link gets its tags and keeps what it had", () => {
  assert.equal(taggedLink(post("linkedin", "", "blankinterfaces.com/work/ralsonics")), "https://blankinterfaces.com/work/ralsonics?utm_source=linkedin&utm_medium=social&utm_campaign=ralsonics&utm_content=post-12");
  assert.equal(taggedLink(post("x", "", "https://a.test/?q=1&utm_campaign=launch#top")), "https://a.test/?q=1&utm_campaign=launch&utm_source=x&utm_medium=social&utm_content=post-12#top");
  assert.equal(taggedLink(post("x", "", "")), "");
});

test("only web addresses count", () => {
  for (const bad of ["javascript:alert(1)", "mailto:a@b.test", "two words.com", "nodot", "https://user@evil.test"]) assert.equal(webAddress(bad), null, bad);
});

test("each channel counts its own way", () => {
  assert.equal(lengthOf(post("x", "a".repeat(256), "blankinterfaces.com")), 280);
  assert.equal(lengthOf(post("x", "See https://a.test/a-very-long-address-indeed-it-is now")), 4 + 23 + 4);
  assert.equal(lengthOf(post("x", "नम👍🏽")), 2 + 2, "Devanagari is one each, an emoji two whatever its parts");
  assert.equal(lengthOf(post("instagram", "abc", "blankinterfaces.com")), 3);
  assert.equal(missing(post("x", "a".repeat(257), "blankinterfaces.com")), "It is 1 character too long for X.");
  assert.equal(missing(post("linkedin", "a".repeat(257), "blankinterfaces.com")), null);
});

test("a post's address is on its own channel", () => {
  assert.equal(postAddress("x", "x.com/blank/status/1"), "https://x.com/blank/status/1");
  for (const [c, a] of [["x", "https://linkedin.com/posts/1"], ["x", "https://notx.com/1"], ["linkedin", "https://www.linkedin.com/"]] as const) assert.equal(postAddress(c, a), null, a);
});
