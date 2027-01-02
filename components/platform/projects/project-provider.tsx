"use client";

// The project as both sides have it (lib/platform/desk.ts): the crew's shell and the client's each wrap their pages in this.
// An act goes in once and everything else follows from it, on both pages. A stored project's shows at once and is sent
// (lib/projects/press.ts); if it is refused it goes away again, and what was written comes back.
import { createContext, startTransition, use, useEffect, useMemo, useOptimistic, useRef, useState, type ReactNode } from "react";
import { pressAction, undoPressAction } from "@/app/(platform)/admin/projects/[id]/press";
import { pressAction as pressAsClient } from "@/app/(platform)/c/[project]/press";
import { useMay } from "@/components/platform/access";
import { toast } from "@/components/platform/toast";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { owed } from "@/lib/invoices/status";
import type { FileLink } from "@/lib/handover/handover";
import type { ClientOverview } from "@/lib/platform/client";
import { daysWord, settle, type Act, type Deed, type Desk, type DeskBase, type Side } from "@/lib/platform/desk";
import { useDeeds } from "@/lib/platform/desk-store";
import { firstName, formatRupees, istDate } from "@/lib/platform/format";
import { moneySummary, type ClientMoney, type MoneySummary } from "@/lib/platform/money";
import type { PipelineRow } from "@/lib/platform/pipeline";
import { daysLate, problemGlyph, sectionHref, sections, type Person, type ProjectFacts, type SectionId } from "@/lib/platform/project";
import type { Pressed, TakeBack } from "@/lib/projects/press";
import type { ProposalRecord } from "@/lib/proposals/load";
import { eveningOf, hearBy } from "@/lib/requests/promise";
import type { Saved } from "@/lib/server/saved";
import { Intake } from "./keep";
import { Store } from "./pieces";
import { UpdateForm } from "./update-form";
import { addToDraft, keepDraft, WriteSheet, type Ask, type Draft } from "./write";

export type Given = {
  side: Side;
  /** who is looking */
  me: string;
  row: PipelineRow;
  facts: ProjectFacts;
  overview: ClientOverview;
  record: ProposalRecord | null;
  todayIso: string;
  /** updates go out by email on Tuesdays and Fridays (Settings, Automations) */
  digest?: boolean;
  /** links to what we delivered */
  delivered: FileLink[];
  /** the client's company, where the project has a name of its own */
  company?: string;
  /** the letter at the end of it, for the client: the day it was sent, and whether it asks for a quote */
  handover?: { iso: string; asks: boolean };
  /** what both sides did, and what was there when the page was read; null on the fixtures, whose acts stay in this browser */
  stored: { deeds: Deed[]; changes: DeskBase["changes"]; lastReply: number | null; rev: number } | null;
  /** one of the crew is looking at the client's page, where only the client can press anything */
  looking?: boolean;
};

/** What the toast says was done, and what may come next. */
type Said = string | { text: string; also?: { label: string; run: () => void } };

