import assert from "node:assert/strict";
import { test } from "node:test";
import { clientFixture } from "@/lib/platform/fixtures/client";
import { contractFixture } from "@/lib/platform/fixtures/contract";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { projectFixture } from "@/lib/platform/fixtures/project";
import { addDays } from "@/lib/platform/format";
import { moneySummary } from "@/lib/platform/money";
import { forTheirEyes, liveWith, needLine, sentLine, settle, talkOn, titlesOf, aboutLine, type Act, type Deed, type DeskBase, type Side } from "./desk";

const todayIso = "2026-12-02";
function base(id: string): DeskBase {
  const row = pipelineFixture(todayIso).rows.find((r) => r.id === id)!;
  const overview = clientFixture(row, todayIso);
  return { facts: projectFixture(row, todayIso), money: overview.money ?? null, changes: overview.forClient?.changes ?? [], record: contractFixture(id, todayIso), todayIso };
}
let n = 0;
const did = (act: Act, by: Side = "client"): Deed => ({ id: `d${++n}`, by, who: by === "client" ? "priya" : "aryan", iso: todayIso, time: "12:00", ...act });
const lumen = base("lumen-clinics");
const say = (text: string, about: string | null = null): Act => ({ kind: "say", text, about, pieces: [] });
const invoice = lumen.money!.invoices[0]!;

test("their turn is what moves the launch first, then money, then what we need soon", () => {
  assert.deepEqual(settle(lumen, []).turns.map((t) => t.id), ["hindi", "pay-14", "Clinic photos"]);
});

test("agreeing to a change moves the launch, adds its price and starts the work on its branch", () => {
  const before = settle(lumen, []);
  const after = settle(lumen, [did({ kind: "answer", change: "hindi", yes: true })]);
  assert.equal(after.liveIso, addDays(before.liveIso!, 4));
  const sum = (d: typeof after) => moneySummary(d.money!, todayIso).totalPaise;
  assert.equal(sum(after) - sum(before), 4_956_000);
  assert.deepEqual([after.history[0]!.branch, after.history[0]!.merges], ["hindi", undefined]);
  assert.equal(after.branches.find((b) => b.id === "hindi")!.state, "active");
  assert.ok(!after.turns.some((t) => t.id === "hindi"));
});

test("a line comes home on the second yes, and \"not yet\" sends it back to us", () => {
  const yes = did({ kind: "answer", change: "hindi", yes: true });
  const ready = did({ kind: "ready", strand: "hindi" }, "crew");
  const back = did({ kind: "say", text: "The SMS is still English", about: "Hindi on the booking flow", pieces: [], back: "hindi" });
  const right = did({ kind: "right", strand: "hindi" });
  const at = (...d: Deed[]) => settle(lumen, d).strands.find((s) => s.id === "hindi")!.stage;
  assert.equal(at(), "priced");
  assert.equal(at(yes), "building");
  // nothing skips a step: it can't be ready before a yes, or right before it is ready
  assert.equal(at(ready), "priced");
  assert.equal(at(yes, right), "building");
  assert.equal(at(yes, ready), "ready");
  assert.equal(at(yes, ready, back), "building");
  assert.equal(at(yes, ready, back, right), "building");
  // what they sent back is open until they have it to try again, and whoever says so isn't who built it
  assert.equal(settle(lumen, [yes, ready, back]).open.length, 1);
  assert.equal(settle(lumen, [yes, ready, back, did({ kind: "ready", strand: "hindi" }, "crew")]).open.length, 0);
  assert.equal(settle(lumen, [yes, ready]).strands.find((s) => s.id === "hindi")!.who, "mayank");
  const home = settle(lumen, [yes, ready, back, did({ kind: "ready", strand: "hindi" }, "crew"), right]);
  assert.equal(home.strands.find((s) => s.id === "hindi")!.stage, "in");
  assert.equal(home.history[0]!.merges, "hindi");
  assert.equal(home.money!.toInvoice.at(-1)!.label, "ready to invoice");
  // and trying it is their turn while it is ready
  assert.ok(settle(lumen, [yes, ready]).turns.some((t) => t.id === "try-hindi"));
  assert.ok(!settle(lumen, [yes, ready, back]).turns.some((t) => t.id === "try-hindi"));
});

