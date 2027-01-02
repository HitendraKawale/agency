// The Client page's Overview until the database exists (M1). Lumen Clinics is the project drawn on the Doop
// frame "A3 Client" and on the client's own C2 Project frame; every other pipeline row gets what its row
// already knows. Dates are offsets from today, like the Pipeline fixture, so "overdue 2 days" stays true.
import { addDays, daysBetween, formatRupees, shortDate } from "@/lib/platform/format";
import type { ClientOverview } from "@/lib/platform/client";
import { slugOf } from "@/lib/invoices/number";
import { lumenMoney, withGst } from "@/lib/platform/fixtures/invoices";
import { inactivity, lifecycleFromStep } from "@/lib/platform/lifecycle";
import { moneySummary } from "@/lib/platform/money";
import { emptyScope, nonNegotiables, services, tailor, type ScopeItem } from "@/lib/platform/scope";

import type { PipelineRow } from "@/lib/platform/pipeline";

const byId = (list: readonly ScopeItem[], id: string): ScopeItem => {
  const item = list.find((i) => i.id === id);
  if (!item) throw new Error(`no scope item ${id}`);
  return item;
};

function lumen(todayIso: string): ClientOverview {
  const on = (days: number) => addDays(todayIso, days);
  const day = (days: number) => shortDate(on(days));
  const invoiceDue = on(-2);
  const overdue = daysBetween(invoiceDue, todayIso);
  const money = lumenMoney(todayIso);
  const summary = moneySummary(money, todayIso);
  return {
    headline: "Booking site and patient app",
    shortName: "Lumen",
    statusLine: `Phase 3 of 3, Launch. Live on ${day(14)}.`,
    proposal: `Version 3, accepted ${day(-61)}`,
    onClient: [
      {
        id: "photos",
        glyph: "waiting",
        title: "Clinic photos for the doctor pages",
        body: `Due ${day(3)}. Without them the doctor pages launch with initials.`,
        action: { label: "Nudge Priya", sent: "Nudge sent" },
      },
      {
        id: "inv-014",
        glyph: "overdue",
        title: "Invoice INV-25-26/014",
        body: `${formatRupees(19_352_000)}, overdue ${overdue} ${overdue === 1 ? "day" : "days"}. The reminder to accounts@lumenclinics.in bounced.`,
        action: { label: "Fix the address", href: "/admin/inbox?view=everyone" },
      },
      {
        id: "hindi",
        glyph: "proposal",
        title: "Hindi on the booking flow",
        body: `Priced at ${formatRupees(4_200_000)}. Sent ${day(-1)}, not opened yet.`,
        action: { label: "Resend the price", sent: "Price resent" },
      },
    ],
    onUs: [
      {
        id: "sms",
        glyph: "active",
        title: "Booking confirmation SMS",
        body: `Mayank, due ${day(5)}. Staging sign-off on ${day(10)} waits on it.`,
        action: { label: "See the work", href: "/admin/projects/lumen-clinics/calendar?view=list" },
      },
      {
        id: "notes",
        glyph: "active",
        title: "Priya's staging notes",
        body: `4 of 6 fixed. Hitendra has the last two, due ${day(6)}.`,
        action: { label: "See her notes", href: "/admin/inbox?view=everyone" },
      },
    ],
    lifecycle: [
      { id: "request", state: "done", glyph: "done", fact: "Came in as a referral", dateIso: on(-82) },
      { id: "proposal", state: "done", glyph: "done", fact: "Version 1 emailed with the dashboard link", dateIso: on(-75) },
      { id: "revisions", state: "done", glyph: "done", fact: "Two rounds. Versions 1 and 2 stay readable", dateIso: on(-63) },
      { id: "accepted", state: "done", glyph: "done", fact: "Version 3. Scope, price and timeline locked", dateIso: on(-61) },
      { id: "account", state: "done", glyph: "done", fact: "Priya's login made", dateIso: on(-60) },
      { id: "updates", state: "now", glyph: "active", fact: `Last update ${day(-2)}, emailed to Priya`, dateIso: on(-2) },
      {
        id: "changes",
        state: "ongoing",
        glyph: "waiting",
        fact: `Hindi priced, not opened yet. No reply by ${day(-1 + inactivity.pauseDays)} pauses the project`,
        dateIso: on(-1),
      },
      { id: "maintenance", state: "next", glyph: "draft", fact: `${formatRupees(620_000)} a month from go-live, emailed on the 1st`, dateIso: on(14) },
      { id: "invoices", state: "ongoing", glyph: "overdue", fact: `1 of 3 paid. INV-25-26/014 is ${overdue} ${overdue === 1 ? "day" : "days"} overdue`, dateIso: invoiceDue },
      { id: "handover", state: "next", glyph: "draft", fact: "The letter, the handover doc, files and a quote, after launch" },
    ],
    scope: {
      services: [
        tailor(byId(services, "website"), 5, { 2: "The clinic's brand rules as Tailwind tokens" }),
        tailor(byId(services, "backend"), 4),
        tailor(byId(services, "analytics"), 1),
      ],
      nonNegotiables: [
        tailor(byId(nonNegotiables, "wsla"), 2),
        tailor(byId(nonNegotiables, "soc2"), 5),
        tailor(byId(nonNegotiables, "testing"), 3, {
          4: "Razorpay webhooks tested for duplicates, out-of-order delivery and signatures",
          5: "Property tests for the booking rules (fast-check)",
        }),
        tailor(byId(nonNegotiables, "release"), 1),
        tailor(byId(nonNegotiables, "integrity"), 3),
        tailor(byId(nonNegotiables, "skills"), 0),
        tailor(byId(nonNegotiables, "docs"), 2),
        tailor(byId(nonNegotiables, "india"), 3),
      ],
    },
    scopeOpen: ["website", "testing"],
    issues: [
      {
        key: "LUM-21",
        title: "Booking confirmation SMS",
        glyph: "active",
        meta: `Due ${day(7)}`,
        who: { kind: "agent" },
        reviewer: "Mayank",
        turns: [
          {
            kind: "Plan",
            when: day(-1),
            body: "Send the SMS from the booking worker once a slot is confirmed, through the DLT template Lumen registered. Two files change and one test is added.",
            state: "done",
            note: `Approved by Mayank, ${day(-1)}`,
          },
          {
            kind: "Change",
            when: `${day(0)}, 09:10`,
            body: "Added the send step after confirmation and a test for a failed send. PR #48, checks pass.",
            state: "done",
            note: `Approved by Mayank, ${day(0)}`,
          },
          {
            kind: "Verify",
            when: `${day(0)}, 10:42`,
            body: "Booked a test slot on staging. The SMS reached the test phone in 4 seconds, from the approved DLT template. Ready to merge PR #48.",
            state: "waiting",
          },
        ],
      },
      { key: "LUM-18", title: "Priya's staging notes 5 and 6", glyph: "active", meta: `Due ${day(8)}`, who: { kind: "crew", initials: "HK", name: "Hitendra" } },
      { key: "LUM-19", title: "Clinic photos on the doctor pages", glyph: "waiting", meta: `Due ${day(3)}`, who: { kind: "chip", label: "Waiting on Lumen" } },
      { key: "LUM-17", title: "Hindi on the booking flow", glyph: "proposal", meta: `Sent ${day(-1)}`, who: { kind: "chip", label: "Priced, not opened" } },
      { key: "LUM-12", title: "Staging deploy", glyph: "done", meta: day(-2), who: { kind: "agent" } },
    ],
    estimate: { visitorsPerMonth: 18_000, ratePct: 2.1, rateAfterPct: 3, orderPaise: 120_000, marginPct: 60 },
    phases: [
      { name: "Discovery", startIso: on(-57), endIso: on(-39), state: "done", milestones: [] },
      { name: "Build", startIso: on(-35), endIso: on(-3), state: "done", milestones: [] },
      {
        name: "Launch",
        startIso: on(-1),
        endIso: on(14),
        state: "active",
        note: "Now · 5 of 11 tasks done",
        progress: 50,
        milestones: [
          { label: "Staging live", dateIso: on(-2), who: "done" },
          { label: "Clinic photos", dateIso: on(3), who: "yours" },
          { label: "Staging sign-off", dateIso: on(10), who: "yours" },
          { label: "Go live", dateIso: on(14), who: "ours" },
        ],
      },
    ],
    update: {
      health: "ontrack",
      phase: "Launch",
      body: "Staging is live. Booking works end to end with real slots from the Indiranagar and HSR clinics.",
      initials: "AK",
      author: "Aryan",
      whenIso: on(-2),
    },
    paid: { paidPaise: summary.paidPaise, totalPaise: summary.totalPaise },
    money,
    forClient: {
      viewer: { name: "Priya", initials: "PS" },
      waiting: [
        {
          id: "photos",
          glyph: "waiting",
          title: "Clinic photos for the doctor pages",
          body: `Mayank needs them by ${day(3)} to keep launch on ${day(14)}.`,
          action: { label: "Upload photos", primary: true, upload: { sent: "Photos sent" } },
        },
        {
          id: "inv-014",
          glyph: "overdue",
          title: "Invoice for phase 2",
          body: `${formatRupees(19_352_000)} including GST. It was due on ${day(-2)}.`,
          action: { label: `Pay ${formatRupees(19_352_000)}`, href: `invoices/${slugOf("INV-25-26/014")}`, external: true },
        },
        {
          id: "hindi",
          glyph: "proposal",
          title: "Hindi on the booking flow",
          body: `We priced your change at ${formatRupees(4_200_000)}. It moves launch from ${day(14)} to ${day(18)}.`,
          action: { label: "Review the price", href: "changes/hindi" },
        },
      ],
      updates: [
        {
          title: "Staging is live",
          body: "Booking works end to end with real slots from the Indiranagar and HSR clinics.",
          author: "Aryan",
          initials: "AK",
          whenIso: on(-2),
        },
        {
          title: "Build is done",
          body: "All of phase 2 shipped on time. Its invoice is in Invoices, and launch work starts Monday.",
          author: "Aryan",
          initials: "AK",
          whenIso: on(-3),
        },
      ],
      steps: {
        request: "Your request came in through a referral",
        proposal: "Version 1 sent to you",
        revisions: "Two rounds. Versions 1 and 2 stay readable",
        accepted: "You accepted version 3. Scope, price and dates are fixed",
        account: "This page, with everything waiting on you",
        updates: "Every phase change shows here and comes by email",
        changes: `Hindi is priced and waits for your answer. With no reply by ${day(-1 + inactivity.pauseDays)}, work pauses`,
        maintenance: `${formatRupees(620_000)} a month from launch, emailed on the 1st`,
        invoices: `1 of 3 paid. Phase 2's invoice was due on ${day(-2)}`,
        handover: "A letter from us, your files and your referral link, after launch",
      },
      changes: [
        {
          id: "hindi",
          title: "Hindi on the booking flow",
          pricePaise: 4_200_000,
          billedPaise: withGst(4_200_000),
          branch: "hindi",
          goLive: { fromIso: on(14), toIso: on(18) },
          note: {
            author: "Mayank",
            initials: "MK",
            whenIso: on(-1),
            body: "Hindi means translating the booking screens and the confirmation SMS, then testing them with your HSR team. That is the four days.",
          },
          meanwhile: "we keep building the English flow",
        },
      ],
      referral: {
        cutPct: 20,
        link: "blankinterfaces.com/r/priya",
        people: [
          { name: "Kaveri Dental", line: "Booking site, paid in full", earnedPaise: 4_800_000 },
          { name: "Nilaya Physio", line: "Reading our proposal", earnedPaise: 0 },
        ],
      },
    },
    activity: [
      { initials: "MK", text: "Mayank sent the price for Hindi on the booking flow", whenIso: on(-1) },
      {
        initials: "PS",
        text: "Priya asked for Hindi on the booking flow",
        whenIso: on(-1),
        quote: "Can the booking flow be in Hindi? Most of our HSR patients book in Hindi.",
      },
      { initials: "AK", text: "Aryan chased invoice INV-25-26/014", whenIso: on(-2) },
    ],
  };
}

/** The Overview for one pipeline row. Rows without a drawn Overview show what the Pipeline knows about them. */
export function clientFixture(row: PipelineRow, todayIso: string): ClientOverview {
  return row.id === "lumen-clinics" ? lumen(todayIso) : plainOverview(row);
}

/** What the Pipeline knows, and nothing invented: for a stored project too. */
export function plainOverview(row: PipelineRow): ClientOverview {
  return {
    headline: row.description ?? row.summary,
    shortName: row.name.split(" ")[0] ?? row.name,
    onClient: [],
    onUs: [],
    lifecycle: lifecycleFromStep(row),
    scope: emptyScope(),
    issues: [],
    phases: [],
    activity: row.activity,
  };
}
