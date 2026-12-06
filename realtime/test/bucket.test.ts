import assert from "node:assert/strict";
import { test } from "node:test";
import { fullAt, level, refund, take, type Rule } from "../bucket";

const rule: Rule = { capacity: 3, seconds: 600 }; // the contact form's IP rule: 3 sends, refilled over 10 minutes

test("a new bucket is full and takes `capacity` in a burst, then refuses", () => {
  let bucket;
  for (let i = 0; i < 3; i++) {
    const r = take(bucket, rule, 0);
    assert.equal(r.allowed, true);
    bucket = r.bucket;
  }
  const refused = take(bucket, rule, 0);
  assert.equal(refused.allowed, false);
  assert.equal(refused.bucket.tokens, 0, "a refused take spends nothing");
});

test("tokens refill with time, never past capacity", () => {
  const empty = { tokens: 0, at: 0 };
  assert.equal(level(empty, rule, 200_000), 1); // a third of 10 minutes is one token
  assert.equal(level(empty, rule, 60 * 60 * 1000), 3);
  assert.equal(take(empty, rule, 199_999).allowed, false);
  assert.equal(take(empty, rule, 200_000).allowed, true);
});

test("a refund gives back the token a take spent", () => {
  const spent = take(undefined, rule, 0).bucket;
  assert.equal(spent.tokens, 2);
  assert.equal(refund(spent, rule, 0).tokens, 3);
  assert.equal(refund({ tokens: 3, at: 0 }, rule, 0).tokens, 3, "never past capacity");
});

test("fullAt is when the bucket holds capacity again, so the alarm can delete it then", () => {
  const bucket = { tokens: 1, at: 1_000 };
  const at = fullAt(bucket, rule);
  assert.equal(at, 1_000 + 400_000);
  assert.equal(level(bucket, rule, at), 3);
  assert.ok(level(bucket, rule, at - 1) < 3);
  assert.equal(fullAt({ tokens: 3, at: 5 }, rule), 5, "a full bucket can go at once");
});
