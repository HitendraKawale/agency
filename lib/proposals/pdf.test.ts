import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { renderToBuffer } from "@react-pdf/renderer";
import type { PortalProject, PortalProposal } from "@/lib/db/portal";
import { ProposalDocument } from "@/lib/platform/pdf/proposal-document";
import { pdfAsk, pdfName, starter, type Content } from "./content";
import type { Signed } from "./load";
import { proposalPdf } from "./pdf";

const lumen: Content = {
  ...starter("Booking site and patient app"),
  intro: "Half the calls to your front desk are people asking for a slot.",
  phases: [
    { id: "a", name: "Discovery", startIso: "2026-10-06", endIso: "2026-10-24", note: "", lines: [{ id: "1", title: "Discovery and design", note: "Two clinic visits", pricePaise: 90_000_00 }] },
    { id: "b", name: "Launch", startIso: "2026-10-28", endIso: "2026-12-16", note: "", lines: [{ id: "2", title: "Booking site", note: "", pricePaise: 4_90_000_00 }] },
  ],
  validUntilIso: "2026-10-18",
};
const sent = (version: number, content = lumen) => ({ id: version, version, content, validUntilIso: "2026-10-18", note: "", sentAtIso: `2026-09-1${version}T06:00:00.000Z`, by: { name: "Aryan", initials: "AK" }, email: "sent" as const });
const signature: Signed = { version: 2, plan: "fixed", pricePaise: 5_80_000_00, signerName: "Dr. Priya Shetty", company: "Lumen Clinics Pvt Ltd", poNumber: null, signature: "M10 20 L30 40 L50 20", dayIso: "2026-10-02" };

const project = (proposal: Partial<PortalProposal> = {}, rest: Partial<PortalProject> = {}): PortalProject => {
  const versions = proposal.versions ?? [sent(1), sent(2)];
  const latest = versions.at(-1);
  if (!latest) throw new Error("no version");
  return {
    id: "lumen",
    clientName: "Lumen Clinics",
    todayIso: "2026-09-20",
    proposal: { number: "LC-02", versions, latest, signed: null, moment: "changed", untilIso: "2026-10-20", canAccept: true, said: [], ...proposal },
    draft: null,
    work: null,
    changes: [],
    said: [],
    ownerName: "Aryan",
    name: "Booking site",
    summary: "",
    step: "proposal",
    reached: "proposal",
    quietIso: null,
  cared: false,
    costs: { lines: [], launchedIso: null, emailed: false },
    handover: null,
    files: [],
    ball: "client",
    contactName: "Dr. Priya Shetty",
    sharedIso: "2026-09-11",
    requests: [],
    icon: null,
    iconDomain: null,
    people: 0,
    ...rest,
  };
};
const facts = (p: PortalProject, version: string | null = null) => proposalPdf(p, version, "https://www.blankinterfaces.com");

/** A PDF's page count, from its page tree. */
const pages = async (p: PortalProject) => {
  const f = facts(p);
  if (!f) throw new Error("nothing to draw");
  const pdf = await renderToBuffer(ProposalDocument(f));
  return Number(pdf.toString("latin1").match(/\/Type \/Pages[\s\S]*?\/Count (\d+)/)?.[1]);
};

describe("a proposal's PDF", () => {
  test("is colour and shown unless the address asks for black and white, or to save it", async () => {
    assert.deepEqual(pdfAsk(new URLSearchParams("version=2")), { look: "colour", save: false });
    assert.deepEqual(pdfAsk(new URLSearchParams("look=bw&save")), { look: "bw", save: true });
    assert.deepEqual(pdfAsk(new URLSearchParams("look=pink")), { look: "colour", save: false });
    assert.equal(pdfName("LC-02", 3, { look: "bw", save: true }), 'attachment; filename="LC-02-v3-bw.pdf"');
    // the same pages either way
    const f = facts(project({ signed: signature }));
    if (!f) throw new Error("nothing to draw");
    const [colour, bw] = await Promise.all((["colour", "bw"] as const).map((look) => renderToBuffer(ProposalDocument(f, look))));
    const count = (b: Buffer | undefined) => b?.toString("latin1").match(/\/Type \/Pages[\s\S]*?\/Count (\d+)/)?.[1];
    assert.equal(count(bw), count(colour));
  });

  test("is the newest version unless one is asked for, and nothing when there is no such version", () => {
    assert.equal(facts(project())?.version, 2);
    assert.equal(facts(project(), "1")?.version, 1);
    for (const none of ["3", "0", "", "1abc"]) assert.equal(facts(project(), none), null, none);
    assert.equal(facts({ ...project(), proposal: null }), null);
  });

  test("once signed it is the signed version, with the signature on that one only", () => {
    const p = project({ signed: signature, canAccept: false, moment: "accepted", versions: [sent(1), sent(2)] });
    assert.deepEqual(facts(p)?.signed, signature);
    assert.equal(facts(p)?.closed, null);
    assert.equal(facts(p, "1")?.signed, null);
    assert.equal(facts(p, "1")?.closed, "Version 2\nwas signed.");
  });

  test("says why a version can't be signed any more", () => {
    assert.equal(facts(project())?.closed, null);
    assert.equal(facts(project(), "1")?.closed, "Version 2\nreplaces this one.");
    assert.equal(facts(project({ canAccept: false, moment: "ended" }))?.closed, "This ended on\n20 October.");
    assert.equal(facts(project({ canAccept: false, moment: "stopped" }, { step: "paused" }))?.closed, "This project\nis paused.");
  });

  test("is six pages, signed or not", async () => {
    assert.equal(await pages(project()), 6);
    assert.equal(await pages(project({ signed: signature, canAccept: false, moment: "accepted" })), 6);
  });

  test("runs onto more pages when it is long, and ends", { timeout: 20_000 }, async () => {
    const lines = Array.from({ length: 40 }, (_, i) => ({ id: `l${i}`, title: "Consignment reconciliation across all fourteen regional depots", note: "Rates, weights and vehicle numbers read from the existing sheets. ".repeat(6).slice(0, 400), pricePaise: 12_345_00 }));
    const long: Content = {
      ...lumen,
      title: "Internationalisation of the warehouse and dispatch management platform for all fourteen of the regional depots, 2026",
      intro: "Half the calls to your front desk are people asking for a slot. ".repeat(20).slice(0, 1200),
      phases: Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `Phase number ${i + 1}`, startIso: `2026-${String(i + 1).padStart(2, "0")}-03`, endIso: `2026-${String(i + 1).padStart(2, "0")}-27`, note: "Everything your dispatch team touches in a normal week. ".repeat(4).slice(0, 200), lines: i < 2 ? lines : [] })),
      needs: Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, label: "A named person at each depot who can answer the same day", dateIso: "2026-03-10" })),
      monthly: { pricePaise: 3_45_000_00, days: 12, months: 6 },
    };
    const n = await pages(project({ versions: [sent(1, long)] }));
    assert.ok(n > 10 && n < 60, `${n} pages`);
  });
});