type Project = Omit<Given, "record" | "stored" | "company" | "digest"> &
  Omit<Desk, "money"> & {
    /** it is a stored project */
    live: boolean;
    company: string;
    /** whoever is looking may write to the other side: for us it takes the ability, and a client writes until it is paused or closed */
    writes: boolean;
    /** where the site can be seen, once there is an address */
    address: string | null;
    href: (section: SectionId) => string;
    /** the sections with something in them. A client's sidebar grows with the project; the others still open from their address */
    filled: SectionId[];
    person: (id: string) => Person;
    /** the client's own person, and whoever in the crew answers them */
    them: Person;
    lead: Person | null;
    /** the client's pages say "you" where the crew's say their name */
    yours: (who: string) => boolean;
    /** whether someone is the client's: their contact, or one of the people added */
    theirs: (who: string) => boolean;
    /** whether whoever is looking is the only one of the client's people, so what the client did is what they did */
    alone: boolean;
    /** who gets what is written here, as it is called in a sentence */
    to: string;
    /** the last day the contract can be signed */
    untilIso: string | null;
    /** what it could be about, for a message */
    abouts: string[];
    /** its invoices and what they come to */
    money: { all: ClientMoney; sum: MoneySummary } | null;
    /** does it, and says so with a way to undo it when it has one. `quiet` is for a form, which says itself why it was refused */
    act: (act: Act, said?: Said, quiet?: boolean) => Promise<Saved>;
    /** the phases an update can be about, once work has started; null before that, and for whoever may not write to them */
    work: NonNullable<ProjectFacts["work"]> | null;
    digest: boolean;
    /** opens the form that tells the client how it is going */
    postUpdate: () => void;
    /** opens the box to write in, over whatever page this is, with `more` already in it */
    write: (ask: Ask, more?: Pick<Draft, "text" | "pieces">) => void;
    /** the same, for something they wrote that is still open */
    answer: (said: Desk["open"][number]) => void;
    received: (invoice: InvoiceRecord) => void;
  };
const Context = createContext<Project | null>(null);
export function useProject(): Project {
  const p = use(Context);
  if (!p) throw new Error("useProject outside a project");
  return p;
}

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

const none: readonly Deed[] = [];
/** How long an undo is offered for something that emails them 10 seconds later. */
const UNDO_FOR_MS = 8000;

