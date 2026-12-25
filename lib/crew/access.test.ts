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
    const typed = ["₹4,50,000", "₹ 4,50,000", "₹4.5L", "₹4.5 L", "₹450k", "₹ 450 K", "₹4.5 lakh", "₹2 cr", "₹2Cr", "₹1.2 crore", "₹1.2 crores", "Rs 4,50,000", "Rs.450000", "Rs. 4,50,000", "rs 500", "RS500", "INR 450000", "INR4.5L", "inr 4.5 lakhs", "4.5 lakh", "4.5lakhs", "12 Lakhs", "2 cr", "1.5 crore", "4-5 lakh", "4 to 5 lakh", "₹4-5 lakh", "₹4,000 to ₹5,000", "₹4,000-5,000", "₹4 lakh to 5 lakh", "4,50,000/-", "₹4,50,000/-", "500 rupees", "450000 INR", "₹4,000 a month", "Rs 4,000 per month", "₹4,000/month", "Rupees 4,50,000", "rupee 1", "Rs: 4,50,000", "Rs.: 4,50,000", "INR : 450000", "₹  4,50,000", "Rs   4.5  lakh", "Rs 500 to 600", "₹4,000 to 5000", "Rs. 500 - 600", "Rs 50 to 60", "Rupees 500 to 600 a month", "4.5L", "4.5 L", "45k", "45 K", "4-5L", "4L to 5L", "4 to 5 L", "4.5L a month", "4.5L/month", "50k+", "50 thousand", "4,50,000", "12,50,000", "4,00,000 to 4,50,000", "$5,000", "$5k", "€ 4,500", "USD 4500", "£900 per month", "45,000 Rs", "45000 rs", "5000 USD", "50 USD", "5,000 dollars", "45,000₹", "45,000$", "45,000/month"];
    for (const amount of typed) assert.equal(withoutTypedAmounts(`Lumen pays ${amount}, then we talk`), "Lumen pays, then we talk", amount);
    assert.equal(withoutTypedAmounts("Quote Rs 4,50,000"), "Quote");
    assert.equal(withoutTypedAmounts("INR 450000, 4.5 lakh, ₹4.5 lakh, ₹ 4,50,000, ₹4.5L, ₹450k"), "");
    assert.equal(withoutTypedAmounts("A budget of 5 lakh.\n2 cr later"), "A budget.\n later");
    // a price with no currency, told by its L or k, its commas or the word before it
    for (const [typed, seen] of [
      ["Quote 4.5L for the site", "Quote for the site"],
      ["They can do 4L, not 4.5L", "They can do, not"],
      ["45k for the app and 450k visits", " for the app and 450k visits"],
      ["Quoted 45,000 for it", "Quoted for it"],
      ["Budget: 450000", "Budget:"],
      ["budget 45,000 to 50,000 at most", "budget at most"],
      ["the price is 45000.", "the price is."],
      ["She paid us 80,000 today", "She paid us today"],
      ["Budget is 4.5L - client is fine with it", "Budget is - client is fine with it"],
      ["45k - call them Monday", " - call them Monday"],
      ["Phase 2 Rs. 4,500", "Phase 2"],
      ["Phase 2 $50", "Phase 2"],
    ] as const) assert.equal(withoutTypedAmounts(typed), seen);
    // however the sentence goes, none of the price is left in it
    for (const said of ["the cost will be 45,000", "costs are 45,000", "quote for 45,000", "quotation 45,000", "quoted her 45,000", "quoted Priya 45,000", "quoted ~45,000", "quoted (45,000)", "Budget - 45,000", "budget up to 45,000", "reduced the price to 45,000", "price went from 45,000 to 40,000", "charging 45,000", "payment of 45,000", "retainer of 45,000 a month", "budget 45,000 - 50,000", "quoted 45,000 or 50,000", "budget 45,000 and 50,000", "quoted 45k, then 40,000", "45k + 20,000 for hosting", "Quoted 45k page redesign", "quoted 45,000 page redesign", "quoted 45k video shoot", "4,50,000 page build", "Quoted 4.5L--email sent"]) assert.doesNotMatch(withoutTypedAmounts(said), /\d/, said);
  });
  it("is quick on long text that nearly matches", () => {
    const started = performance.now();
    for (const text of ["1,".repeat(5000), "quoted ".repeat(1500), "45k - ".repeat(1500), "9".repeat(10_000), "price 1 ".repeat(1200), `quoted ${"1 to ".repeat(2000)}`, "4,50,000 to ".repeat(800)]) withoutTypedAmounts(text);
    assert.ok(performance.now() - started < 1500, `${performance.now() - started} ms`);
  });
  it("takes them out of our own sentences as well", () => {
    for (const line of ["Priya accepted version 2, ₹5,80,000 a month", "Aryan sent LC-02, version 2, at ₹5,80,000. Its email didn't go", "Aryan noted an outside cost of ₹1,200.50 on INV-26-27/001"]) assert.equal(withoutTypedAmounts(line), withoutAmounts(line));
  });
  it("leaves plain numbers, dates, phone numbers and words alone", () => {
    const kept = ["Hold slots for 10 minutes", "450000 patients", "1,20,000 rows", "450k visits", "a 10 L tank", "4.5k new users", "10-15k visits a month", "450k monthly visits", "4,50,000 patients", "2 million rows", "a 10L-tank", "4k screens", "4k to 5k rows", "L-shaped desk", "k8s", "budget for 2026", "paid on 2026-12-15", "charged 1200 users", "quoted in 2 days", "1,200 people", "Support 10k concurrent users", "Import 1,00,000 farmers", "Handle 1,00,000 devices", "a 128k context window", "45k organic visits", "export in 4K", "450k page views", "quoted, call 98765 43210", "paid INV-26-27/004", "price list v2", "2026-12-02", "2 Dec 2026 at 15:30", "02/12/2026", "+91 98765 43210", "098765-43210", "INV-26-27/004", "version 5.2", "20%", "PRs 45 and 46", "8 hrs 30", "2 crew", "3 credits", "Rs. to be agreed", "INR only", "Rs: to be agreed", "rupees or dollars", "10  minutes", "5 crates", "10 lakhani", "Lakh", "₹", "50/50", "9 to 5", "on 2026-12-15 - we start"];
    for (const text of kept) assert.equal(withoutTypedAmounts(text), text);
    assert.equal(withoutTypedAmounts("On 2026-12-15 - ₹4,000 for 5 people, call 98765 43210"), "On 2026-12-15 - for 5 people, call 98765 43210");
    assert.equal(withoutTypedAmounts("Rs 500 to 5 people"), " to 5 people");
    assert.equal(withoutTypedAmounts("Paid ₹500 - 2026-12-15"), "Paid - 2026-12-15");
    assert.equal(withoutTypedAmounts("Move ₹500 to 2 Dec"), "Move to 2 Dec");
    assert.equal(withoutTypedAmounts("I gave 500 rupees 2 days ago"), "I gave 2 days ago");
    assert.equal(withoutTypedAmounts("Phase 2 rupees 4,50,000"), "Phase 2");
  });
});
