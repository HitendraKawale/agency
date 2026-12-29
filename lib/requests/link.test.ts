import assert from "node:assert/strict";
import { before, test } from "node:test";
import { chooseToken, readChooseToken } from "./link";

const T = new Date("2026-12-30T08:32:00Z");
const day = 24 * 3_600_000;

before(() => {
  process.env.BETTER_AUTH_SECRET ??= "test-secret-for-links";
});

test("a link reads back as its request and address, lowercase", () => {
  const token = chooseToken(11, " Hello@AryanK.space ", T);
  assert.deepEqual(readChooseToken(token, new Date(T.getTime() + 60_000)), { requestId: 11, email: "hello@aryank.space", at: T });
});

test("it works for 7 days, not before it was made and not after", () => {
  const token = chooseToken(11, "a@b.co", T);
  assert.ok(readChooseToken(token, new Date(T.getTime() + 7 * day)));
  assert.equal(readChooseToken(token, new Date(T.getTime() + 7 * day + 1)), null);
  assert.equal(readChooseToken(token, new Date(T.getTime() - 1)), null);
});

test("a link someone edited, or made with another purpose's signature, is refused", () => {
  const token = chooseToken(11, "a@b.co", T);
  const [payload, sig] = token.split(".");
  const other = Buffer.from(`12:${T.getTime()}:a@b.co`).toString("base64url");
  assert.equal(readChooseToken(`${other}.${sig}`, T), null);
  assert.equal(readChooseToken(`${payload}.${sig}x`, T), null);
  assert.equal(readChooseToken(`${payload}`, T), null);
  assert.equal(readChooseToken("", T), null);
});
