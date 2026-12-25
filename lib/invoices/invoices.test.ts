import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { starter, type Content } from "@/lib/proposals/content";
import { billables } from "./billable";
import { noBilling, noBusiness, tidyBusiness, wrongBilling, wrongBusiness } from "./details";
import { nextSeq, numberOf, yearLabel, yearOf } from "./number";
import { factsFor, titleFrom } from "./record";
import { missingFrom, sheetOf } from "./sheet";
import { owed, stateOf, tdsOn } from "./status";

const content: Content = {
  ...starter("Booking site"),
  phases: [{ id: "build", name: "Build", startIso: null, endIso: null, note: "", lines: [{ id: "a", title: "Site", note: "", pricePaise: 1_00_001_00 }] }],
};
const agreed = { number: "LC-02", content, plan: "fixed" as const };

describe("invoice numbers", () => {
  it("turn over on 1 April", () => {
    assert.deepEqual([yearOf("2027-03-31"), yearOf("2027-04-01"), yearLabel(2099)], [2026, 2027, "2099-00"]);
    assert.equal(numberOf("invoice", 2026, 4), "INV-26-27/004");
    assert.equal(numberOf("credit", 2026, 1000), "CN-26-27/1000");
  });
  it("carry on from the last one, or from where Settings says when there is none this year", () => {
    const start = { year: 2026, seq: 12 };
    assert.deepEqual([nextSeq("invoice", 2026, null, start), nextSeq("invoice", 2026, 14, start), nextSeq("invoice", 2027, null, start), nextSeq("credit", 2026, null, start)], [12, 15, 1, 1]);
  });
});

describe("an invoice's state", () => {
  const s = { totalPaise: 100, creditedPaise: 0, receivedPaise: 0, tdsPaise: 0, dueIso: "2026-12-10" };
  const on = (more: Partial<typeof s>, today = "2026-12-10") => stateOf({ ...s, ...more }, today);
  it("follows what is owed and the date", () => {
    assert.equal(stateOf({ ...s, dueIso: null }, "2027-01-01"), "draft");
    assert.equal(on({}), "issued");
    assert.equal(on({}, "2026-12-11"), "overdue");
    assert.equal(on({ receivedPaise: 40 }), "part");
    assert.equal(on({ receivedPaise: 40 }, "2026-12-11"), "overdue");
    assert.equal(on({ receivedPaise: 90, tdsPaise: 10 }, "2027-01-01"), "paid");
    assert.equal(on({ creditedPaise: 100 }, "2027-01-01"), "credited");
    assert.equal(on({ creditedPaise: 60, receivedPaise: 40 }), "paid");
    assert.equal(owed({ ...s, creditedPaise: 20, receivedPaise: 30, tdsPaise: 1 }), 49);
  });
  it("expects TDS to the rupee, and nothing while the rate isn't known", () => {
    assert.deepEqual([tdsOn(14_250_00, 2), tdsOn(33_333_33, 1), tdsOn(100_00, 0), tdsOn(100_00, null)], [285_00, 333_00, 0, null]);
  });
});

describe("what can be invoiced", () => {
  it("is each payment without a live invoice, to the paisa of the price", () => {
    const all = billables(agreed, []);
    assert.deepEqual(all.map((b) => b.amountPaise), [40_000_40, 30_000_30, 30_000_30]);
    assert.equal(all.reduce((sum, b) => sum + b.amountPaise, 0), 1_00_001_00);
    assert.equal(all[0]?.description, "Booking site, 40% to start");
    assert.equal(all[0]?.note, "40% of ₹1,00,001, proposal LC-02.\nStill to come: ₹30,000.30 at design sign-off and ₹30,000.30 at go-live.");
    assert.deepEqual(billables(agreed, ["start", "golive"]).map((b) => b.paymentId), ["design"]);
  });
  it("is the next month of a monthly plan, and one whose invoice was credited in full", () => {
    const monthly = { ...agreed, plan: "monthly" as const, content: { ...content, monthly: { pricePaise: 1_60_000_00, days: 12, months: 4 } } };
    assert.deepEqual(billables(monthly, []).map((b) => b.title), ["Month 1"]);
    assert.deepEqual(billables(monthly, ["month:1", "month:3"]).map((b) => b.title), ["Month 2", "Month 4"]);
  });
});

