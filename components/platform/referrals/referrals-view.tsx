"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { answerInviteAction, endReferrerAction, tellReferrerAction, undoInviteAnswerAction, untellReferrerAction } from "@/app/(platform)/admin/referrals/actions";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { Choice } from "@/components/platform/choice";
import { Cursor } from "@/components/platform/cursor";
import { Icon } from "@/components/platform/icon";
import { MorphSheet } from "@/components/platform/morph-sheet";
import { Avatar, StateNotice } from "@/components/platform/primitives";
import { SidePanel } from "@/components/platform/side-panel";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { useIsPhone, useKey } from "@/components/platform/use-key";
import { useRefresh } from "@/components/platform/use-refresh";
import { LinkTabs } from "@/components/platform/view-tabs";
import { yearLabel } from "@/lib/invoices/number";
import type { Command } from "@/lib/platform/commands";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { onInteractive } from "@/lib/platform/keys";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import type { WaitingInvite } from "@/lib/referrals/invite";
import type { ReferralsData } from "@/lib/referrals/load";
import { buildReferrals, clientsOf, earned, groupGlyph, groupLabel, linkText, linkUrl, owedTo, paidOut, referralViews, referralYears, type PayoutMethod, type ReferralGroup, type ReferralView, type ReferrerRecord, type TaggedRow, type Working } from "@/lib/referrals/share";
import { notSaved } from "@/lib/server/saved";
import { CostForm } from "./cost-form";
import { InvitePeek } from "./invite-peek";
import { PayoutForm } from "./payout-form";
import { ReferrerForm } from "./referrer-form";
import { ReferrerPeek, usualMethod, type PeekDo } from "./referrer-peek";
import { TagForm } from "./tag-form";
import "./referrals.css";

type Props = ReferralsData & { invites: WaitingInvite[]; todayIso: string; live: boolean; view: ReferralView; year: number; initialPeek?: string; initialNew?: boolean };

/** The form over the page. It keeps what it was opened on while it closes. */
type Form = { which: "add" } | { which: "edit" | "tag"; r: ReferrerRecord } | { which: "pay"; r: ReferrerRecord; method: PayoutMethod } | { which: "cost"; r: ReferrerRecord; w: Working };

const href = (view: ReferralView, year: number, now: number) => {
  const q = new URLSearchParams({ ...(view !== "all" && { view }), ...(year !== now && { year: String(year) }) }).toString();
  return `/admin/referrals${q && `?${q}`}`;
};

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => ([...w][0] ?? "").toUpperCase())
    .join("");

/**
 * A9 Referrals: what the people who send us clients have earned, by where they stand, and one of them beside the list.
 * J and K move, Space opens one, P records a payout, T tags a request to them, E edits and C adds someone.
 */
