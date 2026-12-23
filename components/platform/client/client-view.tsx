"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { Button, ButtonLink, IconButton } from "@/components/platform/button";
import { editProjectAction } from "@/app/(platform)/admin/pipeline/actions";
import { ClientViewProp, ContactValue, shareAction, shareLabel } from "@/components/platform/client-share";
import { ContactForm } from "@/components/platform/contact-form";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { ActivityItem, Avatar, Chip, Kbd, ProjectIcon, PropRow } from "@/components/platform/primitives";
import { EstimateView } from "@/components/platform/client/estimate-view";
import { MoneyView } from "@/components/platform/client/money-view";
import { useAgentTurns, WorkView } from "@/components/platform/client/work-view";
import { ScopeView } from "@/components/platform/scope-view";
import { LifecycleStep, PhaseRow, UpdateComposer, WaitingCard } from "@/components/platform/project";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { health as healthWords, UpdatePost } from "@/components/platform/thread";
import { clientTabs, type ClientOverview, type ClientTab, type ProjectUpdate, type WaitingAction, type WaitingItem } from "@/lib/platform/client";
import { acknowledge } from "@/lib/platform/fake-server";
import type { Command } from "@/lib/platform/commands";
import { invoiceSlug, invoiceStatus, invoiceTotals, type Issuer } from "@/lib/platform/invoice";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { lifecyclePosition, lifecycleSteps } from "@/lib/platform/lifecycle";
import { toggleFavorite, useFavorites } from "@/lib/platform/favorites";
import { agoLabel, daysBetween, firstName, formatRupees } from "@/lib/platform/format";
import { activityKey, stepGlyph, stepLabel, type Crew, type PipelineRow } from "@/lib/platform/pipeline";
import { applyToRow, type ProjectChange } from "@/lib/projects/change";
import { toast } from "@/components/platform/toast";

