// Inbox items and threads for the build, until the database exists (M1). The clients are invented and match
// the Pipeline fixture; the crew are real. Times are offsets from now, so "reply in 1h 50m" stays true. The set
// is the one drawn on the Doop frame "A1 Inbox", plus two items other crew own and four spam messages.
import type { InboxData, InboxItem, Person, Thread } from "@/lib/platform/inbox";
import { crew } from "./pipeline";

const aryan: Person = { name: "Aryan", initials: "AK" };
const mayank: Person = { name: "Mayank", initials: "MK" };
const hitendra: Person = { name: "Hitendra", initials: "HK" };
const priya: Person = { name: "Priya", initials: "PS" };
const ritika: Person = { name: "Ritika", initials: "RM" };
const arjun: Person = { name: "Arjun", initials: "AN" };
const imran: Person = { name: "Imran", initials: "IK" };
const tara: Person = { name: "Tara", initials: "TB" };

export function inboxFixture(nowIso: string): InboxData {
  const now = Date.parse(nowIso);
  /** minutes before now (negative: after now) */
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();

  const junk = spam(ago);
  const threads: Thread[] = [
    {
      id: "lumen-clinics",
      title: "Lumen Clinics",
      label: "Project thread",
      basis: ["v3 §1 Booking site", "v3 §2 Doctor pages", "v3 §3 Patient app", "v3 §4 Languages, English only"],
      entries: [
        { kind: "update", id: "u1", health: "atrisk", phase: "Launch", author: mayank, atIso: ago(1040), body: "Launch on 16 Dec holds if the clinic photos reach us by Saturday 5 Dec. Without them the doctor pages go live with initials." },
        { kind: "message", id: "m1", author: priya, crew: false, atIso: ago(938), anchor: "Clinic photos", state: "sent", body: "Photos tonight, after the last patient." },
        { kind: "message", id: "m2", author: priya, crew: false, atIso: ago(935), anchor: "Launch", state: "sent", body: "Also, can the booking flow be in Hindi? Half our patients at HSR ask for it." },
        { kind: "note", id: "n1", author: hitendra, atIso: ago(80), state: "sent", body: "Hindi slot search is about 2 days with the translation model we already use. Not in v3, so it should be priced." },
      ],
    },
    {
      id: "halden-coffee",
      title: "Halden Coffee",
      label: "Proposal thread",
      basis: [],
      pipelineId: "halden-coffee",
      entries: [
        { kind: "message", id: "m3", author: aryan, crew: true, atIso: ago(5200), anchor: "Version 1", state: "sent", body: "Version 1 is up. Three phases, ordering first, the loyalty app with it." },
        { kind: "message", id: "m4", author: ritika, crew: false, atIso: ago(200), anchor: "Version 2", state: "sent", body: "Can the loyalty app move to phase 2? We want ordering live before Christmas." },
      ],
    },
    {
      id: "kestrel-freight",
      title: "Kestrel Freight",
      label: "Proposal thread",
      basis: [],
      pipelineId: "kestrel-freight",
      entries: [
        { kind: "message", id: "m5", author: arjun, crew: false, atIso: ago(5), anchor: "Brand files", state: "sent", body: "Brand files for the driver app: the logo, the colours and the type on our trucks. Three attachments." },
      ],
    },
    {
      id: "unknown-jeweller",
      title: "+91 98450 12xxx",
      label: "Unknown sender",
      basis: [],
      entries: [
        { kind: "message", id: "m6", author: { name: "+91 98450 12xxx", initials: "?" }, crew: false, atIso: ago(252), state: "sent", body: "Hi, do you build Shopify stores for jewellers? We have two stores in Jayanagar." },
      ],
    },
    {
      id: "saanvi-textiles",
      title: "Saanvi Textiles",
      label: "New request",
      basis: [],
      pipelineId: "saanvi-textiles",
      entries: [
        { kind: "message", id: "m7", author: { name: "Meera", initials: "MI" }, crew: false, atIso: ago(120), anchor: "Contact form", state: "sent", body: "We need a B2B ordering portal for our 40 stockists. They order on WhatsApp today and we retype every order." },
      ],
    },
    {
      id: "moneybee-paid",
      title: "Moneybee",
      label: "Invoice",
      basis: [],
      entries: [{ kind: "event", id: "e1", glyph: "paid", atIso: ago(108), text: "Moneybee paid INV-25-26/012, ₹2,36,000 by UPI" }],
    },
    {
      id: "lumen-bounce",
      title: "Lumen Clinics",
      label: "Email",
      basis: [],
      entries: [{ kind: "event", id: "e2", glyph: "failed", atIso: ago(1500), text: "accounts@lumenclinics.in bounced. Invoices to Lumen are paused until someone fixes the address." }],
    },
    {
      id: "rainpulse",
      title: "Rainpulse",
      label: "Project thread",
      basis: ["v2 §1 App", "v2 §2 Dashboard", "v2 §3 Launch"],
      entries: [{ kind: "message", id: "m8", author: imran, crew: false, atIso: ago(40), anchor: "Build", state: "sent", body: "Can we see staging on Friday? The board meets Monday." }],
    },
    {
      id: "relay",
      title: "Relay",
      label: "Project thread",
      basis: ["v1 §1 Brand", "v1 §2 Site"],
      entries: [{ kind: "message", id: "m9", author: tara, crew: false, atIso: ago(15), anchor: "Brand files", state: "sent", body: "Brand files come Monday, sorry for the wait." }],
    },
  ];

  const items: InboxItem[] = [
    { id: "i1", kind: "message", ownerId: "aryan", sender: priya, title: "Priya", line: "Can the booking flow be in Hindi?", receivedIso: ago(935), replyByIso: ago(-110), threadId: "lumen-clinics", messageId: "m2" },
    { id: "i2", kind: "message", ownerId: "aryan", sender: ritika, title: "Ritika", line: "Can the loyalty app move to phase 2?", receivedIso: ago(200), replyByIso: ago(-200), threadId: "halden-coffee", messageId: "m4" },
    { id: "i3", kind: "message", ownerId: "aryan", sender: arjun, title: "Arjun", line: "Brand files, 3 attachments", receivedIso: ago(5), replyByIso: ago(-235), threadId: "kestrel-freight", messageId: "m5" },
    { id: "i4", kind: "message", ownerId: null, sender: { name: "+91 98450 12xxx", initials: "?" }, title: "+91 98450 12xxx", line: "Do you build Shopify stores for jewellers?", receivedIso: ago(252), replyByIso: null, threadId: "unknown-jeweller", messageId: "m6" },
    { id: "i5", kind: "request", ownerId: "aryan", sender: { name: "Saanvi Textiles", initials: "ST" }, title: "Saanvi Textiles", line: "B2B ordering portal for 40 stockists", receivedIso: ago(120), replyByIso: null, threadId: "saanvi-textiles", messageId: "m7" },
    { id: "i6", kind: "event", ownerId: "aryan", sender: null, glyph: "paid", title: "Moneybee paid INV-25-26/012", line: "₹2,36,000 by UPI", receivedIso: ago(108), replyByIso: null, threadId: "moneybee-paid" },
    { id: "i7", kind: "event", ownerId: "aryan", sender: null, glyph: "failed", title: "Email bounced", line: "accounts@lumenclinics.in · invoices paused for Lumen", receivedIso: ago(1500), replyByIso: null, threadId: "lumen-bounce" },
    { id: "i8", kind: "message", ownerId: "mayank", sender: imran, title: "Imran", line: "Can we see staging on Friday?", receivedIso: ago(40), replyByIso: ago(-200), threadId: "rainpulse", messageId: "m8" },
    { id: "i9", kind: "message", ownerId: "hitendra", sender: tara, title: "Tara", line: "Brand files come Monday", receivedIso: ago(15), replyByIso: ago(-225), threadId: "relay", messageId: "m9" },
    ...junk.items,
  ];

  return { items, threads: [...threads, ...junk.threads], crew, nowIso, live: false };
}

