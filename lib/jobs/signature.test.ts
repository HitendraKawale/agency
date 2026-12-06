import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { sign, verify } from "./signature";

const NOW = Date.parse("2026-12-06T09:00:00Z");

describe("the tick signature", () => {
  test("a fresh signature with the secret passes", () => {
    assert.equal(verify(sign("s3cret", NOW - 1_000), "s3cret", NOW), true);
  });

  test("the wrong secret, a stale time, a changed time or no header fails", () => {
    assert.equal(verify(sign("guess", NOW), "s3cret", NOW), false);
    assert.equal(verify(sign("s3cret", NOW - 6 * 60_000), "s3cret", NOW), false);
    assert.equal(verify(sign("s3cret", NOW).replace(`t=${NOW}`, `t=${NOW + 1}`), "s3cret", NOW), false);
    assert.equal(verify(null, "s3cret", NOW), false);
    assert.equal(verify("t=1,v1=zz", "s3cret", NOW), false);
  });
});