test("work that is in the contract needs no price, only the yes at the end", () => {
  const sms = (d: Deed[]) => settle(lumen, d).strands.find((s) => s.id === "sms")!;
  assert.deepEqual([sms([]).stage, sms([]).change, sms([]).who], ["building", null, "mayank"]);
  const ready = did({ kind: "ready", strand: "sms" }, "crew");
  assert.equal(sms([ready, did({ kind: "right", strand: "sms" })]).stage, "in");
});

test("a no changes neither the day nor the price, and the last answer is the one that counts", () => {
  const no = did({ kind: "answer", change: "hindi", yes: false });
  assert.equal(settle(lumen, [no]).liveIso, settle(lumen, []).liveIso);
  const turned = settle(lumen, [did({ kind: "answer", change: "hindi", yes: true }), no]);
  assert.equal(turned.changes[0]!.answer, "no");
  assert.equal(turned.history.filter((c) => c.text.includes("to Hindi on")).length, 1);
});

test("asking about a change makes it our turn, and our answer gives it back", () => {
  const asked = did(say("Can it be Kannada too?", "Hindi on the booking flow"));
  const waiting = settle(lumen, [asked]);
  assert.ok(!waiting.turns.some((t) => t.id === "hindi"));
  assert.equal(waiting.open.length, 1);
  const back = settle(lumen, [asked, did(say("Yes, ₹12,000 more.", "Hindi on the booking flow"), "crew")]);
  assert.ok(back.turns.some((t) => t.id === "hindi"));
  assert.equal(back.open.length, 0);
});

test("an answer about something else doesn't close a question", () => {
  assert.equal(settle(lumen, [did(say("When?", "Launch")), did(say("Hello"), "crew")]).open.length, 1);
  // two things about nothing in particular: answering one leaves the other, and a note to nobody answers neither
  const [one, two] = [did(say("It's blank")), did(say("Friday?"))];
  assert.equal(settle(lumen, [one, two, did(say("By the way"), "crew")]).open.length, 2);
  assert.deepEqual(settle(lumen, [one, two, did({ kind: "say", text: "Yes", about: null, pieces: [], to: two.id }, "crew")]).open.map((o) => o.id), [one.id]);
});

test("saying it is paid isn't being paid: only our record moves the money", () => {
  const paid = (d: Deed[]) => moneySummary(settle(lumen, d).money!, todayIso).paidPaise;
  const claim = did({ kind: "paid", invoice: invoice.id, reference: "HDFC9" });
  const claimed = settle(lumen, [claim]);
  assert.equal(paid([claim]), paid([]));
  assert.equal(claimed.claims.get(invoice.id), "HDFC9");
  assert.ok(!claimed.turns.some((t) => t.kind === "pay"));
  const seen = [claim, did({ kind: "received", invoice: invoice.id }, "crew")];
  assert.ok(paid(seen) > paid([]));
  assert.equal(settle(lumen, seen).claims.size, 0);
  assert.equal(paid([...seen, did({ kind: "received", invoice: invoice.id }, "crew")]), paid(seen));
});

test("the day a change promises is the day it goes live, when the work has moved too", () => {
  for (const days of [0, 3, 10]) {
    const moved = did({ kind: "move", task: "Handover letter", days }, "crew");
    const before = settle(lumen, [moved]);
    assert.equal(settle(lumen, [moved, did({ kind: "answer", change: "hindi", yes: true })]).liveIso, liveWith(before, before.changes[0]!), String(days));
  }
});

