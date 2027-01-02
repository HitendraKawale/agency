// Pipeline rows for the build, until the database exists (M1). The clients are invented; the crew are real.
// The set is the one drawn on the Doop frame "A2 Pipeline, favicons + Display options", with dates given as
// offsets from today so "Today", "Tomorrow" and "2d late" stay true whenever the page is opened.
import { addDays } from "@/lib/platform/format";
import type { Crew, PipelineData, PipelineRow, RowHealth } from "@/lib/platform/pipeline";

export const crew: Crew[] = [
  { id: "aryan", name: "Aryan", initials: "AK" },
  { id: "mayank", name: "Mayank", initials: "MK" },
  { id: "hitendra", name: "Hitendra", initials: "HK" },
];

/** Who /admin runs as in development without a database, where there is no sign-in (lib/auth/server.ts). */
export const currentCrewId = "aryan";

type Seed = Omit<PipelineRow, "dueIso" | "activityIso" | "createdIso" | "activity" | "favicon" | "phases" | "said" | "launchIso"> & {
  /** days from today */
  due: number;
  /** days since the last activity */
  quiet: number;
  /** days since the request came in */
  age: number;
  favicon?: string;
  activity: { initials: string; text: string; ago: number; quote?: string }[];
  /** each phase as name, state, and days from today it ends (and ended, when it moved) */
  plan?: [name: string, state: "done" | "now" | "next", ends: number, was?: number][];
  /** the client has the phase that is on to approve */
  asked?: boolean;
  update?: { state: RowHealth["state"]; ago: number; body: string; author: string };
};

const seeds: Seed[] = [
  {
    id: "saanvi-textiles", clientId: "saanvi-textiles", name: "Saanvi Textiles", summary: "B2B ordering portal for 40 stockists",
    step: "request", ball: "us", source: { label: "Contact form" }, valuePaise: null, ownerId: "aryan",
    due: 0, quiet: 0, age: 0, favicon: "saanvi-textiles", contact: { name: "Meera Iyer", role: "Founder" },
    activity: [{ initials: "MI", text: "Meera sent a request from the contact form", ago: 0 }],
  },
  {
    id: "northfold-labs", clientId: "northfold-labs", name: "Northfold Labs", summary: "Investor dashboard rebuild",
    step: "request", ball: "us", source: { label: "Referral", referrer: "Neha Kapoor" }, valuePaise: null, ownerId: "mayank",
    due: 1, quiet: 1, age: 1, favicon: "northfold-labs", contact: { name: "Dev Malhotra", role: "Head of product" },
    activity: [{ initials: "NK", text: "Neha Kapoor referred Northfold Labs", ago: 1 }],
  },
  {
    urgency: "low",
    id: "kiran-rao", clientId: "kiran-rao", name: "Kiran Rao", summary: "Portfolio site, no website yet",
    step: "request", ball: "us", source: { label: "Call" }, valuePaise: null, ownerId: "aryan",
    due: 2, quiet: 2, age: 2, contact: { name: "Kiran Rao" },
    activity: [{ initials: "AK", text: "Aryan logged a 20 minute call", ago: 2 }],
  },
  {
    id: "kestrel-freight", clientId: "kestrel-freight", name: "Kestrel Freight", summary: "Driver app and dispatch console",
    step: "proposal", ball: "client", source: { label: "Contact form" }, valuePaise: 64_000_000, ownerId: "mayank",
    due: 7, quiet: 7, age: 14, favicon: "kestrel-freight", contact: { name: "Arjun Nair", role: "Operations lead" },
    proposal: { label: "Version 1 of 1 · 2 phases" },
    activity: [{ initials: "MK", text: "Mayank sent version 1", ago: 7 }],
  },
  {
    id: "halden-coffee", clientId: "halden-coffee", name: "Halden Coffee", summary: "Ordering site and loyalty app", description: "Ordering site and loyalty app for 14 cafés in Bengaluru.",
    step: "proposal", ball: "client", source: { label: "Contact form" }, valuePaise: 48_000_000, ownerId: "aryan",
    due: 10, quiet: 3, age: 14, favicon: "halden-coffee", contact: { name: "Ritika Menon", role: "Head of ops" },
    proposal: { label: "Version 2 of 2 · 3 phases" },
    activity: [
      { initials: "RM", text: "Ritika opened version 2 three times", ago: 3 },
      { initials: "AK", text: "Aryan sent version 2", ago: 4 },
      { initials: "RM", text: "Ritika asked for changes", ago: 6, quote: "Can the loyalty app move to phase 2? We want ordering live before Christmas." },
      { initials: "AK", text: "Aryan sent version 1", ago: 8 },
    ],
  },
  {
    urgency: "high",
    id: "moneybee", clientId: "moneybee", name: "Moneybee", summary: "Split phase 2 into two releases",
    step: "revision", ball: "us", flag: { tone: "attention", label: "Needs us" }, source: { label: "Referral", referrer: "Sana Qureshi" },
    valuePaise: 84_000_000, ownerId: "aryan", due: 3, quiet: 1, age: 30, favicon: "moneybee", contact: { name: "Vikram Shah", role: "CTO" },
    proposal: { label: "Version 3, draft" },
    activity: [{ initials: "VS", text: "Vikram asked to split phase 2 into two releases", ago: 1 }],
  },
  {
    urgency: "urgent", plan: [["Discovery", "done", -39], ["Build", "now", -2, -6], ["Launch", "next", 16, 12]], asked: true, update: { state: "late", ago: 2, body: "The booking calendar is waiting on access to the Kothrud clinic's system. Build now ends with Launch moving four days.", author: "Aryan" },
    id: "lumen-clinics", clientId: "lumen-clinics", name: "Lumen Clinics", summary: "Launch · invoice INV-25-26/014 overdue",
    step: "active", health: "late", ball: "client", flag: { tone: "bad", label: "Invoice overdue" }, source: { label: "Referral", referrer: "Priya Shetty" },
    valuePaise: 58_000_000, ownerId: "aryan", due: -2, quiet: 2, age: 90, favicon: "lumen-clinics", contact: { name: "Dr. Priya Shetty", role: "Director" },
    activity: [{ initials: "AK", text: "Aryan chased invoice INV-25-26/014", ago: 2 }],
  },
  {
    urgency: "high", plan: [["Design", "now", 9], ["Build", "next", 44]], update: { state: "atrisk", ago: 1, body: "Design stops on Wednesday if the brand files don't arrive.", author: "Hitendra" },
    id: "relay", clientId: "relay", name: "Relay", summary: "Design · brand files from client",
    step: "active", health: "atrisk", ball: "client", flag: { tone: "attention", label: "Waiting on client" }, source: { label: "Contact form" },
    valuePaise: 72_000_000, ownerId: "hitendra", due: 2, quiet: 4, age: 45, favicon: "relay", contact: { name: "Tara Bose", role: "Brand lead" },
    activity: [{ initials: "HK", text: "Hitendra asked for the brand files", ago: 4 }],
  },
  {
    plan: [["Design", "done", -21], ["Build", "now", 14], ["Launch", "next", 30]], update: { state: "ontrack", ago: 3, body: "Storm alerts work end to end on the test phones.", author: "Mayank" },
    id: "rainpulse", clientId: "rainpulse", name: "Rainpulse", summary: "Build · next milestone",
    step: "active", ball: "us", source: { label: "Contact form" }, valuePaise: 96_000_000, ownerId: "mayank",
    due: 14, quiet: 0, age: 60, favicon: "rainpulse", contact: { name: "Imran Khan", role: "Founder" },
    activity: [{ initials: "MK", text: "Mayank moved the next milestone to 16 Dec", ago: 0 }],
  },
  {
    id: "orbit-studio", clientId: "orbit-studio", name: "Orbit Studio", summary: "No reply for 34 days",
    step: "paused", ball: "client", flag: { tone: "attention", label: "Warning sent" }, source: { label: "Call" },
    valuePaise: 32_000_000, ownerId: "mayank", due: 57, quiet: 34, age: 120, favicon: "orbit-studio", contact: { name: "Nikhil Rao", role: "Studio lead" },
    activity: [{ initials: "MK", text: "Mayank sent the 30 day pause notice", ago: 4 }],
  },
];

