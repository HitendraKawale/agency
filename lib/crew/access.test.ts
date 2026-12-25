import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accessLine, may, mayMoveSignIn, withoutAmounts, withoutMoney, withoutTypedAmounts } from "./access";

describe("crew access", () => {
  it("lets an admin do everything, whatever is stored beside the role", () => {
    for (const what of ["projects", "clients", "money", "people"] as const) assert.equal(may({ role: "admin", can: [] }, what), true);
  });
  it("lets a member do what they were given, and never manage people", () => {
    const m = { role: "member", can: ["clients"] } as const;
    assert.deepEqual([may(m, "clients"), may(m, "projects"), may(m, "money"), may(m, "people")], [true, false, false, false]);
  });
  it("keeps the address a client signs in with from anyone who couldn't see and do what the client can", () => {
    const m = (...can: ("projects" | "clients" | "money")[]) => mayMoveSignIn({ role: "member", can });
    assert.deepEqual([m("projects"), m("projects", "clients"), m("projects", "money"), m("clients", "money"), mayMoveSignIn({ role: "admin", can: [] })], [false, false, false, true, true]);
  });
  it("says it in a line", () => {
    assert.equal(accessLine({ role: "member", can: ["money", "projects"] }), "Can change projects and see prices");
    assert.equal(accessLine({ role: "member", can: [] }), "Can look, and write crew notes");
  });
  it("takes the amounts out of the sentences we write", () => {
    assert.equal(withoutAmounts("Priya accepted version 2, ₹5,80,000 a month"), "Priya accepted version 2");
    assert.equal(withoutAmounts("Aryan sent LC-02, version 2, at ₹5,80,000. Its email didn't go"), "Aryan sent LC-02, version 2. Its email didn't go");
    assert.deepEqual(withoutMoney({ a: [{ pricePaise: 5, text: "Paid ₹1,20,000.50" }], n: 3 }), { a: [{ pricePaise: 0, text: "Paid" }], n: 3 });
  });
  it("takes out amounts however a person types them", () => {
    const typed = ["₹4,50,000", "₹ 4,50,000", "₹4.5L", "₹4.5 L", "₹450k", "₹ 450 K", "₹4.5 lakh", "₹2 cr", "₹2Cr", "₹1.2 crore", "₹1.2 crores", "Rs 4,50,000", "Rs.450000", "Rs. 4,50,000", "rs 500", "RS500", "INR 450000", "INR4.5L", "inr 4.5 lakhs", "4.5 lakh", "4.5lakhs", "12 Lakhs", "2 cr", "1.5 crore", "4-5 lakh", "4 to 5 lakh", "₹4-5 lakh", "₹4,000 to ₹5,000", "₹4,000-5,000", "₹4 lakh to 5 lakh", "4,50,000/-", "₹4,50,000/-", "500 rupees", "450000 INR", "₹4,000 a month", "Rs 4,000 per month", "₹4,000/month", "Rupees 4,50,000", "rupee 1", "Rs: 4,50,000", "Rs.: 4,50,000", "INR : 450000", "₹  4,50,000", "Rs   4.5  lakh", "Rs 500 to 600", "₹4,000 to 5000", "Rs. 500 - 600", "Rs 50 to 60", "Rupees 500 to 600 a month"];
    for (const amount of typed) assert.equal(withoutTypedAmounts(`Lumen pays ${amount}, then we talk`), "Lumen pays, then we talk", amount);
    assert.equal(withoutTypedAmounts("Quote Rs 4,50,000"), "Quote");
    assert.equal(withoutTypedAmounts("INR 450000, 4.5 lakh, ₹4.5 lakh, ₹ 4,50,000, ₹4.5L, ₹450k"), "");
    assert.equal(withoutTypedAmounts("A budget of 5 lakh.\n2 cr later"), "A budget.\n later");
  });
  it("takes them out of our own sentences as well", () => {
    for (const line of ["Priya accepted version 2, ₹5,80,000 a month", "Aryan sent LC-02, version 2, at ₹5,80,000. Its email didn't go", "Aryan noted an outside cost of ₹1,200.50 on INV-26-27/001"]) assert.equal(withoutTypedAmounts(line), withoutAmounts(line));
  });
  it("leaves plain numbers, dates, phone numbers and words alone", () => {
    const kept = ["Hold slots for 10 minutes", "450000 patients", "1,20,000 rows", "450k visits", "a 10 L tank", "4.5L", "2026-12-02", "2 Dec 2026 at 15:30", "02/12/2026", "+91 98765 43210", "098765-43210", "INV-26-27/004", "version 5.2", "20%", "PRs 45 and 46", "8 hrs 30", "2 crew", "3 credits", "Rs. to be agreed", "INR only", "Rs: to be agreed", "rupees or dollars", "10  minutes", "5 crates", "10 lakhani", "Lakh", "₹", "50/50", "9 to 5", "on 2026-12-15 - we start"];
    for (const text of kept) assert.equal(withoutTypedAmounts(text), text);
    assert.equal(withoutTypedAmounts("On 2026-12-15 - ₹4,000 for 5 people, call 98765 43210"), "On 2026-12-15 - for 5 people, call 98765 43210");
    assert.equal(withoutTypedAmounts("Rs 500 to 5 people"), " to 5 people");
    assert.equal(withoutTypedAmounts("Paid ₹500 - 2026-12-15"), "Paid - 2026-12-15");
    assert.equal(withoutTypedAmounts("Move ₹500 to 2 Dec"), "Move to 2 Dec");
    assert.equal(withoutTypedAmounts("I gave 500 rupees 2 days ago"), "I gave 2 days ago");
    assert.equal(withoutTypedAmounts("Phase 2 rupees 4,50,000"), "Phase 2");
  });
});
