import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accessLine, may, mayMoveSignIn, withoutAmounts, withoutMoney } from "./access";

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
});