type Props = {
  row: PipelineRow;
  overview: ClientOverview;
  owner: Crew | undefined;
  me: Crew | undefined;
  issuer: Issuer;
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
export function ClientView({ row: served, overview, owner, me, issuer, tab, todayIso, live }: Props) {
  // the row with a share change on its way to the server already applied
  const [row, applyChange] = useOptimistic(served, (r, change: ProjectChange) => applyToRow(r, change, todayIso));
  const [, startTransition] = useTransition();
  const share = live ? shareAction(row) : null;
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

  const favorites = useFavorites();
  const favorite = favorites.some((f) => f.id === row.id);
  const [favoriteFlash, setFavoriteFlash] = useState(0);
  const pin = () => {
    toggleFavorite({ id: row.id, name: row.name, favicon: row.favicon });
    setFavoriteFlash((n) => n + 1);
  };
  useHotkeys("f", pin, { enabled: !contact.open, enableOnFormTags: false }, [row.id, row.name, row.favicon]);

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
    if (writing) field.current?.focus();
  }, [writing]);
  const write = () => setWriting(true);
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
  useHotkeys(
    "u",
    (e) => {
      e.preventDefault();
      write();
    },
    { enabled: !writing && !contact.open, enableOnFormTags: false },
    [writing, contact.open],
  );

  // the agent's turns live here so Approve works from the command menu on any tab; A approves anywhere on the page
  const agent = useAgentTurns(overview.issues, me, todayIso);
  const waitingKey = agent.waiting?.key;
  useHotkeys(
    "a",
    (e) => {
      if (!waitingKey) return;
      e.preventDefault();
      agent.approve(waitingKey);
    },
    { enabled: Boolean(waitingKey) && !contact.open, enableOnFormTags: false },
    [waitingKey, agent],
  );

  // this page's group in the command menu (Cmd K), rebuilt only when what it says changes; its commands come
  // back as events and run here with the page's current state
  const overdue = overview.money?.invoices.find((i) => invoiceStatus(i, todayIso) === "overdue");
  const overdueTotal = overdue && overview.money ? invoiceTotals(overdue, overview.money.profile, issuer).totalPaise : 0;
  const overdueDays = overdue ? daysBetween(overdue.dueIso, todayIso) : 0;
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
        run: { kind: "open", href: `/admin/clients/${row.id}/invoices/${invoiceSlug(overdue.number)}?today=${todayIso}` },
      });
    }
    if (shareKind) commands.push({ id: `page-${shareKind}`, group, label: shareLabel[shareKind], lead: { kind: "icon", name: "user" }, run: { kind: "page", id: shareKind } });
    if (live) commands.push({ id: "page-contact", group, label: "Edit contact", lead: { kind: "icon", name: "mail" }, run: { kind: "page", id: "contact" } });
    commands.push({
      id: "page-favorite",
      group,
      label: favorite ? "Remove from favorites" : "Add to favorites",
      lead: { kind: "icon", name: "plus" },
      keys: ["F"],
      run: { kind: "page", id: "favorite" },
    });
    return { group, commands, hides: [`client-${row.id}`, ...(overdue ? [`invoice-${overdue.number}`] : [])] };
  }, [row.id, row.name, draft.health, phase, waitingKey, agent.approveLabel, agent.waiting?.reviewer, overdue, overdueTotal, overdueDays, favorite, todayIso, shareKind, live]);
  useRegisterPageCommands(pageCommands, (id) => {
    if (id === "post-update") write();
    else if (id === "approve" && waitingKey) agent.approve(waitingKey);
    else if (id === "favorite") pin();
    else if (id === "contact") editContact();
    else if (id === "share" || id === "unshare") edit({ kind: id });
  });

  return (
    <div className="pf-client">
      <section className="pf-page">
        <header className="pf-head">
          <Link href="/admin/pipeline" className="pf-crumb">
            Pipeline
          </Link>
          <span className="pf-crumb-sep">
            <Icon name="chevron" />
          </span>
          <h1 className="pf-client-name">
            <ProjectIcon src={row.favicon} size="xs" />
            {row.name}
          </h1>
          <nav className="pf-client-tabs" aria-label="Client">
            {clientTabs.map((t) => (
              <Link
                key={t.id}
                href={t.id === "overview" ? `/admin/clients/${row.id}` : `/admin/clients/${row.id}?tab=${t.id}`}
                className="vt"
                data-pf="ViewTab"
                data-active={t.id === tab ? "true" : "false"}
                aria-current={t.id === tab ? "page" : undefined}
              >
                {t.label}
              </Link>
            ))}
          </nav>
          <span className="pf-grow" />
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
                  {live && (
                    <Menu.Item className="menu-item" onClick={editContact}>
                      <span className="grow">Edit contact</span>
                    </Menu.Item>
                  )}
                  {live && (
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
        </header>

        {tab === "overview" ? (
          <div className="pf-client-body">
            <h2 className="pf-client-headline">{overview.headline}</h2>
            <p className="pf-client-status">
              <StatusGlyph state={stepGlyph[row.step]} />
              {stepLabel[row.step]}
              {overview.statusLine && <span className="dim">{overview.statusLine}</span>}
            </p>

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
            <MoneyView rowId={row.id} overview={overview} issuer={issuer} todayIso={todayIso} />
          </div>
        ) : null}
      </section>

      <aside className="pf-peek-col pf-client-side" aria-label={`${row.name}, properties`}>
        <div className="pf-peek-props">
          <PropRow label="Step">
            <StatusGlyph state={stepGlyph[row.step]} />
            {stepLabel[row.step]}
          </PropRow>
          {(overview.proposal ?? row.proposal?.label) && <PropRow label="Proposal">{overview.proposal ?? row.proposal?.label}</PropRow>}
          <PropRow label="Value">
            {row.valuePaise === null ? (
              <span className="dim">None yet</span>
            ) : (
              <>
                <span className="mono">{formatRupees(row.valuePaise)}</span>
                <span className="dim">+ GST</span>
              </>
            )}
          </PropRow>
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
            <ContactValue row={row} onEdit={live ? editContact : undefined} />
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
            <WaitingCard key={it.id} tone="crew" glyph={it.glyph} title={it.title} body={it.body} action={<Action action={it.action} />} />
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