export function pipelineFixture(todayIso: string): PipelineData {
  const rows: PipelineRow[] = seeds.map(({ due, quiet, age, favicon, activity, proposal, plan, asked, update, ...r }) => ({
    ...r,
    ...(plan && {
      phases: plan.map(([name, state, ends, was], i) => ({ id: name.toLowerCase(), name, state, startIso: i ? addDays(todayIso, (plan[i - 1]?.[2] ?? 0) + 1) : null, endIso: addDays(todayIso, ends), wasIso: was === undefined ? undefined : addDays(todayIso, was), approvedIso: state === "done" ? addDays(todayIso, ends) : undefined, asked: state === "now" && asked })),
      launchIso: addDays(todayIso, plan.at(-1)?.[2] ?? 0),
    }),
    ...(update && { said: { state: update.state, sinceIso: addDays(todayIso, -update.ago), body: update.body, author: update.author } }),
    dueIso: addDays(todayIso, due),
    activityIso: addDays(todayIso, -quiet),
    createdIso: addDays(todayIso, -age),
    favicon: favicon ? `/platform-dev/favicons/${favicon}.svg` : null,
    // a proposal that is out with the client is valid until its next deadline; a draft has no date yet
    proposal: proposal ? { label: proposal.label, validUntilIso: r.step === "proposal" ? addDays(todayIso, due) : undefined } : undefined,
    activity: activity.map((a) => ({ initials: a.initials, text: a.text, whenIso: addDays(todayIso, -a.ago), quote: a.quote })),
  }));
  return { rows, crew, todayIso, live: false };
}
