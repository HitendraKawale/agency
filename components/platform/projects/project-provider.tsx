"use client";

// The project as both sides have it (lib/platform/desk.ts): the crew's shell and the client's each wrap their pages in this.
// An act goes in once and everything else follows from it, on both pages.
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from "react";
import { toast } from "@/components/platform/toast";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { owed } from "@/lib/invoices/status";
import type { ClientOverview } from "@/lib/platform/client";
import { settle, type Act, type Deed, type Desk, type Side } from "@/lib/platform/desk";
import { useDeeds } from "@/lib/platform/desk-store";
import { firstName, formatRupees, istDate } from "@/lib/platform/format";
import { moneySummary, type ClientMoney, type MoneySummary } from "@/lib/platform/money";
import type { PipelineRow } from "@/lib/platform/pipeline";
import { sectionHref, type Person, type ProjectFacts, type SectionId } from "@/lib/platform/project";
import type { ProposalRecord } from "@/lib/proposals/load";
import { WriteSheet, type Ask, type Draft } from "./write";

export type Given = {
  side: Side;
  /** who is looking */
  me: string;
  row: PipelineRow;
  facts: ProjectFacts;
  overview: ClientOverview;
  record: ProposalRecord | null;
  todayIso: string;
  /** it is a stored project; the acts of one aren't saved yet, so they stay on this page */
  live: boolean;
};

type Project = Omit<Given, "record"> &
  Omit<Desk, "money"> & {
    href: (section: SectionId) => string;
    person: (id: string) => Person;
    /** the client's own person, and whoever in the crew answers them */
    them: Person;
    lead: Person | null;
    /** the client's pages say "you" where the crew's say their name */
    yours: (who: string) => boolean;
    /** what it could be about, for a message */
    abouts: string[];
    /** its invoices and what they come to */
    money: { all: ClientMoney; sum: MoneySummary } | null;
    /** does it, and says so with a way to undo it; a signature has none */
    act: (act: Act, said?: string) => void;
    /** opens the box to write in, over whatever page this is */
    write: (ask: Ask) => void;
    received: (invoice: InvoiceRecord) => void;
  };
const Context = createContext<Project | null>(null);
export function useProject(): Project {
  const p = use(Context);
  if (!p) throw new Error("useProject outside a project");
  return p;
}

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export function ProjectProvider({ side, me, row: served, facts, overview: given, record, todayIso, live, children }: Given & { children: ReactNode }) {
  const { deeds, add, take } = useDeeds(served.id, !live);
  const [ask, setAsk] = useState<Ask | null>(null);
  const changes = given.forClient?.changes;
  const desk = useMemo(() => settle({ facts, money: given.money ?? null, changes: changes ?? [], record, todayIso }, deeds), [facts, given.money, changes, record, todayIso, deeds]);

  const act = useCallback(
    (a: Act, said?: string) => {
      const now = new Date();
      const deed: Deed = { id: crypto.randomUUID(), by: side, who: me, iso: istDate(now), time: clock.format(now), ...a };
      const whole = add(deed);
      if (!whole) toast("Sent, but this browser has no room left for the files. Only their names are kept.");
      else if (said) toast(said, a.kind === "sign" ? {} : { undo: () => take(deed.id) });
    },
    [add, take, side, me],
  );

  const byId = new Map(facts.people.map((p) => [p.id, p]));
  const person = (id: string): Person => byId.get(id) ?? { id, name: id, initials: "?", role: "" };
  const them = facts.people.find((p) => p.role === served.name) ?? { id: "client", name: served.contact.name, initials: "?", role: served.name };
  const lead = desk.team[0] ? person(desk.team[0]) : null;
  const all = desk.money;
  const sum = all && moneySummary(all, todayIso);

  // a signature moves the project on; what they have answered is nobody's to chase
  const signed = desk.record?.signed && !record?.signed;
  const row: PipelineRow = signed && ["request", "proposal", "revision"].includes(served.step) ? { ...served, step: "accepted", ball: "us" } : served;
  const done = new Set([...desk.changes.filter((c) => c.answer || c.asked).map((c) => c.title), ...facts.tasks.filter((t) => desk.given.has(t.id) || desk.open.some((o) => o.about === t.title)).map((t) => t.title)]);
  const paid = all?.invoices.filter((i) => i.state === "paid" || desk.claims.has(i.id)) ?? [];
  const overview: ClientOverview = {
    ...given,
    money: all ?? undefined,
    onClient: [
      ...desk.strands.filter((s) => s.stage === "ready").map((s) => ({ id: `try-${s.id}`, glyph: "waiting" as const, title: s.title, body: "It is ready, and they haven't said if it is right.", action: { label: "Open it", href: `${sectionHref(served.id, "activity")}?line=${s.id}` } })),
      ...given.onClient.filter((w) => ![...done].some((t) => w.title.startsWith(t)) && !paid.some((i) => i.number && w.title.includes(i.number))),
    ],
    onUs: [
      ...desk.open.map((d) => ({ id: d.id, glyph: d.broken ? ("failed" as const) : ("waiting" as const), title: `${firstName(them.name)} wrote${d.about ? ` about ${d.about}` : ""}`, body: d.text || "No words, only what they sent.", action: { label: "Answer", href: sectionHref(served.id, "activity") } })),
      ...(all?.invoices ?? []).filter((i) => desk.claims.has(i.id)).map((i) => ({ id: `claim-${i.id}`, glyph: "issued" as const, title: `${firstName(them.name)} says ${i.title} is paid`, body: `Look for ${formatRupees(owed(i))}${desk.claims.get(i.id) ? `, reference ${desk.claims.get(i.id)}` : ""}.`, action: { label: "Check it", href: sectionHref(served.id, "money") } })),
      ...desk.strands.filter((s) => s.stage === "building" && s.change).map((s) => ({ id: `build-${s.id}`, glyph: "active" as const, title: s.title, body: `${firstName(them.name)} agreed to the price. Say when it is ready to try.`, action: { label: "Open it", href: `${sectionHref(served.id, "activity")}?line=${s.id}` } })),
      ...given.onUs,
    ],
  };

  const to = side === "client" ? (lead?.name ?? "us") : firstName(them.name);
  const note = side === "client" && lead ? `${lead.name} answers` : `Goes to ${to}`;
  const sent = (d: Draft, a?: Ask) => {
    act({ kind: "say", ...d, ...(a?.broken && { broken: true }), ...(a?.to && { to: a.to }), ...(a?.back && { back: a.back }) }, `Sent to ${to}`);
    setAsk(null);
  };
  const value: Project = {
    side,
    me,
    facts,
    todayIso,
    live,
    ...desk,
    row,
    overview,
    href: (section) => sectionHref(served.id, section, side),
    person,
    them,
    lead,
    yours: (who) => side === "client" && who === me,
    abouts: [...desk.strands.filter((s) => s.stage !== "in" && s.stage !== "out").map((s) => s.title), ...given.phases.map((p) => p.name), ...(desk.record ? ["Contract"] : []), ...(all ? ["Money"] : [])],
    money: all && sum ? { all, sum } : null,
    act,
    write: (a) => setAsk({ ...a, from: document.activeElement }),
    received: (i) => act({ kind: "received", invoice: i.id }, `${i.title} paid, ${formatRupees(owed(i))}`),
  };
  return (
    <Context value={value}>
      {children}
      <WriteSheet ask={ask} onClose={() => setAsk(null)} abouts={value.abouts} note={note} onSend={sent} />
    </Context>
  );
}
