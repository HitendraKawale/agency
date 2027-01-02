import assert from "node:assert/strict";
import { test } from "node:test";
import { linkName, onlyLink } from "./link-name";

test("a pasted link is named from its address", () => {
  const names: [string, string][] = [
    ["https://www.figma.com/design/AbC123/Booking-flow-v2?node-id=1-2", "Booking flow v2"],
    ["https://www.figma.com/files/recent", "Figma"],
    ["https://github.com/example/lumen-booking", "lumen-booking"],
    ["https://github.com/example/lumen-booking/pull/48/files", "lumen-booking, pull request 48"],
    ["https://github.com/example/lumen-booking/tree/main", "lumen-booking"],
    ["https://docs.google.com/spreadsheets/d/1aB/edit#gid=0", "Google Sheet"],
    ["https://drive.google.com/drive/folders/1aB", "Google Drive folder"],
    ["https://www.notion.so/team/Launch-plan-0123456789abcdef0123456789abcdef", "Launch plan"],
    ["https://www.loom.com/share/0a1b2c", "Loom video"],
    ["https://example.com/press/brand-guidelines.html", "brand guidelines"],
    ["https://example.com/", "example.com"],
    ["https://example.com/p/8f3a91bc77", "example.com"],
    ["https://example.com/%E0%A4%A", "example.com"],
  ];
  for (const [url, name] of names) assert.equal(linkName(url), name, url);
});

test("only a whole https address counts as a link", () => {
  assert.equal(onlyLink(" https://example.com/a \n"), "https://example.com/a");
  for (const text of ["see https://example.com", "http://example.com", "javascript:alert(1)", "example.com", ""]) assert.equal(onlyLink(text), null, text);
});
