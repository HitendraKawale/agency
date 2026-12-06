import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Effect, Option, Schema } from "effect";
import { Complete, decodeBody } from "./body";

const decode = (text: string) => Effect.runPromise(decodeBody(text));

describe("the contact body", () => {
  test("fields are trimmed and cut to length, missing ones are empty, unknown ones dropped", async () => {
    const body = Option.getOrThrow(await decode(JSON.stringify({ name: "  Sam  ", email: "s@a.co", details: "x".repeat(3000), extra: 1 })));
    assert.equal(body.name, "Sam");
    assert.equal(body.details.length, 2000);
    assert.equal(body.company, "");
    assert.ok(!("extra" in body));
  });

  test("text that isn't a JSON object of strings is none", async () => {
    assert.ok(Option.isNone(await decode("not json")));
    assert.ok(Option.isNone(await decode(JSON.stringify({ name: 5 }))));
    assert.ok(Option.isNone(await decode("[]")));
  });

  test("a request needs a name, a real-looking email and details", () => {
    const base = { visit: "", website: "", company: "", name: "Sam", email: "s@a.co", details: "a site" };
    assert.equal(Schema.decodeUnknownExit(Complete)(base)._tag, "Success");
    assert.equal(Schema.decodeUnknownExit(Complete)({ ...base, email: "s@" })._tag, "Failure");
    assert.equal(Schema.decodeUnknownExit(Complete)({ ...base, name: "" })._tag, "Failure");
    assert.equal(Schema.decodeUnknownExit(Complete)({ ...base, details: "" })._tag, "Failure");
  });
});
