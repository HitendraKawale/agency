// What a project's own pages show until it is stored. Lumen Clinics is told in full, with the same days, people and
// amounts as its Client page (fixtures/client.ts); every other project shows what the Pipeline knows. All of it is invented.
import { addDays } from "@/lib/platform/format";
import { crew } from "@/lib/platform/fixtures/pipeline";
import type { Commit, Person, ProjectFacts, Task } from "@/lib/platform/project";
import type { PipelineRow } from "@/lib/platform/pipeline";

/** where the face is in each portrait, for a small circle */
const faces: Record<string, string> = { aryan: "60% 66%", mayank: "56% 46%", hitendra: "50% 42%", janvi: "50% 56%" };
const roles: Record<string, string> = { aryan: "Leads it", mayank: "Frontend", hitendra: "Backend", janvi: "Research" };
/** Everyone in the crew who can be put on a project. */
export const team: Person[] = [...crew, { id: "janvi", name: "Janvi", initials: "JV" }].map((c) => ({ ...c, photo: `/people/crew/${c.id}.webp`, face: faces[c.id], role: roles[c.id] ?? "Crew" }));

function lumen(todayIso: string): ProjectFacts {
  const on = (days: number) => addDays(todayIso, days);
  const said = (days: number, time: string, who: string, branch: string, text: string, more: Partial<Commit> = {}): Commit => ({ id: `${days}-${time}`, text, who, branch, whenIso: on(days), time, ...more });
  const does = (who: string, title: string, from: number, to: number, kind: Task["kind"] = "work"): Task => ({ id: title, who, title, startIso: on(from), endIso: on(to), kind });
  const did = (who: string, title: string, from: number, to: number): Task => ({ ...does(who, title, from, to), doneIso: on(to) });
  const visits = [6, 9, 4, 11, 18, 14, 22, 31, 26, 19, 34, 41, 38, 52];
  const errors = [0, 0, 0, 1, 0, 0, 4, 2, 0, 0, 0, 1, 0, 0];
  return {
    people: [...team, { id: "priya", name: "Priya", initials: "PS", role: "Lumen Clinics" }],
    team: ["aryan", "mayank", "hitendra"],
    stack: ["Next.js", "Postgres", "Razorpay", "Resend"],
    shot: { src: "/platform-dev/shots/lumen-booking.webp", alt: "Lumen's booking page: See a doctor today, with a time picker" },
    liveIso: on(14),
    branches: [
      { id: "discovery", label: "Discovery", lane: 1 },
      { id: "build", label: "Build", lane: 1 },
      { id: "sms", label: "Confirmation SMS", lane: 1, state: "active" },
      { id: "hindi", label: "Hindi", lane: 2, state: "waiting" },
    ],
    history: [
      said(0, "10:42", "mayank", "sms", "The SMS reached the test phone in 4 seconds", { detail: "Booked a test slot on staging. Pull request 48 is ready to go in." }),
      said(0, "09:10", "mayank", "sms", "Bookings now send a confirmation SMS", { detail: "Through the template Lumen registered, with a test for a message that fails to send." }),
      said(-1, "17:30", "mayank", "hindi", "Priced Hindi at ₹42,000", { detail: "The booking screens and the SMS, then a test with the HSR clinic. Launch moves four days." }),
      said(-1, "12:05", "priya", "hindi", "Asked for Hindi on the booking flow", { detail: "Can the booking flow be in Hindi? Most of our HSR patients book in Hindi." }),
      said(-2, "16:00", "aryan", "main", "Staging is live", { felt: [{ emoji: "🎉", who: ["priya"] }], opens: ["sms", "hindi"], detail: "Booking works end to end with real slots from the Indiranagar and HSR clinics.", picture: { src: "/platform-dev/shots/lumen-booking.webp", alt: "The booking page on staging" } }),
      said(-2, "10:15", "aryan", "main", "Reminded accounts about the Build invoice", { inside: true, detail: "It bounced. accounts@lumenclinics.in doesn't take mail." }),
      said(-3, "18:20", "priya", "main", "Approved Build", { merges: "build", detail: "This is exactly what we drew on the whiteboard. Go ahead with launch." }),
      said(-5, "15:40", "hitendra", "build", "Slots stay in step with the clinics' own calendar"),
      said(-9, "11:00", "aryan", "main", "Sent the Build invoice, ₹1,93,520", { shows: { kind: "invoice", id: 14 } }),
      said(-14, "17:15", "mayank", "build", "Doctor pages and search"),
      said(-24, "13:30", "hitendra", "build", "First booking made, start to finish", { moment: true }),
      said(-35, "10:00", "aryan", "main", "Started Build", { opens: ["build"] }),
      said(-37, "12:10", "priya", "main", "Paid for Discovery, ₹1,36,880", { moment: true, shows: { kind: "invoice", id: 11 }, detail: "₹1,25,280 by NEFT and ₹11,600 held back as TDS." }),
      said(-39, "16:45", "priya", "main", "Approved Discovery", { merges: "discovery" }),
      said(-46, "14:00", "janvi", "discovery", "Talked to 14 patients at both clinics", { detail: "Nine of them book by phone because the old form never says whether it worked." }),
      said(-57, "10:00", "aryan", "main", "Started Discovery", { opens: ["discovery"] }),
      said(-61, "19:05", "priya", "main", "Signed the proposal, version 3", { moment: true, shows: { kind: "version", version: 3 } }),
      said(-63, "12:30", "aryan", "main", "Sent version 3", { shows: { kind: "version", version: 3 } }),
      said(-75, "11:45", "aryan", "main", "Sent version 1", { shows: { kind: "version", version: 1 } }),
      said(-82, "09:20", "priya", "main", "Asked for a booking site and patient app"),
    ],
    tasks: [
      did("aryan", "Put staging live", -4, -2),
      does("aryan", "Book the HSR training day", -1, 0),
      does("aryan", "Launch checks with Priya", 7, 11),
      does("aryan", "Handover letter", 12, 13),
      does("mayank", "Doctor pages, last round", -5, -2),
      does("mayank", "Confirmation SMS", -1, 5),
      does("mayank", "Speed on slow phones", 6, 10),
      did("hitendra", "Slot sync", -7, -3),
      does("hitendra", "Priya's staging notes", 0, 6),
      does("hitendra", "Backups and alerts", 7, 12),
      { ...does("priya", "Clinic photos", 3, 3, "ask"), give: "files", why: "Without them the doctor pages launch with initials." },
      { ...does("priya", "Staging sign-off", 10, 10, "ask"), give: "word", why: "Your yes is what lets it go live." },
    ],
    site: {
      address: "staging.lumenclinics.in",
      stage: "Staging",
      days: visits.map((v, i) => ({ iso: on(i - 13), visits: v, errors: errors[i] ?? 0 })),
      sources: [
        { name: "Link in our emails", visits: 148 },
        { name: "WhatsApp", visits: 96 },
        { name: "Typed the address", visits: 61 },
        { name: "Google", visits: 20 },
      ],
      problems: [
        { id: "p3", title: "The slot list is blank when a clinic is closed", where: "/book/hsr", state: "open", seen: 1, whenIso: on(-2), who: "hitendra" },
        { id: "p2", title: "Booking fails when two people pick one slot", where: "/api/book", state: "fixed", seen: 6, whenIso: on(-6), who: "hitendra", note: "The second person now sees the next free time." },
        { id: "p1", title: "Doctor photos don't load on iPhone 8", where: "/doctors", state: "fixed", seen: 1, whenIso: on(-10), who: "mayank", note: "They are sent as JPEG there." },
      ],
    },
    update: { health: "late", phase: "Launch", body: "The doctor pages are two days over, so the texts to patients start later than we said. Launch day hasn't moved.", movedTo: null, who: "aryan", iso: on(-2) },
    resources: [
      { id: "doc:1", label: "How booking works", doc: { id: 1, body: "A patient books from a phone, usually in the evening.\n\n## The steps\n\n1. Pick a clinic\n2. Pick a doctor, or **anyone who is free**\n3. Pick a time and pay\n\n## What we agreed\n\n- A slot is held for ten minutes while they pay\n- The clinic can close a day, and the slots go at once\n- No account: a phone number is enough\n\n> Nine in fourteen patients book by phone today, because the old form never says whether it worked.\n\n## Still open\n\n- [ ] Who changes a doctor's hours\n- [x] Which clinics open first" }, who: "aryan", whenIso: on(-20) },
      { id: "repo", label: "lumen-booking", url: "https://github.com/example/lumen-booking", who: "mayank", whenIso: on(-35) },
      { id: "figma", label: "Booking flow", url: "https://www.figma.com/design/example/Booking-flow", who: "aryan", whenIso: on(-50) },
    ],
  };
}

/** "Sent version 2" is about version 2. */
function versionIn(text: string): Commit["shows"] {
  const version = Number(/\b(?:sent|signed|accepted)\b.*\bversion (\d+)/i.exec(text)?.[1]);
  return version ? { kind: "version", version } : undefined;
}

export function projectFixture(row: PipelineRow, todayIso: string): ProjectFacts {
  if (row.id === "lumen-clinics") return lumen(todayIso);
  const client: Person = { id: "client", name: row.contact.name, initials: row.contact.name.split(" ").map((w) => w[0]).join("").slice(0, 2), role: row.name };
  const people = [...team, client];
  return {
    people,
    team: row.ownerId ? [row.ownerId] : [],
    stack: [],
    liveIso: null,
    branches: [],
    history: row.activity.map((a, i) => ({ id: String(i), text: a.text, shows: versionIn(a.text), detail: a.quote, who: people.find((p) => p.initials === a.initials)?.id ?? "client", whenIso: a.whenIso, branch: "main", inside: /\b(opened|chased|referred)\b/i.test(a.text) })),
    tasks: [],
    site: null,
  };
}