export function ProjectProvider({ side, me, row: served, facts, overview: given, record, todayIso, stored, digest = false, delivered, company, handover, looking = false, children }: Given & { children: ReactNode }) {
  const live = stored !== null;
  const writesToClients = useMay("clients");
  const kept = useDeeds(served.id, !live);
  const [sending, show] = useOptimistic(none, (all, d: Deed) => [...all, d]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [updating, setUpdating] = useState(false);
  const changes = stored?.changes ?? given.forClient?.changes;
  const deeds = useMemo(() => (stored ? [...stored.deeds, ...sending] : kept.deeds), [stored, sending, kept.deeds]);
  const desk = useMemo(() => settle({ facts, money: given.money ?? null, changes: changes ?? [], record, todayIso }, deeds), [facts, given.money, changes, record, todayIso, deeds]);

  // what a write has to have been right about: as the page was read, moved on by our own presses since
  const seen = useRef({ rev: stored?.rev ?? 0, lastReply: stored?.lastReply ?? null });
  useEffect(() => {
    if (stored) seen.current = { rev: stored.rev, lastReply: stored.lastReply };
  }, [stored]);
  /** presses go one at a time, so the second is right about what the first did */
  const line = useRef<Promise<unknown>>(Promise.resolve());

  const byId = new Map(facts.people.map((p) => [p.id, p]));
  const person = (id: string): Person => byId.get(id) ?? { id, name: id, initials: "?", role: "" };
  const them = facts.people.find((p) => p.id === "client" || p.role === served.name) ?? { id: "client", name: served.contact.name, initials: "?", role: served.name };
  const lead = desk.leadId ? person(desk.leadId) : null;
  const theirs = (who: string) => who === them.id || who.startsWith("client:");
  /** the client's people are more than whoever is looking: what one of them did isn't "you" to the others */
  const alone = side === "client" && !facts.people.some((p) => theirs(p.id) && p.id !== me);
  /** the one of them who did it, by first name */
  const nameOf = (who: string | undefined) => firstName((who && byId.get(who)?.name) || them.name);
  /** who gets what is written here: everyone on the other side */
  const to = side === "client" ? (lead?.name ?? "us") : facts.people.filter((p) => theirs(p.id)).length > 1 ? given.shortName : firstName(them.name);
  const all = desk.money;
  const sum = all && moneySummary(all, todayIso);

  // a signature moves the project on; what they have answered is nobody's to chase
  const signed = desk.record?.signed && !record?.signed;
  const posted = deeds.findLast((d) => d.kind === "update" && !d.told);
  const moved: PipelineRow = signed && ["request", "proposal", "revision"].includes(served.step) ? { ...served, step: "accepted", ball: "us" } : served;
  // what was just posted is how it is going, before the row is read again
  const row: PipelineRow = posted?.kind === "update" ? { ...moved, health: posted.health === "ontrack" ? undefined : posted.health } : moved;
  // the samples name their phases and nothing more
  const begun = facts.work ?? (!live && given.phases.some((x) => x.state === "active") ? { startedIso: given.phases[0]!.startIso, phases: given.phases.map((x) => ({ id: x.name, name: x.name, startIso: x.startIso, endIso: x.endIso, state: x.state === "active" ? ("now" as const) : x.state })) } : null);
  const done = new Set([...desk.changes.filter((c) => c.answer || c.asked).map((c) => c.title), ...facts.tasks.filter((t) => desk.given.has(t.id) || desk.open.some((o) => o.about === t.title)).map((t) => t.title)]);
  const lates = desk.tasks.filter((t) => daysLate(t, todayIso) > 0).sort((a, b) => a.endIso.localeCompare(b.endIso));
  const paid = all?.invoices.filter((i) => i.state === "paid" || desk.claims.has(i.id)) ?? [];
  const overview: ClientOverview = {
    ...given,
    money: all ?? undefined,
    onClient: [
      // a stored one is on the list already (lib/platform/waiting.ts)
      ...(live ? [] : desk.turns.filter((t) => t.kind === "sign").map((t) => ({ id: t.id, glyph: "proposal" as const, title: `Contract, version ${t.record.versions.at(-1)!.version}`, body: `${firstName(them.name)} hasn't signed it yet.`, action: { label: "Open it", href: sectionHref(served.id, "contract") } }))),
      ...desk.strands.filter((s) => s.stage === "ready").map((s) => ({ id: `try-${s.id}`, glyph: "waiting" as const, title: s.title, body: "It is ready, and they haven't said if it is right.", action: { label: "Open it", href: `${sectionHref(served.id, "activity")}?line=${s.id}` } })),
      ...given.onClient.filter((w) => ![...done].some((t) => w.title.startsWith(t)) && !paid.some((i) => i.number && w.title.includes(i.number))),
    ],
    onUs: [
      ...desk.open.map((d) => ({ id: d.id, glyph: d.broken ? ("failed" as const) : ("waiting" as const), title: `${nameOf(d.who)} wrote${d.about ? ` about ${d.about}` : ""}`, body: d.text || "No words, only what they sent.", action: { label: "Answer", href: sectionHref(served.id, "activity") } })),
      ...(all?.invoices ?? []).filter((i) => desk.claims.has(i.id)).map((i) => ({ id: `claim-${i.id}`, glyph: "issued" as const, title: `${nameOf(deeds.findLast((d) => d.kind === "paid" && d.invoice === i.id)?.who)} says ${i.title} is paid`, body: `Look for ${formatRupees(owed(i))}${desk.claims.get(i.id) ? `, reference ${desk.claims.get(i.id)}` : ""}.`, action: { label: "Check it", href: sectionHref(served.id, "money") } })),
      ...desk.strands.filter((s) => s.stage === "building" && s.change).map((s) => ({ id: `build-${s.id}`, glyph: "active" as const, title: s.title, body: `${given.shortName} agreed to the price. Say when it is ready to try.`, action: { label: "Open it", href: `${sectionHref(served.id, "activity")}?line=${s.id}` } })),
      ...lates.slice(0, 3).map((t) => ({ id: `late-${t.id}`, glyph: "overdue" as const, title: t.title, body: `${person(t.who).name}, ${daysWord(daysLate(t, todayIso))} late.` })),
      ...(lates.length > 3 ? [{ id: "late", glyph: "overdue" as const, title: `${lates.length - 3} more pieces of work are late`, body: "", action: { label: "See them", href: `${sectionHref(served.id, "calendar")}?view=list` } }] : []),
      // answered, and still broken
      ...desk.problems.filter((p) => p.state === "open" && !desk.open.some((d) => d.id === p.id)).map((p) => ({ id: `fix-${p.id}`, glyph: problemGlyph(p), title: p.title, body: p.from ? `${nameOf(p.from)} is waiting for it to be fixed.` : "It isn't fixed yet.", action: { label: "Open it", href: sectionHref(served.id, "site") } })),
      ...given.onUs,
    ],
  };

  const early = ["request", "proposal", "revision"].includes(row.step);
  const has: Record<SectionId, boolean> = {
    overview: true,
    contract: (desk.record?.versions.length ?? 0) > 0,
    activity: !early || desk.history.length > 7,
    calendar: !early && (desk.agreedIso !== null || desk.tasks.some((t) => !t.undated)),
    money: all !== null,
    site: Boolean(desk.site?.address || facts.shot || facts.cared || desk.problems.length),
    files: delivered.length > 0 || desk.history.some((c) => c.picture || c.pieces?.some((p) => p.kind !== "voice")) || (all?.invoices.some((i) => i.number) ?? false),
  };
  // a title that names them has said who gets it
  const note = ask && !ask.title.includes(to) ? `Goes to ${to}` : undefined;
  /** when a client hears back about something broken, said the day it is sent */
  const hear = (blocking: boolean) => `You'll hear by ${eveningOf(hearBy(new Date(), blocking))}.`;
  const write = (a: Ask, more?: Pick<Draft, "text" | "pieces">) => {
    if (looking) return onlyThem();
    if (more) addToDraft(a, more);
    setAsk({ ...a, from: document.activeElement, part: document.activeElement?.closest("[data-part]") });
  };
  const say = (said: Said, options: Parameters<typeof toast>[1] = {}) => (typeof said === "string" ? toast(said, options) : toast(said.text, { ...options, also: said.also }));
  const onlyThem = () => toast(`This is ${firstName(them.name)}'s page. Only they can do that here.`);
  /** What was written didn't go, or was taken back: it opens again, as it was. */
  const reopen = (a: Extract<Act, { kind: "say" }>, from?: Ask) => {
    const next: Ask = from ?? { title: a.broken ? "What's broken?" : a.to ? `Answer ${nameOf(deeds.find((d) => d.id === a.to)?.who)}` : `Write to ${to}`, placeholder: "", broken: a.broken, again: a.again, to: a.to, back: a.back };
    keepDraft(next, { text: a.text, about: a.about, pieces: a.pieces, broken: a.broken, blocking: a.blocking });
    setAsk({ ...next, from: null, reopened: Date.now() });
  };

  const send = async (a: Act): Promise<Saved<Pressed>> => {
    const ends = a.kind === "answer" ? (changes?.find((c) => c.id === a.change)?.ends?.toIso ?? null) : undefined;
    const press = { projectId: served.id, act: a, seen: { ...seen.current, ...(ends !== undefined && { endsIso: ends }) } };
    return (side === "crew" ? pressAction(press) : pressAsClient(press)).catch(() => ({ ok: false, message: "You're offline, or we are. Try again in a minute." }));
  };
  const takeBack = (undo: TakeBack, a: Act, from?: Ask) => {
    if (undo.kind === "act") return void act(undo.act);
    startTransition(async () => {
      const r = await undoPressAction({ projectId: served.id, undo }).catch(() => ({ ok: false as const, message: "Didn't undo. Try again." }));
      if (!r.ok) toast(r.message);
      else if (a.kind === "say") reopen(a, from);
    });
  };
  const store = (a: Act, deed: Deed, said?: Said, quiet?: boolean, from?: Ask) =>
    new Promise<Saved>((done) => {
      startTransition(async () => {
        show(deed);
        const before = line.current;
        const mine = before.then(() => send(a));
        line.current = mine;
        const r = await mine;
        done(r.ok ? { ok: true } : r);
        if (!r.ok) {
          if (!quiet) toast(r.message);
          if (a.kind === "say") reopen(a, from);
          return;
        }
        seen.current = { ...seen.current, ...r.seen };
        const { undo } = r;
        // what emails them can only be taken back before it goes
        if (said) say(said, undo ? { undo: () => takeBack(undo, a, from), ...(undo.kind !== "act" && { ms: UNDO_FOR_MS }) } : {});
      });
    });
  const act = (a: Act, said?: Said, quiet?: boolean, from?: Ask): Promise<Saved> => {
    if (looking) {
      onlyThem();
      return Promise.resolve({ ok: false, message: "Only they can do that here." });
    }
    const now = new Date();
    const deed: Deed = { id: crypto.randomUUID(), by: side, who: me, iso: istDate(now), time: clock.format(now), ...a };
    if (live) return store(a, deed, said, quiet, from);
    const whole = kept.add(deed);
    if (!whole) toast("Sent, but this browser has no room left for the files. Only their names are kept.");
    else if (said) say(said, a.kind === "sign" ? {} : { undo: () => kept.take(deed.id) });
    return Promise.resolve({ ok: true });
  };
  const sent = (d: Draft, a?: Ask) => {
    void act({ kind: "say", ...d, ...((d.broken || a?.broken) && { broken: true }), ...(a?.again && { again: a.again }), ...(a?.to && { to: a.to }), ...(a?.back && { back: a.back }) }, d.broken && side === "client" ? `${lead ? `${lead.name} has it` : "We have it"}. ${hear(d.blocking === true)}` : `Sent to ${to}`, false, a);
    setAsk(null);
  };
  const value: Project = {
    side,
    me,
    facts,
    todayIso,
    live,
    looking,
    delivered,
    company: company ?? served.name,
    handover,
    writes: side === "crew" ? writesToClients : !looking && (!facts.stopped || facts.cared === true),
    ...desk,
    address: desk.site?.address || null,
    row,
    overview,
    href: (section) => sectionHref(served.id, section, side),
    filled: sections.filter((s) => side === "crew" || has[s.id]).map((s) => s.id),
    person,
    them,
    lead,
    yours: (who) => side === "client" && who === me,
    theirs,
    alone,
    to,
    // a stored one is open for as long as they waited on us, too (lib/proposals/moment.ts)
    untilIso: served.proposal?.validUntilIso ?? desk.record?.versions.at(-1)?.validUntilIso ?? null,
    abouts: [...new Set([...desk.strands.filter((s) => s.stage !== "in" && s.stage !== "out").map((s) => s.title), ...given.phases.map((p) => p.name), ...(desk.record ? ["Contract"] : []), ...(all ? ["Money"] : [])])],
    money: all && sum ? { all, sum } : null,
    act,
    write,
    work: side === "crew" && writesToClients && !facts.stopped && row.step !== "closed" ? begun : null,
    digest,
    postUpdate: () => setUpdating(true),
    answer: (said) => write({ title: `Answer ${nameOf(said.who)}`, about: said.about, to: said.id, quote: said.text || undefined, placeholder: "What do you say?" }),
    received: (i) => void act({ kind: "received", invoice: i.id }, `${i.title} paid, ${formatRupees(owed(i))}`),
  };
  return (
    <Context value={value}>
      <Store value={live ? served.id : null}>
      {children}
      <Intake />
      {updating && <UpdateForm onClose={() => setUpdating(false)} />}
      <WriteSheet ask={ask} onClose={() => setAsk(null)} abouts={value.abouts} note={note} by={side === "client" && (desk.site?.address || facts.cared || facts.site?.stage === "Live") ? hear : null} onSend={sent} />
      </Store>
    </Context>
  );
}
