"use client";

import { Menu } from "@base-ui/react/menu";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink, IconButton } from "@/components/platform/button";
import { editProjectAction } from "@/app/(platform)/admin/pipeline/actions";
import { PeopleProp } from "./people-prop";
import { ClientViewProp, ContactValue, shareAction, shareLabel } from "@/components/platform/client-share";
import { ContactForm } from "@/components/platform/contact-form";
import { NewInvoice } from "@/components/platform/invoice/new-invoice";
import { PayerForm } from "@/components/platform/invoice/payer-form";
import { pfPortal } from "@/components/platform/fonts";
import { ActivityItem, Avatar, Kbd, PropRow } from "@/components/platform/primitives";
import { ClientHead } from "@/components/platform/client/client-head";
import { EstimateView } from "@/components/platform/client/estimate-view";
import { MoneyView } from "@/components/platform/client/money-view";
import { ActButton, LiveWork, updateWhen } from "@/components/platform/client/live-work";
import { useWork } from "@/components/platform/client/use-work";
import { useAgentTurns, WorkView } from "@/components/platform/client/work-view";
import { ChangeForm } from "@/components/platform/changes/change-form";
import { ChangeButton, ChangesSection } from "@/components/platform/changes/changes-section";
import { useChanges } from "@/components/platform/changes/use-changes";
import { Choice } from "@/components/platform/choice";
import { DateField } from "@/components/platform/amount-field";
import { ScopeView } from "@/components/platform/scope-view";
import { LifecycleStep, PhaseRow, UpdateComposer, WaitingCard } from "@/components/platform/project";
import { CostsSection, LiveForm } from "@/components/platform/costs/costs-section";
import { FilesSection } from "@/components/platform/handover/files-section";
import { DocForm, FileForm, HandoverForm, QuoteForm } from "@/components/platform/handover/forms";
import { HandoverSection } from "@/components/platform/handover/handover-section";
import { useHandover } from "@/components/platform/handover/use-handover";
import { QuietProp } from "@/components/platform/quiet/quiet-prop";
import { clockAction, useQuiet } from "@/components/platform/quiet/use-quiet";
import { SourceValue } from "@/components/platform/referrals/source-prop";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { health as healthWords, UpdatePost } from "@/components/platform/thread";
import { endMove, type ChangePress } from "@/lib/changes/change";
import type { FileLink, HandoverPress } from "@/lib/handover/handover";
import type { Billing, ProjectToBill } from "@/lib/invoices/load";
import { owed } from "@/lib/invoices/status";
import type { ClientOverview, ClientTab, ProjectUpdate, QuietPress, WaitingAction, WaitingItem, WorkAct } from "@/lib/platform/client";
import { acknowledge } from "@/lib/platform/fake-server";
import type { Command } from "@/lib/platform/commands";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { lifecyclePosition, lifecycleSteps } from "@/lib/platform/lifecycle";
import { toggleFavorite, useFavorites } from "@/lib/platform/favorites";
import { agoLabel, daysBetween, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { activityKey, isOpen, rowGlyph, stepWord, type Crew, type PipelineRow } from "@/lib/platform/pipeline";
import { gstWord } from "@/lib/platform/tax";
import { applyToRow, type ProjectChange } from "@/lib/projects/change";
import { toast } from "@/components/platform/toast";
import { DetailsButton, SidePanel } from "@/components/platform/side-panel";
import { useIsPhone, useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import type { ProjectChanges } from "@/lib/server/changes";
import type { ProjectCosts } from "@/lib/server/costs";
import type { ProjectHandover } from "@/lib/server/handover";
import { currentPhase, updateProblem, type Health } from "@/lib/work/plan";

type Props = {
  row: PipelineRow;
  overview: ClientOverview;
  owner: Crew | undefined;
  me: Crew | undefined;
  /** what was priced outside the proposal, and the lines it says; null before it is signed, and on the fixtures */
  changes: ProjectChanges | null;
  /** what it costs to run each month and when it went live; null on the fixtures */
  costs: ProjectCosts | null;
  /** the letter, the quote, the files and the referral link; null on the fixtures */
  handover: ProjectHandover | null;
  /** what the Money tab can invoice, and who pays; null on the fixtures */
  bill: { toBill: ProjectToBill; billing: Billing } | null;
  /** whether "View as client" has a page to open */
  theirPage: boolean;
  tab: ClientTab;
  todayIso: string;
  /** on Postgres: sharing with the client is saved (the Pipeline's edit, lib/projects/edit.ts); the fixtures are read-only */
  live: boolean;
};

/**
 * The Client page (A3, an Object page): the title row with its four tabs, the body, and the properties column
 * on the right. Overview follows the client's own Project page (C2): what is waiting and on whom first, then
 * activity; the properties column carries the latest update and the timeline. On Postgres the More menu and
 * Cmd K share the project with its client in /c, shown at once and rolled back with a toast if refused. Once the proposal
 * is signed the work is there too (use-work.ts): start it, post an update, ask for a phase to be approved.
 */
export function ClientView({ row: served, overview, owner, me, changes, costs, handover, bill, theirPage, tab, todayIso, live }: Props) {
  // the row with a share change on its way to the server already applied
  const [row, applyChange] = useOptimistic(served, (r, change: ProjectChange) => applyToRow(r, change, todayIso));
  const [, startTransition] = useTransition();
  const mayEdit = useMay("projects");
  const mayShare = useMay("clients");
  const mayPrice = useMay("money");
  const share = live && mayShare ? shareAction(row) : null;
  const shareKind = share?.kind;
  const edit = (change: ProjectChange) => {
    const rev = served.rev;
    if (!live || rev === undefined) return;
    startTransition(async () => {
      applyChange(change);
      const result = await editProjectAction({ projectId: served.id, rev, change });
      if (!result.ok) toast(result.message);
    });
  };

  // the contact form, mounted anew each time so it starts from the contact as it is
  const [contact, setContact] = useState({ open: false, key: 0 });
  const editContact = () => setContact((c) => ({ open: true, key: c.key + 1 }));

  const router = useRouter();
  const [invoicing, setInvoicing] = useState(false);
  const [payer, setPayer] = useState({ open: false, key: 0 });
  const editPayer = () => setPayer((p) => ({ open: true, key: p.key + 1 }));

  // a client who has gone quiet (lib/chase), and the live date
  const { nudge, resend, busy: nudging } = useQuiet();
  const mayNudge = live && mayShare && row.wait !== undefined && !row.wait.nudged;
  const clock = live && mayEdit && row.step !== "closed" ? clockAction(row) : null;
  const { kind: clockKind, label: clockLabel } = clock ?? {};
  const pressQuiet = (press: QuietPress) => (press === "hold" ? edit({ kind: "hold" }) : press === "nudge" ? nudge(row) : resend(row));
  const [liveDate, setLiveDate] = useState({ open: false, key: 0 });
  const editLive = () => setLiveDate((l) => ({ open: true, key: l.key + 1 }));
  const mayLaunch = live && mayEdit && costs !== null;

  const favorites = useFavorites();
  const favorite = favorites.some((f) => f.id === row.id);
  const [favoriteFlash, setFavoriteFlash] = useState(0);
  const pin = () => {
    toggleFavorite({ id: row.id, name: row.name, favicon: row.favicon });
    setFavoriteFlash((n) => n + 1);
  };
  useKey("f", pin, [row.id, row.name, row.favicon]);

  // Post update (U): the composer opens above the latest update, which stays in view. Closing it keeps the
  // draft; posting shows the new update at once with "Sending" until the server has it.
  const { work } = overview;
  const { act, post: sendUpdate, busy } = useWork(row, work);
  const them = firstName(row.contact.name);
  // what the others changed, and whether an email went, arrives while you look
  useRefresh(live);
  const mayStart = live && mayEdit && row.step === "accepted" && work !== undefined && work.phases.length > 0;
  // changes: a press on a card or a row, and the form. A new one closed by accident keeps what was typed until it is saved
  const { saved: changeSaved, act: changeAct, busy: changing } = useChanges(row.name, them);
  const [pricing, setPricing] = useState<{ open: boolean; key: number; fromId: number | null; saved: boolean }>({ open: false, key: 0, fromId: null, saved: true });
  const mayChange = live && mayPrice && isOpen(row.step) && changes !== null;
  const priceIt = (fromId: number | null) => setPricing((p) => ({ open: true, saved: false, fromId, key: fromId === null && p.fromId === null && !p.saved ? p.key : p.key + 1 }));
  const pressChange = ({ kind, id }: ChangePress) => {
    const c = changes?.changes.find((x) => x.id === id);
    if (!c) return;
    if (kind === "open") priceIt(id);
    else changeAct(c, kind);
  };
  // the end of it: the letter and its quote, the files, and the forms for each, which keep what was typed until it is saved
  const { press: pressMail, going, fileSaved, busy: handing } = useHandover(row.id, row.name, them);
  const [ending, setEnding] = useState<{ form: "write" | "quote" | "doc"; open: boolean; key: number; saved: boolean }>({ form: "write", open: false, key: 0, saved: true });
  const end = (form: "write" | "quote" | "doc") => setEnding((e) => ({ form, open: true, saved: false, key: e.form === form && !e.saved ? e.key : e.key + 1 }));
  const endingForm = { projectId: row.id, them, contact: { name: row.contact.name, role: [row.contact.role, row.name].filter(Boolean).join(", ") }, open: ending.open, onOpenChange: (open: boolean) => setEnding((e) => ({ ...e, open })) };
  const endSaved = (said: string, sending: boolean) => {
    setEnding((e) => ({ ...e, saved: true }));
    if (sending) going(said);
    else toast(said, { about: row.name });
  };
  const [filing, setFiling] = useState<{ file: FileLink | null; open: boolean; key: number }>({ file: null, open: false, key: 0 });
  const editFile = (file: FileLink | null) => setFiling((f) => ({ file, open: true, key: f.key + 1 }));
  const pressHandover = (press: HandoverPress) => (press === "write" || press === "quote" ? end(press) : pressMail(press));
  const ended = handover?.handover ?? null;
  const handedOver = Boolean(ended?.sentIso);
  const mayWrite = live && mayShare && isOpen(row.step) && Boolean(handover?.ready) && !handedOver;
  const mayRemind = live && mayShare && ended?.quote.state === "asked" && !ended.quote.today;
  const mayFile = live && mayShare && handover !== null && (work !== undefined || handover.ready);
  useKey(
    "h",
    (e) => {
      e.preventDefault();
      end("write");
    },
    [],
    mayWrite,
  );
  const pricedFrom = changes?.changes.find((c) => c.id === pricing.fromId);
  const ends = work ? endMove(work, 1) : null;
  // a stored project has updates only while its work is on; the fixtures always do
  const mayPost = live ? mayShare && row.step === "active" && work !== undefined : true;
  const now = work && currentPhase(work);
  const [posted, setPosted] = useState<(ProjectUpdate & { sending: boolean }) | null>(null);
  const latest = posted ?? overview.update;
  const phase = overview.phases.find((p) => p.state === "active")?.name ?? latest?.phase ?? stepWord(row);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState<{ health: Health; body: string; phaseId?: string; movedTo: string | null }>({ health: latest?.health ?? "ontrack", body: "", movedTo: null });
  /** the phase the update is about: the one picked, or the one that is on */
  const about = work?.phases.find((p) => p.id === draft.phaseId) ?? now ?? work?.phases.at(-1);
  const movedTo = draft.health === "ontrack" ? null : draft.movedTo;
  const problem = work && about ? updateProblem(work, { phaseId: about.id, health: draft.health, body: draft.body, movedTo }, todayIso) : null;
  const field = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // the column may still be coming in: focusing must not scroll it
    if (writing) field.current?.focus({ preventScroll: true });
  }, [writing]);
  // the details column: opened from the header, the status line or `]`, and by Post update, which writes in it
  const phone = useIsPhone();
  const [details, setDetails] = useState(false);
  const toggleDetails = () => setDetails((d) => !d);
  useKey("bracketright", toggleDetails, []);
  useKey("escape", () => setDetails(false), [], details && !writing);
  const write = () => {
    setDetails(true);
    setWriting(true);
  };
  const close = () => {
    setWriting(false);
    opener.current?.focus();
  };
  const post = () => {
    if (work && about) {
      if (problem) return;
      const body = draft.body.trim();
      setPosted({ health: draft.health, phase: about.name, body, initials: me?.initials ?? "", author: me?.name ?? "", whenIso: todayIso, sending: true });
      setDraft({ health: draft.health, body: "", movedTo: null });
      close();
      startTransition(async () => {
        const went = await sendUpdate({ phaseId: about.id, health: draft.health, body, movedTo });
        // the page's own data has it now; if it was refused, the words go back in the box
        setPosted(null);
        if (went) return;
        setDraft(draft);
        setWriting(true);
      });
      return;
    }
    const update = { health: draft.health, phase, body: draft.body.trim(), initials: me?.initials ?? "", author: me?.name ?? "", whenIso: todayIso };
    setPosted({ ...update, sending: true });
    setDraft((d) => ({ ...d, body: "" }));
    close();
    void acknowledge().then(() => setPosted({ ...update, sending: false }));
  };
  useKey(
    "u",
    (e) => {
      e.preventDefault();
      write();
    },
    [writing],
    !writing && mayPost,
  );

  // the agent's turns live here so Approve works from the command menu on any tab; A approves anywhere on the page
  const agent = useAgentTurns(overview.issues, me, todayIso);
  const waitingKey = agent.waiting?.key;
  useKey(
    "a",
    (e) => {
      if (!waitingKey) return;
      e.preventDefault();
      agent.approve(waitingKey);
    },
    [waitingKey, agent],
    Boolean(waitingKey),
  );

  // this page's group in the command menu (Cmd K), rebuilt only when what it says changes; its commands come
  // back as events and run here with the page's current state
  const overdue = overview.money?.invoices.find((i) => i.state === "overdue");
  const overdueTotal = overdue ? owed(overdue) : 0;
  const overdueDays = overdue?.dueIso ? daysBetween(overdue.dueIso, todayIso) : 0;
  const canBill = bill !== null;
  const nowName = now?.name;
  const asked = Boolean(now?.askedAtIso);
  const pageCommands = useMemo(() => {
    const group = row.name;
    const commands: Command[] = [];
    if (mayStart) commands.push({ id: "page-start", group, label: "Start the work", keywords: "begin active kickoff", lead: { kind: "glyph", state: "active" }, run: { kind: "page", id: "start" } });
    if (mayPost) {
      commands.push({
        id: "page-post-update",
        group,
        label: "Post update",
        sub: `${healthWords[draft.health].word}, ${phase}`,
        lead: { kind: "icon", name: "broadcast" },
        keys: ["U"],
        run: { kind: "page", id: "post-update" },
      });
    }
    if (live && row.step === "active" && nowName) {
      if (mayShare && !asked) commands.push({ id: "page-ask", group, label: `Ask ${them} to approve ${nowName}`, lead: { kind: "icon", name: "check" }, run: { kind: "page", id: "ask" } });
      if (mayEdit) commands.push({ id: "page-approved", group, label: `${nowName} is already approved`, sub: `${them} said so`, keywords: "phone record", lead: { kind: "icon", name: "check" }, run: { kind: "page", id: "approved" } });
    }
    if (waitingKey) {
      commands.push({
        id: "page-approve",
        group,
        label: agent.approveLabel,
        sub: `${waitingKey}, the agent waits for ${agent.waiting?.reviewer ?? "a person"}`,
        lead: { kind: "icon", name: "check" },
        keys: ["A"],
        run: { kind: "page", id: "approve" },
      });
    }
    if (overdue) {
      commands.push({
        id: "page-invoice",
        group,
        label: `Open invoice ${overdue.number}`,
        sub: `${formatRupees(overdueTotal)}, overdue ${overdueDays} ${overdueDays === 1 ? "day" : "days"}`,
        lead: { kind: "icon", name: "invoice" },
        run: { kind: "go", href: `/admin/invoices/${overdue.id}` },
      });
    }
    if (mayChange) commands.push({ id: "page-change", group, label: "New change", sub: "A price for something the proposal doesn't cover", keywords: "price extra scope request", lead: { kind: "icon", name: "decision" }, run: { kind: "page", id: "change" } });
    if (mayWrite) commands.push({ id: "page-handover", group, label: "Write the handover", keywords: "letter finish end done quote referral", lead: { kind: "icon", name: "mail" }, keys: ["H"], run: { kind: "page", id: "handover" } });
    if (mayRemind) commands.push({ id: "page-remind-quote", group, label: `Remind ${them} about the quote`, keywords: "testimonial handover", lead: { kind: "icon", name: "mail" }, run: { kind: "page", id: "remind-quote" } });
    if (mayFile) commands.push({ id: "page-file", group, label: "Add a file", keywords: "deliverable link handover", lead: { kind: "icon", name: "file" }, run: { kind: "page", id: "file" } });
    if (canBill) {
      commands.push({ id: "page-invoice-new", group, label: "New invoice", lead: { kind: "icon", name: "invoice" }, run: { kind: "page", id: "invoice" } });
      commands.push({ id: "page-payer", group, label: "Who pays", sub: "The name, address and email on their invoices", lead: { kind: "icon", name: "user" }, run: { kind: "page", id: "payer" } });
    }
    if (shareKind) commands.push({ id: `page-${shareKind}`, group, label: shareLabel[shareKind], lead: { kind: "icon", name: "user" }, run: { kind: "page", id: shareKind } });
    if (mayNudge) commands.push({ id: "page-nudge", group, label: `Nudge ${them}`, keywords: "remind chase email waiting", lead: { kind: "icon", name: "mail" }, run: { kind: "page", id: "nudge" } });
    if (clockKind && clockLabel) commands.push({ id: "page-clock", group, label: clockLabel, keywords: "hold pause quiet inactivity", lead: { kind: "glyph", state: "paused" }, run: { kind: "page", id: clockKind } });
    if (mayLaunch) commands.push({ id: "page-live", group, label: "Set the live date", keywords: "launch monthly costs", lead: { kind: "icon", name: "calendar" }, run: { kind: "page", id: "live" } });
    if (live && mayEdit) commands.push({ id: "page-contact", group, label: "Edit contact", lead: { kind: "icon", name: "mail" }, run: { kind: "page", id: "contact" } });
    commands.push({
      id: "page-favorite",
      group,
      label: favorite ? "Remove from favorites" : "Add to favorites",
      lead: { kind: "icon", name: "plus" },
      keys: ["F"],
      run: { kind: "page", id: "favorite" },
    });
    return { group, commands, hides: [`client-${row.id}`, ...(canBill ? ["new-invoice"] : []), ...(overdue ? [`invoice-${overdue.id}`] : [])] };
  }, [row.id, row.name, draft.health, phase, waitingKey, agent.approveLabel, agent.waiting?.reviewer, overdue, overdueTotal, overdueDays, favorite, canBill, shareKind, live, mayEdit, mayShare, mayStart, mayPost, mayChange, row.step, nowName, asked, them, mayNudge, clockKind, clockLabel, mayLaunch, mayWrite, mayRemind, mayFile]);
  useRegisterPageCommands(pageCommands, (id) => {
    if (id === "post-update") write();
    else if (id === "start") act({ kind: "start" });
    else if ((id === "ask" || id === "approved") && now) act({ kind: id, phaseId: now.id });
    else if (id === "approve" && waitingKey) agent.approve(waitingKey);
    else if (id === "favorite") pin();
    else if (id === "contact") editContact();
    else if (id === "invoice") setInvoicing(true);
    else if (id === "payer") editPayer();
    else if (id === "change") priceIt(null);
    else if (id === "share" || id === "unshare" || id === "hold" || id === "release") edit({ kind: id });
    else if (id === "nudge") nudge(row);
    else if (id === "live") editLive();
    else if (id === "handover") end("write");
    else if (id === "remind-quote") pressMail("remind");
    else if (id === "file") editFile(null);
  });

  return (
    <div className="pf-client">
      <section className="pf-page">
        <ClientHead row={row} tab={tab}>
          <Menu.Root>
            <Menu.Trigger render={<IconButton icon="more" label="More" />} />
            <Menu.Portal>
              <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
                <Menu.Popup className="pf-pop pop pop-menu">
                  {mayStart && (
                    <Menu.Item className="menu-item" onClick={() => act({ kind: "start" })}>
                      <span className="grow">Start the work</span>
                    </Menu.Item>
                  )}
                  {mayChange && (
                    <Menu.Item className="menu-item" onClick={() => priceIt(null)}>
                      <span className="grow">New change</span>
                    </Menu.Item>
                  )}
                  {mayNudge && (
                    <Menu.Item className="menu-item" onClick={() => nudge(row)}>
                      <span className="grow">Nudge {them}</span>
                    </Menu.Item>
                  )}
                  {clock && (
                    <Menu.Item className="menu-item" onClick={() => edit({ kind: clock.kind })}>
                      <span className="grow">{clock.label}</span>
                    </Menu.Item>
                  )}
                  {share && (
                    <Menu.Item className="menu-item" onClick={() => edit({ kind: share.kind })}>
                      <span className="grow">{share.label}</span>
                    </Menu.Item>
                  )}
                  {live && mayEdit && (
                    <Menu.Item className="menu-item" onClick={editContact}>
                      <span className="grow">Edit contact</span>
                    </Menu.Item>
                  )}
                  {live && theirPage && (
                    <Menu.LinkItem className="menu-item" href={`/c/${row.id}`}>
                      <span className="grow">View as client</span>
                    </Menu.LinkItem>
                  )}
                  <Menu.Item className="menu-item" onClick={pin}>
                    <span className="grow">{favorite ? "Remove from favorites" : "Add to favorites"}</span>
                    <Kbd k="F" flash={favoriteFlash} />
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
          {mayStart && (
            <ActButton act={{ kind: "start" }} tone="primary" onAct={act} busy={busy}>
              Start the work
            </ActButton>
          )}
          {mayPost && (
            <Button ref={opener} tone="primary" onClick={write} aria-keyshortcuts="U">
              Post update
            </Button>
          )}
          <DetailsButton open={details} onToggle={toggleDetails} />
        </ClientHead>

        {tab === "overview" ? (
          <div className="pf-client-body">
            <h2 className="pf-client-headline">{overview.headline}</h2>
            <button type="button" className="pf-client-status" onClick={toggleDetails} aria-expanded={details}>
              <StatusGlyph state={rowGlyph(row)} />
              {row.health ? healthWords[row.health].word : stepWord(row)}
              {overview.statusLine && <span className="dim">{overview.statusLine}</span>}
            </button>

            <div className="pf-waiting">
              <WaitingColumn heading={`Waiting on ${overview.shortName}`} items={overview.onClient} onAct={act} onChange={pressChange} onQuiet={pressQuiet} onHandover={pressHandover} busy={busy || changing || nudging || handing} />
              <WaitingColumn heading="Waiting on us" items={overview.onUs} onAct={act} onChange={pressChange} onQuiet={pressQuiet} onHandover={pressHandover} busy={busy || changing || nudging || handing} />
            </div>

            {changes && <ChangesSection changes={changes.changes} them={them} open={isOpen(row.step)} onPress={pressChange} onNew={mayChange ? () => priceIt(null) : null} busy={changing} />}

            {handover && <HandoverSection projectId={row.id} data={handover} them={them} open={isOpen(row.step)} theirPage={theirPage} onPress={pressHandover} onDoc={() => end("doc")} onFile={() => editFile(null)} busy={handing} />}

            <section className="pf-client-section" aria-label="Lifecycle">
              <h3 className="pf-h">
                Lifecycle
                {lifecyclePosition(overview.lifecycle) && (
                  <span>
                    Step {lifecyclePosition(overview.lifecycle)} of {lifecycleSteps.length}
                  </span>
                )}
              </h3>
              <ol className="pf-lifecycle">
                {overview.lifecycle.map((e, i) => (
                  <LifecycleStep key={e.id} entry={e} number={i + 1} tone="crew" />
                ))}
              </ol>
            </section>

            {overview.activity.length > 0 && (
              <section className="pf-client-section">
                <h3 className="pf-h">Activity</h3>
                <ol className="pf-feed">
                  {[...overview.activity]
                    .sort((a, b) => b.whenIso.localeCompare(a.whenIso))
                    .map((a, i) => (
                      <ActivityItem key={activityKey(a, i)} initials={a.initials} action={a.text} when={agoLabel(a.whenIso, todayIso)} quote={a.quote} />
                    ))}
                </ol>
              </section>
            )}
          </div>
        ) : tab === "proposal" ? (
          <div className="pf-client-body">
            {overview.estimate && row.valuePaise !== null && (
              <EstimateView
                inputs={overview.estimate}
                shortName={overview.shortName}
                pricePaise={row.valuePaise}
                maintenancePaise={overview.money?.maintenance?.lines.reduce((sum, l) => sum + l.monthlyPaise, 0) ?? 0}
              />
            )}
            <ScopeView overview={overview} tone="crew" spaced={Boolean(overview.estimate && row.valuePaise !== null)} />
          </div>
        ) : tab === "work" ? (
          <div className="pf-client-body">
            {!live ? <WorkView agent={agent} /> : work ? <LiveWork work={work} them={them} open={isOpen(row.step)} todayIso={todayIso} onAct={act} busy={busy} /> : <p className="pf-none">The phases show here once {them} signs the proposal.</p>}
            {handover && (work || handover.ready || handover.files.length > 0) && <FilesSection projectId={row.id} about={row.name} files={handover.files} phases={work?.phases ?? []} onEdit={editFile} onSaved={fileSaved} />}
          </div>
        ) : tab === "money" ? (
          <div className="pf-client-body">
            <MoneyView
              overview={overview}
              todayIso={todayIso}
              costs={costs?.lines && <CostsSection projectId={row.id} clientName={row.name} them={them} shared={Boolean(row.sharedIso)} lines={costs.lines} launchedIso={costs.launchedIso} />}
              actions={
                canBill && (
                  <>
                    <Button onClick={editPayer}>Who pays</Button>
                    <Button onClick={() => setInvoicing(true)}>New invoice</Button>
                  </>
                )
              }
            />
          </div>
        ) : null}
      </section>

      <SidePanel open={details || phone} kind="details">
      <aside className="pf-peek-col pf-client-side" aria-label={`${row.name}, properties`}>
        <div className="pf-peek-props">
          <PropRow label="Step">
            <StatusGlyph state={rowGlyph({ ...row, health: undefined })} />
            {stepWord(row)}
          </PropRow>
          {(overview.proposal ?? row.proposal?.label) && <PropRow label="Proposal">{overview.proposal ?? row.proposal?.label}</PropRow>}
          {mayPrice && <PropRow label="Value">
            {row.valuePaise === null ? (
              <span className="dim">None yet</span>
            ) : (
              <>
                <span className="mono">{formatRupees(row.valuePaise)}</span>
                <span className="dim">{live ? gstWord : "+ GST"}</span>
              </>
            )}
          </PropRow>}
          {overview.paid && (
            <PropRow label="Paid">
              <span className="mono">{formatRupees(overview.paid.paidPaise)}</span>
              <span className="dim">of {formatRupees(overview.paid.totalPaise)}</span>
            </PropRow>
          )}
          <PropRow label="Source">
            <SourceValue row={row} />
          </PropRow>
          <PropRow label="Owner">
            {owner ? (
              <>
                <Avatar initials={owner.initials} />
                {owner.name}
              </>
            ) : (
              <span className="dim">Nobody has it</span>
            )}
          </PropRow>
          <PropRow label="Contact">
            <ContactValue row={row} onEdit={live && mayEdit ? editContact : undefined} />
          </PropRow>
          <PeopleProp row={row} live={live} />
          <ClientViewProp row={row} />
          <QuietProp row={row} />
          {costs && (mayLaunch || costs.launchedIso) && (
            <PropRow label="Live">
              {mayLaunch ? (
                <button type="button" className="pf-prop-edit" aria-label={`Live date: ${costs.launchedIso ? shortDate(costs.launchedIso) : "not set"}. Change`} onClick={editLive}>
                  {costs.launchedIso ? shortDate(costs.launchedIso) : <span className="dim">Not set</span>}
                </button>
              ) : (
                costs.launchedIso && shortDate(costs.launchedIso)
              )}
            </PropRow>
          )}
        </div>

        {writing && mayPost && (
          <section className="pf-side-section">
            <UpdateComposer
              ref={field}
              state={draft.health}
              onState={(health) => setDraft((d) => ({ ...d, health }))}
              phase={phase}
              body={draft.body}
              onBody={(body) => setDraft((d) => ({ ...d, body }))}
              audience={live && !row.sharedIso ? `Not shared with ${them}.` : `${them} sees this too.`}
              blocked={problem !== null}
              pick={
                work && about && (
                  <span className="pf-uc-phase">
                    <Choice value={about.id} label={about.name} name="Phase" align="start" closeOnPick options={work.phases.map((p) => ({ value: p.id, label: p.name }))} onChange={(phaseId) => setDraft((d) => ({ ...d, phaseId }))} />
                  </span>
                )
              }
              extra={
                about &&
                draft.health !== "ontrack" && (
                  <div className="pf-uc-date">
                    <DateField label={about.endIso ? `New end, was ${shortDate(about.endIso)}` : "New end"} iso={draft.movedTo} required onChange={(movedTo) => setDraft((d) => ({ ...d, movedTo }))} />
                  </div>
                )
              }
              onPost={post}
              onCancel={close}
            />
          </section>
        )}

        {latest && (
          <section className="pf-side-section">
            <h3 className="pf-h">Latest update</h3>
            <UpdatePost
              state={latest.health}
              phase={latest.phase}
              body={latest.body}
              initials={latest.initials}
              author={latest.author}
              when={posted?.sending ? "Sending" : work?.updates[0] ? updateWhen(work.updates[0], todayIso) : agoLabel(latest.whenIso, todayIso)}
            />
          </section>
        )}

        {overview.phases.length > 0 && (
          <section className="pf-side-section">
            <h3 className="pf-h">Timeline</h3>
            <div className="pf-phases">
              {overview.phases.map((p) => (
                <PhaseRow key={p.name} phase={p} />
              ))}
            </div>
          </section>
        )}
      </aside>
      </SidePanel>
      {bill && <NewInvoice projects={[bill.toBill]} open={invoicing} onOpenChange={setInvoicing} onMade={(id) => router.push(`/admin/invoices/${id}`)} />}
      {bill && payer.key > 0 && (
        <PayerForm key={payer.key} projectId={row.id} clientName={row.name} contactEmail={row.contact.email ?? ""} billing={bill.billing} open={payer.open} onOpenChange={(open) => setPayer((p) => ({ ...p, open }))} />
      )}
      {changes && pricing.key > 0 && (
        <ChangeForm
          key={pricing.key}
          projectId={row.id}
          them={them}
          lines={changes.lines}
          ends={ends && { phase: ends.phase, endIso: ends.fromIso }}
          from={pricedFrom}
          open={pricing.open}
          onOpenChange={(open) => setPricing((p) => ({ ...p, open }))}
          onSaved={(done) => {
            setPricing((p) => ({ ...p, saved: true }));
            changeSaved(done);
          }}
        />
      )}
      {costs && liveDate.key > 0 && row.rev !== undefined && <LiveForm key={liveDate.key} projectId={row.id} rev={row.rev} clientName={row.name} launchedIso={costs.launchedIso} open={liveDate.open} onOpenChange={(open) => setLiveDate((l) => ({ ...l, open }))} />}
      {handover && ending.key > 0 && ending.form === "write" && <HandoverForm key={ending.key} {...endingForm} title={work?.title || row.name} shared={Boolean(row.sharedIso)} handover={ended} onSaved={({ sent }) => endSaved(sent ? `Sending ${them} the handover` : "Draft kept", sent)} />}
      {ended && ending.key > 0 && ending.form === "quote" && <QuoteForm key={ending.key} {...endingForm} handover={ended} onSaved={({ asked }) => endSaved(asked ? `Asking ${them} about the quote` : "Draft kept", asked)} />}
      {ended && ending.key > 0 && ending.form === "doc" && <DocForm key={ending.key} {...endingForm} handover={ended} onSaved={() => endSaved("Handover doc changed", false)} />}
      {handover && filing.key > 0 && <FileForm key={filing.key} projectId={row.id} file={filing.file} phases={work?.phases ?? []} open={filing.open} onOpenChange={(open) => setFiling((f) => ({ ...f, open }))} onSaved={(label, done) => fileSaved(filing.file ? `${label} changed` : `${label} added`, done)} />}
      {contact.key > 0 && <ContactForm key={contact.key} row={row} open={contact.open} onOpenChange={(open) => setContact((c) => ({ ...c, open }))} />}
    </div>
  );
}