function spam(ago: (min: number) => string): { items: InboxItem[]; threads: Thread[] } {
  const lines = [
    ["Rank Boost", "Page one on Google for blankinterfaces.com in 30 days", 90],
    ["GuestPostHub", "Guest post on your blog?", 400],
    ["Lead Lists India", "50,000 verified CXO emails", 1600],
    ["+1 415 555 01xx", "Partnership opportunity", 2900],
  ] as const;
  const people = lines.map(([who]) => ({ name: who, initials: who.startsWith("+") ? "?" : who.slice(0, 2).toUpperCase() }));
  return {
    items: lines.map(([who, line, min], i) => ({
      id: `s${i + 1}`,
      kind: "message" as const,
      ownerId: null,
      sender: people[i] ?? null,
      title: who,
      line,
      receivedIso: ago(min),
      replyByIso: null,
      threadId: `spam-${i + 1}`,
      messageId: `sm${i + 1}`,
      spam: true,
    })),
    threads: lines.map(([who, line, min], i) => ({
      id: `spam-${i + 1}`,
      title: who,
      label: "Spam",
      basis: [],
      entries: [{ kind: "message" as const, id: `sm${i + 1}`, author: people[i] ?? { name: who, initials: "?" }, crew: false, atIso: ago(min), state: "sent" as const, body: line }],
    })),
  };
}
