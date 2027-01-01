// The contracts behind the fixtures' projects, in the shape a stored one has (lib/proposals/load.ts): Lumen's signed at
// version 3, and Halden's out with its client. All of it is invented, the signature too.
import { addDays } from "@/lib/platform/format";
import { starter, type Content } from "@/lib/proposals/content";
import type { ProposalRecord, SentVersion } from "@/lib/proposals/load";

type Pt = readonly [number, number];
/** A pen line through the points, as the moves and lines a drawn signature is stored in. */
function ink(strokes: readonly (readonly Pt[])[]): string {
  const at = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  return strokes
    .map((s) => {
      const p = (i: number) => s[Math.min(s.length - 1, Math.max(0, i))]!;
      const line = s.slice(1).flatMap((_, i) => Array.from({ length: 8 }, (_, k) => [0, 1].map((n) => at(p(i - 1)[n]!, p(i)[n]!, p(i + 1)[n]!, p(i + 2)[n]!, (k + 1) / 8).toFixed(1)).join(" ")));
      return `M${p(0).join(" ")} L${line.join(" L")}`;
    })
    .join(" ");
}
const priya = ink([
  [[74, 40], [66, 74], [58, 112]],
  [[54, 54], [74, 34], [104, 32], [112, 50], [96, 68], [70, 74]],
  [[100, 92], [108, 74], [112, 80], [122, 76], [124, 90], [134, 90], [140, 76], [138, 90], [148, 90], [156, 74], [158, 88], [170, 88], [176, 74], [170, 108], [156, 132], [150, 120], [172, 100], [196, 78], [206, 74], [194, 76], [188, 88], [198, 90], [208, 76], [208, 88], [222, 88], [262, 66], [318, 58]],
  [[141, 60], [142, 61]],
]);

const line = (id: string, title: string, note: string, rupees: number) => ({ id, title, note, pricePaise: rupees * 100 });

function lumen(todayIso: string): ProposalRecord {
  const on = (days: number) => addDays(todayIso, days);
  const third: Content = {
    ...starter("Booking site and patient app"),
    intro: "Half the calls to your front desk are people asking for a slot. We'll build a site where they pick one themselves, and it shows in your clinics' own calendar.",
    phases: [
      { id: "discovery", name: "Discovery", startIso: on(-57), endIso: on(-39), note: "", lines: [line("visits", "Two clinic visits and patient interviews", "We sit at the front desk and talk to the people who book", 46_000), line("design", "Design of every screen", "Two rounds of changes", 70_000)] },
      { id: "build", name: "Build", startIso: on(-35), endIso: on(-3), note: "", lines: [line("booking", "Booking with live slots", "Both clinics, in step with the calendar you use now", 1_24_000), line("doctors", "Doctor pages and search", "", 40_000)] },
      { id: "launch", name: "Launch", startIso: on(-1), endIso: on(14), note: "", lines: [line("app", "Patient app", "Past visits, reports and rebooking", 2_20_000), line("pay", "Razorpay payments and SMS", "Paid when they book, confirmed by text", 58_000), line("train", "Training for the front desk", "One afternoon at each clinic", 22_000)] },
    ],
    needs: [{ id: "photos", label: "Clinic photos", dateIso: on(3) }, { id: "signoff", label: "Staging sign-off", dateIso: on(10) }],
    payments: [{ id: "start", when: "To start", share: 20, aboutIso: null }, { id: "build", when: "Build approved", share: 28, aboutIso: on(-3) }, { id: "golive", when: "Go-live", share: 52, aboutIso: on(14) }],
    validUntilIso: on(-45),
  };
  const without = (c: Content, ids: string[]): Content => ({ ...c, phases: c.phases.map((p) => ({ ...p, lines: p.lines.filter((l) => !ids.includes(l.id)) })) });
  const sent = (version: number, days: number, note: string, content: Content): SentVersion => ({ id: version, version, content, validUntilIso: on(-45), note, sentAtIso: `${on(days)}T06:00:00.000Z`, by: { name: "Aryan", initials: "AK" }, email: "sent" });
  return {
    number: "LC-02",
    draft: null,
    draftRev: 0,
    versions: [sent(1, -75, "The booking site on its own.", without(third, ["app", "train"])), sent(2, -69, "Adds the patient app, as you asked.", without(third, ["train"])), sent(3, -63, "Adds an afternoon of training at each clinic.", third)],
    signed: { version: 3, plan: "fixed", pricePaise: 58_000_000, signerName: "Dr. Priya Shetty", company: "Lumen Clinics Private Limited", poNumber: null, signature: priya, dayIso: on(-61) },
  };
}

function halden(todayIso: string): ProposalRecord {
  const on = (days: number) => addDays(todayIso, days);
  const c: Content = {
    ...starter("Ordering site and loyalty app"),
    intro: "Your regulars already know what they want. Let them order it before they reach the counter, and give them a reason to come back.",
    phases: [
      { id: "discovery", name: "Discovery", startIso: on(17), endIso: on(28), note: "", lines: [line("cafes", "A week in three of your cafés", "", 60_000)] },
      { id: "build", name: "Ordering", startIso: on(31), endIso: on(66), note: "", lines: [line("order", "Order ahead and pick up", "All 14 cafés, each with its own menu", 2_40_000)] },
      { id: "launch", name: "Loyalty", startIso: on(69), endIso: on(96), note: "", lines: [line("loyal", "Loyalty app", "Points, and a free coffee without a paper card", 1_80_000)] },
    ],
    validUntilIso: on(10),
  };
  const sent = (version: number, days: number, note: string): SentVersion => ({ id: version, version, content: c, validUntilIso: on(10), note, sentAtIso: `${on(days)}T06:00:00.000Z`, by: { name: "Aryan", initials: "AK" }, email: "sent" });
  return { number: "HC-01", draft: null, draftRev: 0, versions: [sent(1, -8, "Everything at once."), sent(2, -4, "Moves the loyalty app to its own phase, so ordering is live first.")], signed: null };
}

export const contractFixture = (projectId: string, todayIso: string): ProposalRecord | null => (projectId === "lumen-clinics" ? lumen(todayIso) : projectId === "halden-coffee" ? halden(todayIso) : null);