type OnAct = { onAct: (act: WorkAct) => void; onChange: (press: ChangePress) => void; onQuiet: (press: QuietPress) => void; onHandover: (press: HandoverPress) => void; busy: boolean };

function WaitingColumn({ heading, items, ...on }: { heading: string; items: WaitingItem[] } & OnAct) {
  return (
    <section>
      <h3 className="pf-h">
        {heading} <span>{items.length}</span>
      </h3>
      {items.length === 0 ? (
        <p className="pf-none">Nothing right now.</p>
      ) : (
        <div className="pf-cards">
          {items.map((it) => (
            <WaitingCard key={it.id} tone="crew" glyph={it.glyph} title={it.title} body={it.body} action={it.action && <><Action action={it.action} {...on} />{it.other && <Action action={it.other} {...on} />}</>} />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * A card's action. A link goes where it says. Something sent (a nudge, a resent price) is shown at once
 * with "Sending" beside it, the same way an optimistic message is, until the server confirms it. A change to a stored
 * project's work goes to use-work.ts, which says what it did in a toast.
 */
function Action({ action, onAct, onChange, onQuiet, onHandover, busy }: { action: WaitingAction } & OnAct) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  if ("act" in action) {
    return (
      <ActButton act={action.act} onAct={onAct} busy={busy}>
        {action.label}
      </ActButton>
    );
  }
  if ("change" in action) {
    return (
      <ChangeButton press={action.change} onPress={onChange} busy={busy}>
        {action.label}
      </ChangeButton>
    );
  }
  if ("quiet" in action) return <QuietButton action={action} onPress={onQuiet} busy={busy} />;
  if ("handover" in action) return <HandoverButton action={action} onPress={onHandover} busy={busy} />;
  if ("href" in action) {
    const external = /^https?:/.test(action.href);
    return (
      <ButtonLink href={action.href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined}>
        {action.label}
      </ButtonLink>
    );
  }
  if (state === "idle") {
    return (
      <Button
        onClick={() => {
          setState("sending");
          void acknowledge().then(() => setState("sent"));
        }}
      >
        {action.label}
      </Button>
    );
  }
  return (
    <p className="pf-sent" aria-live="polite">
      {action.sent}
      {state === "sending" && <span className="dim"> · Sending</span>}
    </p>
  );
}

/** Write the letter, send it again or remind them of the quote. Left out for someone who may not write to clients. */
function HandoverButton({ action, onPress, busy }: { action: { label: string; handover: HandoverPress }; onPress: (press: HandoverPress) => void; busy: boolean }) {
  return useMay("clients") ? (
    <Button disabled={busy} onClick={() => onPress(action.handover)}>
      {action.label}
    </Button>
  ) : null;
}

/** Nudge, Try again or Stop the clock on a card about a quiet client. Left out for someone who may not. */
function QuietButton({ action, onPress, busy }: { action: { label: string; quiet: QuietPress }; onPress: (press: QuietPress) => void; busy: boolean }) {
  const may = { clients: useMay("clients"), projects: useMay("projects") }[action.quiet === "hold" ? "projects" : "clients"];
  if (!may) return null;
  return (
    <Button disabled={busy} onClick={() => onPress(action.quiet)}>
      {action.label}
    </Button>
  );
}
