import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Schema } from "effect";
import { compare } from "./compare";
import { Content, nextNumber, paymentAmounts, paymentLabel, planTotal, problems, span, starter, total } from "./content";
import { canAccept, momentOf, validUntil } from "./moment";

const line = (id: string, title: string, rupees: number | null, note = "") => ({ id, title, note, pricePaise: rupees === null ? null : rupees * 100 });
/** The proposal the Doop frames show: Lumen Clinics, ₹5,80,000, 6 Oct to 16 Dec. */
const lumen: Content = {
  ...starter("Booking site and patient app"),
  intro: "Half the calls to your front desk are people asking for a slot.",
  phases: [
    { id: "a", name: "Discovery", startIso: "2026-10-06", endIso: "2026-10-24", note: "", lines: [line("1", "Discovery and design", 90_000)] },
    { id: "b", name: "Build", startIso: "2026-10-28", endIso: "2026-11-29", note: "", lines: [line("2", "Booking site", 120_000), line("3", "Patient app", 140_000), line("4", "Booking backend", 120_000)] },
    { id: "c", name: "Launch", startIso: "2026-12-01", endIso: "2026-12-16", note: "", lines: [line("5", "Testing and launch", 110_000)] },
  ],
  validUntilIso: "2026-10-22",
};
const today = "2026-09-22";

describe("a proposal's content", () => {
  test("totals, payments and dates come from the scope", () => {
    assert.equal(total(lumen), 58_000_000);
    assert.deepEqual(paymentAmounts(lumen), [23_200_000, 17_400_000, 17_400_000]);
    assert.deepEqual(span(lumen), { startIso: "2026-10-06", endIso: "2026-12-16" });
    assert.deepEqual(lumen.payments.map(paymentLabel), ["40% to start", "30% at design sign-off", "30% at go-live"]);
  });

  test("payments add up to the total to the paisa", () => {
    const thirds: Content = { ...lumen, phases: [{ ...lumen.phases[0]!, lines: [{ ...line("1", "One", 1), pricePaise: 10_001 }] }], payments: [33, 33, 34].map((share, i) => ({ id: String(i), when: "x", share, aboutIso: null })) };
    assert.equal(paymentAmounts(thirds).reduce((a, b) => a + b, 0), 10_001);
  });

  test("a monthly price is worth its shortest run", () => {
    const c = { ...lumen, monthly: { pricePaise: 9_600_000, days: 8, months: 2 } };
    assert.equal(planTotal(c, "monthly"), 19_200_000);
    assert.equal(planTotal(c, "fixed"), 58_000_000);
  });

  test("a finished draft can go; an unfinished one says what is missing and where", () => {
    assert.deepEqual(problems(lumen, today), []);
    const said = (c: Content) => problems(c, today).map((p) => `${p.section}: ${p.text}`);
    assert.deepEqual(said({ ...lumen, payments: lumen.payments.slice(0, 2) }), ["payments: The shares add up to 70%, not 100%"]);
    assert.deepEqual(said({ ...lumen, phases: [{ ...lumen.phases[0]!, endIso: "2026-10-01", lines: [line("1", "Maps", null), line("2", "Site", 10)] }] }), ['scope: Price "Maps"', "dates: Discovery ends before it starts"]);
    assert.deepEqual(said({ ...lumen, validUntilIso: "2026-09-21" }), ["terms: It is valid until a date that has passed"]);
    assert.ok(said(starter("Site")).length > 4);
  });

  test("what the server accepts: whole paise, real dates", () => {
    const ok = (c: unknown) => Schema.decodeUnknownExit(Content)(c)._tag === "Success";
    assert.ok(ok(lumen));
    assert.ok(ok(starter("Site")));
    assert.ok(!ok({ ...lumen, validUntilIso: "2026-13-40" }));
    assert.ok(!ok({ ...lumen, monthly: { pricePaise: 1.5, days: 1, months: 1 } }));
    assert.ok(!ok({ ...lumen, phases: [{ ...lumen.phases[0], lines: [{ ...line("1", "x", 1), pricePaise: -1 }] }] }));
  });

  test("numbers: the client's initials, then the next free one", () => {
    assert.equal(nextNumber("Lumen Clinics", []), "LC-01");
    assert.equal(nextNumber("Lotus Cafe", ["LC-01", "LC-09", "ST-20"]), "LC-10");
    assert.equal(nextNumber("Tidal", []), "TI-01");
    assert.equal(nextNumber("टाइडल", []), "BL-01");
  });
});