describe("a change they accepted", () => {
  const changes = [{ id: 7, title: "Hindi on the booking flow", basis: "Version 3, Booking flow: English only", pricePaise: 42_000_00, answeredBy: "Dr. Priya Shetty", answeredIso: "2026-12-03" }];
  const monthly = { ...agreed, plan: "monthly" as const, changes, content: { ...content, monthly: { pricePaise: 1_60_000_00, days: 12, months: 4 } } };
  it("is billed once on either plan, after what the proposal says, and moves none of it", () => {
    assert.deepEqual(billables({ ...agreed, changes }, []).map((b) => [b.paymentId, b.amountPaise]), [["start", 40_000_40], ["design", 30_000_30], ["golive", 30_000_30], ["change:7", 42_000_00]]);
    assert.deepEqual(billables({ ...agreed, changes }, ["start", "design", "golive", "change:7"]), []);
    assert.deepEqual(billables(monthly, ["month:1"]).map((b) => [b.paymentId, b.monthly]), [["month:2", true], ["change:7", false]]);
    assert.deepEqual(billables(monthly, ["change:7"]).map((b) => b.paymentId), ["month:1"]);
  });
  it("says on the invoice who accepted it, when, and which line it isn't in", () => {
    const [bill] = billables({ ...agreed, changes }, ["start", "design", "golive"]);
    assert.equal(bill?.note, "A change to proposal LC-02, accepted by Dr. Priya Shetty on 3 Dec 2026.\nNot covered by version 3, Booking flow: English only.");
  });
});

describe("the sheet", () => {
  const business = { ...noBusiness, legalName: "Name Surname", address: "12 Example Road,\nPune 411000", accountName: "NAME SURNAME", bank: "Example Bank", account: "000000000000", ifsc: "EXMP0000000" };
  const billing = { ...noBilling, name: "Lumen Clinics Pvt. Ltd.", address: "14 Example Road, Bengaluru" };
  const facts = (b = business, c = billing) =>
    factsFor({ title: "To start", lines: [{ description: "Booking site, 40% to start", amountPaise: 14_250_00 }], note: "One.\n\nTwo.", poNumber: "PO/7", dueDays: 7, number: null, issuedIso: "2026-12-28", business: b, billing: c, contactEmail: "priya@lumen.test" });
  it("says what the invoice says, and is a draft until it has a number", () => {
    const s = sheetOf(facts());
    assert.deepEqual(s.meta, ["Invoice no: Draft", "Issue date: 28/12/2026", "Due date: 04/01/2027"]);
    assert.deepEqual(s.from.map((l) => l.text), ["Blank", "Contact: Name Surname", "Address: 12 Example Road,", "Pune 411000"]);
    assert.deepEqual(s.to.map((l) => l.text), ["Lumen Clinics Pvt. Ltd.", "priya@lumen.test", "14 Example Road, Bengaluru", "PO: PO/7"]);
    assert.deepEqual([s.total, s.note], [{ label: "Total", amount: "₹14,250.00" }, ["One.", "Two."]]);
    assert.match(s.foot, /not registered under GST/);
  });
  it("names what is missing before it can be issued", () => {
    assert.deepEqual(missingFrom(facts()), []);
    assert.deepEqual(missingFrom(facts({ ...business, ifsc: "" }, { ...billing, address: "" })).map((m) => m.where), ["business", "billing"]);
  });
  it("is called by the first line when it was typed", () => {
    assert.equal(titleFrom([{ description: "Two extra landing pages for the Diwali campaign, with copy and photos", amountPaise: 1 }]), "Two extra landing pages for the Diwali campaign, with copy…");
  });
});

describe("the details", () => {
  it("are checked only when something is typed, after the spaces are taken out", () => {
    assert.deepEqual(wrongBusiness(noBusiness), {});
    assert.deepEqual(wrongBusiness(tidyBusiness({ ...noBusiness, account: "0000 1111 2222", ifsc: "hdfc 0000001", upi: "blank@bank", email: "a@b.co" })), {});
    assert.deepEqual(Object.keys(wrongBusiness({ ...noBusiness, account: "12", ifsc: "HDFC", upi: "blank", email: "a@b" })), ["email", "account", "ifsc", "upi"]);
    assert.deepEqual(Object.keys(wrongBilling({ ...noBilling, gstin: "29AAACL" })), ["gstin"]);
  });
});