test("a problem they told us about closes when we mend it, or when they sign off what it was about", () => {
  const told = did({ kind: "say", text: "White page", about: "Staging sign-off", pieces: [], broken: true });
  const state = (d: Deed[]) => settle(lumen, d).problems[0]!.state;
  assert.equal(state([told]), "open");
  assert.equal(state([told, did({ kind: "fixed", problem: told.id }, "crew")]), "fixed");
  assert.equal(state([told, did({ kind: "need", task: "Staging sign-off", pieces: [] })]), "fixed");
});

test("signing freezes the version they read", () => {
  const halden = base("halden-coffee");
  assert.deepEqual(settle(halden, []).turns.map((t) => t.kind), ["sign"]);
  const done = settle(halden, [did({ kind: "sign", version: 2, name: "Ritika Menon", company: "Halden Coffee", path: "M1 1 L2 2" })]);
  assert.equal(done.record!.signed!.version, 2);
  assert.equal(done.turns.length, 0);
  // and its price and its days are there from then on
  assert.equal(moneySummary(done.money!, todayIso).totalPaise, 48_000_000);
  assert.ok(done.liveIso);
  // Lumen's is signed already: a second signature changes nothing
  assert.equal(settle(lumen, [did({ kind: "sign", version: 1, name: "X", company: "Y", path: "M1 1 L2 2" })]).record!.signed!.version, 3);
});

test("work moved there and back leaves no line in the history", () => {
  const move = (days: number) => did({ kind: "move", task: "Clinic photos", days });
  assert.equal(settle(lumen, [move(2), move(-2)]).history.length, lumen.facts.history.length);
  assert.equal(settle(lumen, [move(2), move(1)]).history.length, lumen.facts.history.length + 1);
});

test("a reaction counts a person once and goes when they take it back", () => {
  const react = (on: boolean) => did({ kind: "react", commit: "x", emoji: "🎉", on });
  assert.deepEqual(settle(lumen, [react(true), react(true)]).feelings.get("x"), [{ emoji: "🎉", who: ["priya"] }]);
  assert.deepEqual(settle(lumen, [react(true), react(false)]).feelings.get("x"), []);
});

test("the client is never sent what the crew keep to themselves", () => {
  for (const id of ["lumen-clinics", "halden-coffee"]) {
    const { facts } = base(id);
    assert.ok(facts.history.some((c) => c.inside), id);
    assert.ok(!JSON.stringify(forTheirEyes(facts)).match(/bounced|opened version|Reminded|referred/), id);
  }
});

test("the lines read as sentences", () => {
  assert.equal(needLine(3, " first"), "Three things need you first.");
  assert.equal(needLine(0), "Nothing needs you.");
  const p = (kind: "image" | "voice") => ({ id: "1", name: "a", kind });
  assert.equal(sentLine([p("image"), p("image"), p("voice")]), "Sent 2 photos and a voice note");
});

test("what is asked about a line of the contract stays under it, with its answers, when the line is renamed", () => {
  const first = did(say("Two rewards?", aboutLine("Loyalty app")));
  const reply = { ...did(say("Yes."), "crew"), to: first.id } as Deed;
  const more = did(say("And three?", aboutLine("Loyalty and rewards")));
  const other = did(say("By card?", aboutLine("Payments")));
  const { said } = settle(lumen, [first, other, reply, more]);
  const line = (title: string) => ({ content: { phases: [{ lines: [{ id: "loyalty", title }] }] } });
  const titles = titlesOf({ versions: [line("Loyalty app"), line("Loyalty and rewards")] } as never, "loyalty", "Loyalty and rewards");
  const ids = (abouts: string[]) => talkOn(said, abouts).map((m) => m.id);
  assert.deepEqual(ids(titles.map(aboutLine)), [first.id, reply.id, more.id]);
  assert.deepEqual(ids([aboutLine("Payments")]), [other.id]);
});