export function ReferralsView({ referrers, tagged, taggable, clients, invites, todayIso, live, view, year, initialPeek, initialNew = false }: Props) {
  const router = useRouter();
  const maySend = useMay("clients");
  const groups = useMemo(() => buildReferrals(referrers, view), [referrers, view]);
  const years = useMemo(() => referralYears(referrers, todayIso), [referrers, todayIso]);
  const thisYear = referralYears([], todayIso)[0] ?? year;
  const ids = useMemo(() => (view === "tagged" ? tagged.map((t) => t.id) : [...(view === "all" ? invites.map((i) => inviteRow(i.id)) : []), ...groups.flatMap((g) => g.rows.map((r) => r.id))]), [view, tagged, groups, invites]);
  useRefresh(live);

  const [focusId, setFocusId] = useState<string | null>(initialPeek ?? null);
  const [peekOpen, setPeekOpen] = useState(initialPeek !== undefined);
  const scroller = useRef<HTMLDivElement>(null);
  const focused = view === "tagged" ? undefined : referrers.find((r) => r.id === focusId && ids.includes(r.id));
  const focusedInvite = view === "all" ? invites.find((i) => inviteRow(i.id) === focusId) : undefined;
  useEffect(() => {
    if (focusId) scroller.current?.querySelector(`[data-row-id="${CSS.escape(focusId)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);
  const move = (delta: 1 | -1) => (e: KeyboardEvent) => {
    e.preventDefault();
    const at = focusId === null ? -1 : ids.indexOf(focusId);
    const next = at === -1 ? (delta === 1 ? 0 : ids.length - 1) : Math.min(ids.length - 1, Math.max(0, at + delta));
    setFocusId(ids[next] ?? null);
  };

  // beside the list on a desktop; on a phone the row you press grows into it, and it keeps its last person while it closes
  const phone = useIsPhone();
  const wanted = peekOpen && (focused !== undefined || focusedInvite !== undefined);
  const [shownId, setShownId] = useState<string | null>(null);
  const focusedRow = focused?.id ?? (focusedInvite && inviteRow(focusedInvite.id));
  if (focusedRow && focusedRow !== shownId) setShownId(focusedRow);
  const shown = referrers.find((r) => r.id === shownId);
  const shownInvite = invites.find((i) => inviteRow(i.id) === shownId);
  const [answering, startAnswer] = useTransition();
  const answer = (i: WaitingInvite, said: "yes" | "no") =>
    startAnswer(async () => {
      const result = await answerInviteAction({ id: i.id, answer: said }).catch(() => notSaved());
      if (!result.ok) return void toast(result.message);
      setPeekOpen(false);
      const undo = () => void undoInviteAnswerAction({ id: i.id }).catch(() => notSaved()).then((r) => toast(r.ok ? "Taken back. It's waiting again" : r.message));
      toast(said === "yes" ? `Emailing ${i.name} their link` : `No thanks to ${i.name}. ${i.by.name.split(/\s+/)[0]} sees it on their home`, { about: i.email, undo, ms: 10_000 });
    });
  const rowElement = useCallback(() => (shownId ? (scroller.current?.querySelector(`[data-row-id="${CSS.escape(shownId)}"]`) ?? null) : null), [shownId]);
  const closePeek = useCallback(() => setPeekOpen(false), []);

  const [form, setForm] = useState<{ what: Form | null; open: boolean; key: number }>({ what: initialNew && live ? { which: "add" } : null, open: initialNew && live, key: 0 });
  const openForm = (what: Form) => setForm((f) => ({ what, open: true, key: f.key + 1 }));
  // Cmd K and the Source menu can ask for the form while this page is already open
  const [asked, setAsked] = useState(initialNew);
  if (asked !== initialNew) {
    setAsked(initialNew);
    if (initialNew && live) openForm({ which: "add" });
  }
  const formProps = {
    open: form.open,
    onOpenChange: (open: boolean) => {
      setForm((f) => ({ ...f, open }));
      if (!open && initialNew) router.replace(href(view, year, thisYear), { scroll: false });
    },
  };
  const onSaved = (id: string) => {
    if (view !== "all") router.push("/admin/referrals", { scroll: false });
    setFocusId(id);
    setPeekOpen(true);
  };

  const copy = (r: ReferrerRecord) =>
    void navigator.clipboard.writeText(linkUrl(r.id)).then(
      () => toast("Link copied", { about: linkText(r.id) }),
      () => toast(`Couldn't copy it. It is ${linkText(r.id)}`),
    );
  const end = async (r: ReferrerRecord, ended: boolean, undoing = false): Promise<void> => {
    const result = await endReferrerAction({ id: r.id, ended }).catch(() => notSaved());
    if (!result.ok) return toast(result.message);
    toast(ended ? "Ended. Their link stopped; the clients they sent still count" : "Their link works again", { about: r.name, undo: undoing ? undefined : () => void end(r, !ended, true) });
  };
  const untell = (auditId: number) =>
    void untellReferrerAction({ auditId })
      .catch(() => notSaved())
      .then((result) => toast(result.ok ? "Not sent" : result.message));
  const tell = async (r: ReferrerRecord) => {
    const result = await tellReferrerAction({ referrerId: r.id, owedPaise: owedTo(r) }).catch(() => notSaved("Didn't send. Try again."));
    if (!result.ok) return toast(result.message);
    toast("Emailing what they've earned", { about: r.email, undo: () => untell(result.auditId), ms: 10_000 });
  };
  const doFor = (r: ReferrerRecord): PeekDo => ({
    edit: () => openForm({ which: "edit", r }),
    tag: () => openForm({ which: "tag", r }),
    pay: (method) => openForm({ which: "pay", r, method }),
    cost: (w) => openForm({ which: "cost", r, w }),
    tell: () => void tell(r),
    end: () => void end(r, r.endedIso === null),
    copy: () => copy(r),
    close: closePeek,
  });

  const canPay = live && focused !== undefined && owedTo(focused) > 0;
  const canTag = live && focused !== undefined && focused.endedIso === null;
  const press = (fn: () => void) => (e: KeyboardEvent) => {
    // the key that opens the form must not land in it
    e.preventDefault();
    fn();
  };
  useKey("j, down", move(1), [ids, focusId]);
  useKey("k, up", move(-1), [ids, focusId]);
  const openRow = (e: KeyboardEvent) => {
    if (onInteractive()) return;
    e.preventDefault();
    if (view === "tagged") {
      if (focusId && ids.includes(focusId)) router.push(`/admin/pipeline?peek=${focusId}`);
      return;
    }
    if (focused || focusedInvite) setPeekOpen((o) => !o);
    else if (ids[0]) {
      setFocusId(ids[0]);
      setPeekOpen(true);
    }
  };
  useKey("space, enter", openRow, [ids, focusId, focused, focusedInvite, view]);
  useKey("escape", () => (peekOpen ? setPeekOpen(false) : setFocusId(null)), [peekOpen]);
  useKey("c", press(() => openForm({ which: "add" })), [], live);
  useKey("p", press(() => focused && openForm({ which: "pay", r: focused, method: usualMethod(focused) })), [focused], canPay);
  useKey("t", press(() => focused && openForm({ which: "tag", r: focused })), [focused], canTag);
  useKey("e", press(() => focused && openForm({ which: "edit", r: focused })), [focused], live && focused !== undefined);

  const name = focused?.name;
  const ended = focused?.endedIso != null;
  const mayTell = canPay && maySend && focused?.email !== "";
  const commands = useMemo(() => {
    if (!live) return null;
    const group = name ?? "Referrals";
    const page = (id: string, label: string, name: "check" | "user" | "link" | "mail" | "plus" | "close", keys?: string[]): Command => ({ id: `page-${id}`, group, label, lead: { kind: "icon", name }, keys, run: { kind: "page", id } });
    const list: Command[] = [];
    if (canPay) list.push(page("pay", "Record payout", "check", ["P"]));
    if (mayTell) list.push(page("tell", "Email what they've earned", "mail"));
    if (canTag) list.push(page("tag", "Tag a request", "plus", ["T"]), page("copy", "Copy their link", "link"));
    if (name) list.push(page("edit", "Edit referrer", "user", ["E"]), page("end", ended ? "Start again" : "End referrer", "close"));
    list.push({ ...page("add", "Add referrer", "plus", ["C"]), group: "Referrals" });
    return { group, commands: list, hides: [] };
  }, [live, name, ended, canPay, canTag, mayTell]);
  useRegisterPageCommands(commands, (id) => {
    if (id === "add") return openForm({ which: "add" });
    if (!focused) return;
    const on = doFor(focused);
    if (id === "pay") on.pay(usualMethod(focused));
    else if (id === "tell" || id === "tag" || id === "copy" || id === "edit" || id === "end") on[id]();
  });

  const add = (
    <Button tone="primary" hint="C" onClick={() => openForm({ which: "add" })} aria-keyshortcuts="C" aria-label="Add referrer" data-head-action>
      Add<span className="pf-wide"> referrer</span>
    </Button>
  );
  const sum = (of: (r: ReferrerRecord) => number) => referrers.reduce((n, r) => n + of(r), 0);
  const peek = (position: number) =>
    shownInvite ? <InvitePeek invite={shownInvite} position={position} busy={answering || !live} onAnswer={(said) => answer(shownInvite, said)} onClose={closePeek} /> : shown && <ReferrerPeek referrer={shown} year={year} todayIso={todayIso} position={position} on={doFor(shown)} />;

  return (
    <>
      <section className="pf-page pf-refs" aria-label="Referrals">
        <header className="pf-head">
          <h1>Referrals</h1>
          <LinkTabs label="Views" active={view} tabs={referralViews.map((v) => ({ id: v.id, label: v.label, href: href(v.id, year, thisYear) }))} />
          <span className="pf-grow" />
          {years.length > 1 && view !== "tagged" && (
            <Choice name="Financial year" closeOnPick value={String(year)} label={yearLabel(year)} options={years.map((y) => ({ value: String(y), label: yearLabel(y) }))} onChange={(y) => router.push(href(view, Number(y), thisYear), { scroll: false })} />
          )}
          {live && add}
        </header>

        <div className="pf-scroll" ref={scroller}>
          <Cursor at={focusId && ids.includes(focusId) ? `[data-row-id="${focusId}"]` : null} shape={`${view} ${year}`} />
          {referrers.length === 0 ? (
            <div className="pf-notice">
              <StateNotice lead={<Icon name="referral" />} title="No referrers yet" body="Someone who sends us a client gets 20% of the profit on every invoice that client pays. Add them and they get a link to share." action={live && add} />
            </div>
          ) : view === "tagged" ? (
            tagged.length === 0 ? (
              <p className="pf-empty">Nothing has come in through a referrer yet.</p>
            ) : (
              tagged.map((t) => <TaggedLine key={t.id} row={t} focused={t.id === focusId} />)
            )
          ) : (
            <>
              <dl className="pf-figs">
                <Figure label={`Earned in ${yearLabel(year)}`} paise={sum((r) => earned(r, year))} />
                <Figure label="Owed" paise={sum((r) => Math.max(0, owedTo(r)))} />
                <Figure label={`Paid out in ${yearLabel(year)}`} paise={sum((r) => paidOut(r, year))} />
              </dl>
              <div className="pf-ref-cols" aria-hidden>
                <span>Earned</span>
                <span>Owed</span>
                <span>Paid</span>
              </div>
              {view === "all" && invites.length > 0 && (
                <div role="group" aria-label="Invited, waiting for you">
                  <div className="gh" data-pf="GroupHeader">
                    <span className="ghg">
                      <StatusGlyph state="waiting" />
                    </span>
                    <span className="ghl">Invited, waiting for you</span>
                    <span className="ghc">{invites.length}</span>
                  </div>
                  {invites.map((i) => (
                    <InviteLine
                      key={i.id}
                      invite={i}
                      focused={inviteRow(i.id) === focusId}
                      onOpen={() => {
                        setFocusId(inviteRow(i.id));
                        setPeekOpen(true);
                      }}
                    />
                  ))}
                </div>
              )}
              {groups.length === 0 && invites.length === 0 && <p className="pf-empty">Nobody is owed anything.</p>}
              {groups.map((g) => (
                <div key={g.group} role="group" aria-label={groupLabel[g.group]}>
                  <div className="gh" data-pf="GroupHeader">
                    <span className="ghg">
                      <StatusGlyph state={groupGlyph[g.group]} />
                    </span>
                    <span className="ghl">{groupLabel[g.group]}</span>
                    <span className="ghc">{g.rows.length}</span>
                  </div>
                  {g.rows.map((r) => (
                    <Row
                      key={r.id}
                      referrer={r}
                      group={g.group}
                      year={year}
                      focused={r.id === focusId}
                      onOpen={() => {
                        setFocusId(r.id);
                        setPeekOpen(true);
                      }}
                    />
                  ))}
                </div>
              ))}
            </>
          )}
        </div>
      </section>

      <SidePanel open={wanted && !phone} kind="peek">
        {peek(shownId ? ids.indexOf(shownId) : 0)}
      </SidePanel>
      <MorphSheet open={phone && wanted} onClose={closePeek} origin={rowElement} label={shownInvite ? `${shownInvite.name}, peek` : shown ? `${shown.name}, peek` : "Peek"}>
        {peek(0)}
      </MorphSheet>

      {(form.what?.which === "add" || form.what?.which === "edit") && <ReferrerForm key={form.key} referrer={form.what.which === "edit" ? form.what.r : null} clients={clients} onSaved={onSaved} {...formProps} />}
      {form.what?.which === "tag" && <TagForm key={form.key} referrer={form.what.r} projects={taggable} {...formProps} />}
      {form.what?.which === "pay" && <PayoutForm key={form.key} referrer={form.what.r} method={form.what.method} todayIso={todayIso} {...formProps} />}
      {form.what?.which === "cost" && <CostForm key={form.key} working={form.what.w} referrer={form.what.r.name} {...formProps} />}
    </>
  );
}

/** An invite's row in the list, told apart from a referrer's id. */
const inviteRow = (id: number) => `invite:${id}`;

function InviteLine({ invite: i, focused, onOpen }: { invite: WaitingInvite; focused: boolean; onOpen: () => void }) {
  return (
    <button type="button" className="lr pf-ref-row" data-pf="ListRow" data-row-id={inviteRow(i.id)} data-state="rest" data-focused={focused ? "true" : "false"} onClick={onOpen}>
      <span className="lrs" />
      <span className="lrl">
        <StatusGlyph state="waiting" />
      </span>
      <Avatar initials={initialsOf(i.name)} />
      <span className="lrt">{i.name}</span>
      <span className="lrsub">
        Invited by {i.by.name}
        {i.by.clientName ? `, ${i.by.clientName}` : ""} · {shortDate(i.atIso)}
      </span>
      <span className="lrsp" />
    </button>
  );
}

function Figure({ label, paise }: { label: string; paise: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{formatRupees(paise)}</dd>
    </div>
  );
}

function Row({ referrer: r, group, year, focused, onOpen }: { referrer: ReferrerRecord; group: ReferralGroup; year: number; focused: boolean; onOpen: () => void }) {
  const owed = owedTo(r);
  const sent = clientsOf(r).join(", ") || (r.endedIso ? "Nobody came through their link" : "Nobody through their link yet");
  return (
    <button type="button" className="lr pf-ref-row" data-pf="ListRow" data-row-id={r.id} data-state="rest" data-focused={focused ? "true" : "false"} onClick={onOpen}>
      <span className="lrs" />
      <span className="lrl">
        <StatusGlyph state={groupGlyph[group]} />
      </span>
      <Avatar initials={initialsOf(r.name)} />
      <span className="lrt">{r.name}</span>
      <span className="lrsub">{r.endedIso ? `${sent} · ended` : sent}</span>
      <span className="lrsp" />
      <Cell paise={earned(r, year)} />
      <Cell paise={owed} what="owed" />
      <Cell paise={paidOut(r, year)} />
    </button>
  );
}

const Cell = ({ paise, what }: { paise: number; what?: "owed" }) => (
  <span className="cell mono" data-what={what} data-none={paise ? undefined : ""}>
    {formatRupees(paise)}
  </span>
);

function TaggedLine({ row: t, focused }: { row: TaggedRow; focused: boolean }) {
  return (
    <Link href={`/admin/pipeline?peek=${t.id}`} prefetch={false} className="lr pf-ref-row pf-ref-tagged" data-pf="ListRow" data-row-id={t.id} data-state="rest" data-focused={focused ? "true" : "false"}>
      <span className="lrs" />
      <span className="lrl">
        <StatusGlyph state={t.glyph} />
      </span>
      <span className="lrt">{t.name}</span>
      <span className="lrsub">
        {t.stepName} · {t.summary}
      </span>
      <span className="lrsp" />
      <span className="who">{t.referrerName}</span>
      <span className="when">{shortDate(t.createdIso)}</span>
    </Link>
  );
}
