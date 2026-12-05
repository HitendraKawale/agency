import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { searchCommands, type Command } from "./commands";

const go = (group: string, label: string, sub?: string, keywords?: string): Command => ({
  id: `${group}-${label}`,
  group,
  label,
  sub,
  keywords,
  lead: { kind: "icon", name: "inbox" },
  run: { kind: "go", href: "/" },
});

const commands: Command[] = [
  go("Lumen Clinics", "Post update"),
  go("Lumen Clinics", "Add to favorites"),
  go("Go to", "Inbox"),
  go("Go to", "Pipeline"),
  go("Go to", "Invoices"),
  go("Clients", "Halden Coffee", "Proposal sent"),
  go("Clients", "Kestrel Freight", "Proposal sent"),
  go("Clients", "Moneybee", "In revision"),
  go("Clients", "Relay", "Active"),
  go("Invoices", "INV-25-26/014", "Lumen Clinics, overdue", "lumen build"),
];

const shape = (q: string) => searchCommands(commands, q).map((g) => `${g.group}: ${g.items.map((c) => c.label).join(", ")}`);

describe("searchCommands", () => {
  it("shows the page's group whole and the first few of each global group before anything is typed", () => {
    assert.deepEqual(shape(""), [
      "Lumen Clinics: Post update, Add to favorites",
      "Go to: Inbox, Pipeline",
      "Clients: Halden Coffee, Kestrel Freight, Moneybee",
    ]);
  });
  it("needs every word, and puts labels that start with it first", () => {
    // "in" is inside "Pipeline" too, so it comes after the labels that start with it
    assert.deepEqual(shape("in"), ["Go to: Inbox, Invoices, Pipeline", "Invoices: INV-25-26/014", "Clients: Moneybee"]);
    assert.deepEqual(shape("lumen overdue"), ["Invoices: INV-25-26/014"]);
    assert.deepEqual(shape("proposal"), ["Clients: Halden Coffee, Kestrel Freight"]);
    assert.deepEqual(shape("zzz"), []);
  });
});
