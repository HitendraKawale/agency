// A broadcast's words, its list and its unsubscribe link.
import assert from "node:assert/strict";
import { test } from "node:test";
import { peopleIn, takes, type Person } from "./audience";
import { missing, opening, paragraphs, subjectFor } from "./body";
import { readToken, unsubscribeToken } from "./link";

test("a body is paragraphs of lines, with its links and the reader's first name", () => {
  const [hi, two, ...rest] = paragraphs("Hi {first name},\n\nRead https://blank.test/a.\nOr [the short one](https://blank.test/b), if you like.\n\n\n", "Dr. Priya Shetty");
  assert.deepEqual(hi, [[{ text: "Hi Priya," }]]);
  assert.deepEqual(two, [
    [{ text: "Read " }, { text: "https://blank.test/a", href: "https://blank.test/a" }, { text: "." }],
    [{ text: "Or " }, { text: "the short one", href: "https://blank.test/b" }, { text: ", if you like." }],
  ]);
  assert.equal(rest.length, 0);
});

test("an address may have brackets of its own", () => {
  const href = "https://blank.test/Slot_(clinic)";
  assert.deepEqual(paragraphs(`([slots](${href}))`, "A"), [[[{ text: "(" }, { text: "slots", href }, { text: ")" }]]]);
  assert.equal(missing({ subject: "Hi", body: `[slots](${href})` }), null);
});

test("a subject has the reader's first name too", () => assert.equal(subjectFor("{first name}, a note", "Dr. Priya Shetty"), "Priya, a note"));

test("only web and mail addresses become links, and a name can't add one", () => {
  assert.deepEqual(paragraphs("[x](javascript:alert(1))", "A").flat(2).filter((r) => r.href), []);
  assert.deepEqual(paragraphs("Hi {first name}", "https://bad.test"), [[[{ text: "Hi https://bad.test" }]]]);
});

test("the opening skips the greeting", () => assert.equal(opening("Hi {first name},\n\nA short note.", "Priya"), "A short note."));

test("it can't go without a subject, words and links that lead somewhere", () => {
  assert.equal(missing({ subject: "Hi", body: "There" }), null);
  for (const b of [{ subject: " ", body: "There" }, { subject: "Hi", body: "\n" }, { subject: "Hi", body: "[here](https://)" }]) assert.ok(missing(b));
  const says = (body: string) => missing({ subject: "Hi", body });
  for (const bad of ["[our work](https://https://blank.test/w)", "[our work](www.blank.test)", "[our work](/w)", "[our work]( https://blank.test )", "[our work](https://blank)", "[our work](mailto:aryan)", "[x](javascript:alert(1))", "https://https://blank.test/w", "[a](https://blank.test) and [b](blank.test)"]) assert.equal(says(bad), "One of its links goes nowhere.", bad);
  for (const good of ["[our work](https://blank.test/w)", "[write](mailto:aryan@blank.test)", "Read https://blank.test/a, or not (see [1]).", "[one](https://blank.test/a)[two](http://blank.test/b?c=d#e)", "[{first name}](https://blank.test)"]) assert.equal(says(good), null, good);
});

test("one person for each address, less who left", () => {
  const p = (email: string, as: Person["as"], name = email): Person => ({ email, name, of: null, as });
  const lists = { clients: [p("a@x.test", "client", "First"), p("a@x.test", "client", "Second"), p("b@x.test", "client")], referrers: [p("a@x.test", "referrer"), p("c@x.test", "referrer")], left: ["b@x.test"] };
  assert.deepEqual(peopleIn("clients", lists).people.map((x) => x.name), ["First"]);
  assert.deepEqual(peopleIn("everyone", lists).people.map((x) => [x.email, x.as]), [["a@x.test", "client"], ["c@x.test", "referrer"]]);
  assert.deepEqual(peopleIn("everyone", lists).left.map((x) => x.email), ["b@x.test"]);
  assert.deepEqual([takes(5), takes(38), takes(61)], [null, "They go out over about 8 minutes.", "60 go out a day, so it takes 2 days."]);
});

test("the unsubscribe link reads back only as it was signed", () => {
  process.env.BETTER_AUTH_SECRET = "a secret for the test";
  const token = unsubscribeToken("Priya@Lumen.test ", 7);
  assert.deepEqual(readToken(token), { email: "priya@lumen.test", broadcastId: 7 });
  assert.deepEqual(readToken(unsubscribeToken("a@b.test", null)), { email: "a@b.test", broadcastId: null });
  const other = unsubscribeToken("someone@else.test", 7);
  for (const bad of ["", "x", token.slice(0, -2), `${other.split(".")[0]}.${token.split(".")[1]}`, `${token}.x`]) assert.equal(readToken(bad), null);
});