describe("what changed since the last version", () => {
  const [discovery, build, launch] = lumen.phases as [Content["phases"][number], Content["phases"][number], Content["phases"][number]];

  test("price, the first payment, go live and a new line, and nothing else", () => {
    const v2: Content = { ...lumen, phases: [discovery, { ...build, lines: [...build.lines, line("6", "Hindi", 42_000, "Booking screens and the confirmation SMS")] }, { ...launch, endIso: "2026-12-20" }] };
    const { changes, also } = compare(lumen, v2);
    assert.deepEqual(
      changes.map((c) => [c.label, c.before, c.after, c.delta, c.tone]),
      [
        ["Price", "₹5,80,000", "₹6,22,000", "₹42,000 more", "attention"],
        ["To start", "₹2,32,000", "₹2,48,800", "Still 40%", "none"],
        ["Go live", "16 Dec", "20 Dec", "4 days later", "attention"],
        ["Hindi", "Not included", "Included", "Booking screens and the confirmation SMS", "good"],
      ],
    );
    assert.deepEqual(also, []);
  });

  test("a line taken out, and words changed elsewhere, are both said", () => {
    const { changes, also } = compare(lumen, { ...lumen, phases: [discovery, { ...build, lines: build.lines.slice(0, 2) }, launch], intro: "New words", revisions: "Three rounds." });
    assert.deepEqual(changes.at(-1), { label: "Booking backend", before: "Included", after: "Not included", delta: "It was ₹1,20,000", tone: "none" });
    assert.deepEqual(also, ["introduction", "terms"]);
  });

  test("the same version has no changes", () => assert.deepEqual(compare(lumen, structuredClone(lumen)), { changes: [], also: [] }));
});

describe("which screen the client sees", () => {
  const q = (dayIso: string) => ({ from: "client" as const, dayIso });
  const a = (dayIso: string) => ({ from: "crew" as const, dayIso });
  const at = (todayIso: string, turns: ReturnType<typeof q | typeof a>[] = [], more: Partial<Parameters<typeof momentOf>[0]> = {}) =>
    ({ accepted: false, stopped: false, version: 1, untilIso: "2026-10-01", turns, todayIso, ...more });

  test("the days they wait on us are added to the date", () => {
    assert.equal(validUntil("2026-10-01", [], "2026-09-20"), "2026-10-01");
    assert.equal(validUntil("2026-10-01", [q("2026-09-20"), a("2026-09-23")], "2026-09-24"), "2026-10-04");
    // asked twice before we answered: one wait, from the first
    assert.equal(validUntil("2026-10-01", [q("2026-09-20"), q("2026-09-22"), a("2026-09-23")], "2026-09-24"), "2026-10-04");
    // still waiting: it never runs out while we owe an answer
    assert.equal(validUntil("2026-10-01", [q("2026-09-30")], "2026-10-20"), "2026-10-21");
    // asked after it ended: asking doesn't bring it back
    assert.equal(validUntil("2026-10-01", [q("2026-10-05"), a("2026-10-09")], "2026-10-09"), "2026-10-01");
  });

  test("the moment follows the record", () => {
    assert.equal(momentOf(at("2026-09-20")), "read");
    assert.equal(momentOf(at("2026-09-20", [], { version: 2 })), "changed");
    assert.equal(momentOf(at("2026-09-20", [q("2026-09-20")])), "waiting");
    assert.equal(momentOf(at("2026-09-21", [q("2026-09-20"), a("2026-09-21")])), "answered");
    assert.equal(momentOf(at("2026-10-01")), "read", "the last day still counts");
    assert.equal(momentOf(at("2026-10-02")), "ended");
    assert.equal(momentOf(at("2026-10-05", [q("2026-10-05")])), "waiting", "asked for new dates");
    assert.equal(momentOf(at("2026-10-05", [], { stopped: true })), "stopped");
    assert.equal(momentOf(at("2026-10-05", [], { accepted: true })), "accepted");
  });

  test("it can be signed until its date, question or not, and not after", () => {
    assert.ok(canAccept(at("2026-09-20", [q("2026-09-20")])));
    assert.ok(canAccept(at("2026-10-01")));
    assert.ok(!canAccept(at("2026-10-02")));
    assert.ok(!canAccept(at("2026-10-05", [q("2026-10-05")])));
    assert.ok(!canAccept(at("2026-09-20", [], { stopped: true })));
  });
});
