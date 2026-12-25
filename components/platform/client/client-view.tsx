"use client";

import { Menu } from "@base-ui/react/menu";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink, IconButton } from "@/components/platform/button";
import { editProjectAction } from "@/app/(platform)/admin/pipeline/actions";
import { ClientViewProp, ContactValue, shareAction, shareLabel } from "@/components/platform/client-share";
import { ContactForm } from "@/components/platform/contact-form";
import { NewInvoice } from "@/components/platform/invoice/new-invoice";
import { PayerForm } from "@/components/platform/invoice/payer-form";
import { pfPortal } from "@/components/platform/fonts";
import { ActivityItem, Avatar, Chip, Kbd, PropRow } from "@/components/platform/primitives";
import { ClientHead } from "@/components/platform/client/client-head";
import { EstimateView } from "@/components/platform/client/estimate-view";
import { MoneyView } from "@/components/platform/client/money-view";
import { useAgentTurns, WorkView } from "@/components/platform/client/work-view";
import { ScopeView } from "@/components/platform/scope-view";
import { LifecycleStep, PhaseRow, UpdateComposer, WaitingCard } from "@/components/platform/project";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { health as healthWords, UpdatePost } from "@/components/platform/thread";
import type { Billing, ProjectToBill } from "@/lib/invoices/load";
import { owed } from "@/lib/invoices/status";
import type { ClientOverview, ClientTab, ProjectUpdate, WaitingAction, WaitingItem } from "@/lib/platform/client";
import { acknowledge } from "@/lib/platform/fake-server";
import type { Command } from "@/lib/platform/commands";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { lifecyclePosition, lifecycleSteps } from "@/lib/platform/lifecycle";
import { toggleFavorite, useFavorites } from "@/lib/platform/favorites";
import { agoLabel, daysBetween, firstName, formatRupees } from "@/lib/platform/format";
import { activityKey, stepGlyph, stepLabel, type Crew, type PipelineRow } from "@/lib/platform/pipeline";
import { gstWord } from "@/lib/platform/tax";
import { applyToRow, type ProjectChange } from "@/lib/projects/change";
import { toast } from "@/components/platform/toast";
import { DetailsButton, SidePanel } from "@/components/platform/side-panel";
import { useIsPhone, useKey } from "@/components/platform/use-key";

type Props = {
  row: PipelineRow;
  overview: ClientOverview;
  owner: Crew | undefined;
  me: Crew | undefined;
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
 * Cmd K share the project with its client in /c, shown at once and rolled back with a toast if refused.
 */
export function ClientView({ row: served, overview, owner, me, bill, theirPage, tab, todayIso, live }: Props) {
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
  const [posted, setPosted] = useState<(ProjectUpdate & { sending: boolean }) | null>(null);
  const latest = posted ?? overview.update;
  const phase = overview.phases.find((p) => p.state === "active")?.name ?? latest?.phase ?? stepLabel[row.step];
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState<{ health: ProjectUpdate["health"]; body: string }>({ health: latest?.health ?? "ontrack", body: "" });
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
    !writing,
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
  const pageCommands = useMemo(() => {
    const group = row.name;
    const commands: Command[] = [
      {
        id: "page-post-update",
        group,
        label: "Post update",
        sub: `${healthWords[draft.health].word}, ${phase}`,
        lead: { kind: "icon", name: "broadcast" },
        keys: ["U"],
        run: { kind: "page", id: "post-update" },
      },
    ];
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
    if (canBill) {
      commands.push({ id: "page-invoice-new", group, label: "New invoice", lead: { kind: "icon", name: "invoice" }, run: { kind: "page", id: "invoice" } });
      commands.push({ id: "page-payer", group, label: "Who pays", sub: "The name, address and email on their invoices", lead: { kind: "icon", name: "user" }, run: { kind: "page", id: "payer" } });
    }
    if (shareKind) commands.push({ id: `page-${shareKind}`, group, label: shareLabel[shareKind], lead: { kind: "icon", name: "user" }, run: { kind: "page", id: shareKind } });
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
  }, [row.id, row.name, draft.health, phase, waitingKey, agent.approveLabel, agent.waiting?.reviewer, overdue, overdueTotal, overdueDays, favorite, canBill, shareKind, live, mayEdit]);
  useRegisterPageCommands(pageCommands, (id) => {
    if (id === "post-update") write();
    else if (id === "approve" && waitingKey) agent.approve(waitingKey);
    else if (id === "favorite") pin();
    else if (id === "contact") editContact();
    else if (id === "invoice") setInvoicing(true);
    else if (id === "payer") editPayer();
    else if (id === "share" || id === "unshare") edit({ kind: id });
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
          <Button ref={opener} tone="primary" onClick={write} aria-keyshortcuts="U">
            Post update
          </Button>
          <DetailsButton open={details} onToggle={toggleDetails} />
        </ClientHead>

        {tab === "overview" ? (
          <div className="pf-client-body">
            <h2 className="pf-client-headline">{overview.headline}</h2>
            <button type="button" className="pf-client-status" onClick={toggleDetails} aria-expanded={details}>
              <StatusGlyph state={stepGlyph[row.step]} />
              {stepLabel[row.step]}
              {overview.statusLine && <span className="dim">{overview.statusLine}</span>}
            </button>

            <div className="pf-waiting">
              <WaitingColumn heading={`Waiting on ${overview.shortName}`} items={overview.onClient} />
              <WaitingColumn heading="Waiting on us" items={overview.onUs} />
            </div>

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
            <WorkView agent={agent} />
          </div>
        ) : tab === "money" ? (
          <div className="pf-client-body">
            <MoneyView
              overview={overview}
              todayIso={todayIso}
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
            <StatusGlyph state={stepGlyph[row.step]} />
            {stepLabel[row.step]}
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
            <Chip label={row.source.label} value={row.source.referrer} />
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
          <ClientViewProp row={row} />
        </div>

        {writing && (
          <section className="pf-side-section">
            <UpdateComposer
              ref={field}
              state={draft.health}
              onState={(health) => setDraft((d) => ({ ...d, health }))}
              phase={phase}
              body={draft.body}
              onBody={(body) => setDraft((d) => ({ ...d, body }))}
              audience={`${firstName(row.contact.name)} sees this too.`}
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
              when={`${agoLabel(latest.whenIso, todayIso)}${posted?.sending ? " · Sending" : ""}`}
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
      {contact.key > 0 && <ContactForm key={contact.key} row={row} open={contact.open} onOpenChange={(open) => setContact((c) => ({ ...c, open }))} />}
    </div>
  );
}

function WaitingColumn({ heading, items }: { heading: string; items: WaitingItem[] }) {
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
            <WaitingCard key={it.id} tone="crew" glyph={it.glyph} title={it.title} body={it.body} action={it.action && <Action action={it.action} />} />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * A card's action. A link goes where it says. Something sent (a nudge, a resent price) is shown at once
 * with "Sending" beside it, the same way an optimistic message is, until the server confirms it.
 */
function Action({ action }: { action: WaitingAction }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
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
