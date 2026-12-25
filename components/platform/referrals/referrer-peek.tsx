"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useRef, useTransition } from "react";
import { removePayoutAction, resendReferralAction } from "@/app/(platform)/admin/referrals/actions";
import { useMay } from "@/components/platform/access";
import { Button, IconButton } from "@/components/platform/button";
import { useSwap } from "@/components/platform/cursor";
import { pfPortal } from "@/components/platform/fonts";
import { ActivityItem, Kbd, PropRow } from "@/components/platform/primitives";
import { MorphGlyph, StatusGlyph } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { daysLate, stateGlyph } from "@/lib/invoices/list";
import { yearLabel } from "@/lib/invoices/number";
import { agoLabel, formatRupees, shortDate } from "@/lib/platform/format";
import { activityKey } from "@/lib/platform/pipeline";
import { earned, groupGlyph, groupLabel, groupOf, linkText, methodLabel, owedTo, SHARE_PCT, takesLabel, type PayoutMethod, type PayoutRecord, type ReferrerRecord, type Working } from "@/lib/referrals/share";
import { notSaved } from "@/lib/server/saved";

export type PeekDo = { edit: () => void; tag: () => void; pay: (method: PayoutMethod) => void; cost: (w: Working) => void; tell: () => void; end: () => void; copy: () => void; close: () => void };

/** Who gets it: what they take it as, unless that is credit and they have no invoices for it to go on. */
export const usualMethod = (r: ReferrerRecord): PayoutMethod => (r.takes === "credit" && r.clientId ? "credit" : "upi");

/** One referrer beside the list: their link, the sum behind every rupee, what they've had, and what happened. */
export function ReferrerPeek({ referrer: r, year, todayIso, position, on }: { referrer: ReferrerRecord; year: number; todayIso: string; position: number; on: PeekDo }) {
  const body = useRef<HTMLDivElement>(null);
  useSwap(body, r.id, position);
  const maySend = useMay("clients");
  const owed = owedTo(r);
  const group = groupOf(r);
  const usual = usualMethod(r);
  const quiet = r.projects.filter((p) => !r.workings.some((w) => w.projectId === p.id));
  const { resend, resending } = useResend();
  return (
    <aside className="pf-peek-col" aria-label={`${r.name}, peek`}>
      <div className="pf-peek-top" data-sheet-grab>
        <MorphGlyph state={groupGlyph[group]} />
        <span>{owed > 0 ? `${formatRupees(owed)} owed` : groupLabel[group]}</span>
        <span className="pf-grow" />
        <Menu.Root>
          <Menu.Trigger render={<IconButton icon="more" label="More" />} />
          <Menu.Portal>
            <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
              <Menu.Popup className="pf-pop pop pop-menu">
                <Item onClick={on.edit} k="E">
                  Edit
                </Item>
                {!r.endedIso && (
                  <>
                    <Item onClick={on.tag} k="T">
                      Tag a request
                    </Item>
                    <Item onClick={on.copy}>Copy their link</Item>
                  </>
                )}
                {owed > 0 && maySend && r.email && <Item onClick={on.tell}>Email what they&apos;ve earned</Item>}
                <Item onClick={on.end}>{r.endedIso ? "Start again" : "End"}</Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <IconButton icon="close" label="Close" keys={["Esc"]} onClick={on.close} />
      </div>

      <div className="pf-peek-body pf-ref-body" ref={body}>
        <div className="pf-peek-title">
          <h2>{r.name}</h2>
          {r.note && <p>{r.note}</p>}
        </div>

        <div className="pf-peek-props">
          <PropRow label="Link">
            {r.endedIso ? (
              <span className="dim">Ended {shortDate(r.endedIso)}</span>
            ) : (
              <button type="button" className="pf-prop-edit mono" aria-label={`Copy ${linkText(r.id)}`} onClick={on.copy}>
                {linkText(r.id)}
              </button>
            )}
          </PropRow>
          <PropRow label="Takes it as">
            {takesLabel[r.takes]}
            {r.takes === "credit" && r.clientName && <span className="dim">on {r.clientName}&apos;s invoices</span>}
          </PropRow>
          <PropRow label="Email">{r.email || <span className="dim">None yet</span>}</PropRow>
          {r.takes !== "credit" && r.clientName && <PropRow label="Client">{r.clientName}</PropRow>}
          <PropRow label="Earned">
            <span className="mono">{formatRupees(earned(r, year))}</span>
            <span className="dim">in {yearLabel(year)}</span>
          </PropRow>
          {owed < 0 && (
            <PropRow label="Ahead">
              <span className="mono">{formatRupees(-owed)}</span>
              <span className="dim">paid, not earned yet</span>
            </PropRow>
          )}
          {r.told && (
            <PropRow label="Told them">
              {shortDate(r.told.onIso)}
              {r.told.email === "sending" && <span className="dim">Sending</span>}
              {r.told.email === "failed" && (
                <>
                  <span className="dim">Not sent</span>
                  {maySend && (
                    <button type="button" className="pf-prop-edit" disabled={resending} onClick={() => r.told && resend({ auditId: r.told.id })}>
                      Try again
                    </button>
                  )}
                </>
              )}
            </PropRow>
          )}
          <PropRow label="Since">{shortDate(r.createdIso)}</PropRow>
        </div>

        <section className="pf-ref-section">
          <h3>Per paid invoice</h3>
          {r.projects.length === 0 && <p className="pf-ref-none">Nobody through their link yet</p>}
          {r.workings.map((w) => (
            <WorkingRow key={w.invoiceId} working={w} todayIso={todayIso} onCost={() => on.cost(w)} />
          ))}
          {quiet.map((p) => (
            <div key={p.id} className="pf-ref-work">
              <StatusGlyph state="draft" />
              <p>
                <Link href={`/admin/pipeline?peek=${p.id}`} className="pf-quiet-link">
                  {p.name}
                </Link>
              </p>
              <span className="mono" data-none="">
                {formatRupees(0)}
              </span>
              <p className="why">Came in {shortDate(p.createdIso)}. Nothing invoiced yet.</p>
            </div>
          ))}
        </section>

        {r.payouts.length > 0 && (
          <section className="pf-ref-section">
            <h3>Paid out</h3>
            {r.payouts.map((p) => (
              <PayoutRow key={p.id} payout={p} maySend={maySend} />
            ))}
          </section>
        )}

        <div className="pf-peek-activity">
          <p>Activity</p>
          <ol>
            {r.activity.map((a, n) => (
              <ActivityItem key={activityKey(a, n)} initials={a.initials} action={a.text} when={agoLabel(a.whenIso, todayIso)} />
            ))}
          </ol>
        </div>
      </div>

      <div className="pf-peek-foot">
        {owed > 0 ? (
          <>
            {usual === "credit" && <Button onClick={() => on.pay("upi")}>Paid by UPI instead</Button>}
            <Button tone="primary" hint="P" onClick={() => on.pay(usual)} aria-keyshortcuts="P">
              Record {formatRupees(owed)} {usual === "credit" ? "credit" : "payout"}
            </Button>
          </>
        ) : (
          !r.endedIso && (
            <Button hint="T" onClick={on.tag} aria-keyshortcuts="T">
              Tag a request
            </Button>
          )
        )}
      </div>
    </aside>
  );
}

function Item({ onClick, k, children }: { onClick: () => void; k?: string; children: React.ReactNode }) {
  return (
    <Menu.Item className="menu-item" onClick={onClick}>
      <span className="grow">{children}</span>
      {k && <Kbd k={k} />}
    </Menu.Item>
  );
}

/** The sum in words: what came in, what came off, what is left. */
function why(w: Working, todayIso: string): string {
  if (w.paidIso) {
    const left = Math.max(0, w.cameInPaise - w.costsPaise);
    const paid = `Paid ${shortDate(w.paidIso)}. `;
    return w.costsPaise ? `${paid}${formatRupees(w.cameInPaise)} less ${formatRupees(w.costsPaise)} outside costs leaves ${formatRupees(left)}. ${SHARE_PCT}% of that.` : `${paid}${SHARE_PCT}% of ${formatRupees(w.cameInPaise)}.`;
  }
  const when = w.state === "overdue" ? daysLate(w, todayIso) : w.dueIso ? `Due ${shortDate(w.dueIso)}` : "Not paid";
  return `${when.charAt(0).toUpperCase()}${when.slice(1)}${w.cameInPaise ? `, ${formatRupees(w.cameInPaise)} of it in` : ""}. Counts once ${w.clientName} pays ${w.cameInPaise ? "the rest" : "it"}.`;
}

function WorkingRow({ working: w, todayIso, onCost }: { working: Working; todayIso: string; onCost: () => void }) {
  return (
    <div className="pf-ref-work">
      <StatusGlyph state={stateGlyph[w.state]} />
      <p>
        <Link href={`/admin/invoices/${w.invoiceId}`} className="pf-quiet-link">
          {w.clientName}, {w.number}
        </Link>
      </p>
      <span className="mono" data-none={w.sharePaise ? undefined : ""}>
        {formatRupees(w.sharePaise)}
      </span>
      <p className="why">
        {why(w, todayIso)}{" "}
        <button type="button" className="pf-prop-edit" onClick={onCost} aria-label={`Add an outside cost to ${w.number}`}>
          Add cost
        </button>
      </p>
    </div>
  );
}

function useResend() {
  const [resending, start] = useTransition();
  const resend = (what: { payoutId: number } | { auditId: number }) =>
    start(async () => {
      const result = await resendReferralAction({ what }).catch(() => notSaved("Didn't send. Try again."));
      if (!result.ok) toast(result.message);
    });
  return { resend, resending };
}

function PayoutRow({ payout: p, maySend }: { payout: PayoutRecord; maySend: boolean }) {
  const { resend, resending } = useResend();
  const [removing, start] = useTransition();
  const remove = () =>
    start(async () => {
      const result = await removePayoutAction({ payoutId: p.id, undo: false }).catch(() => notSaved("Didn't remove it. Try again."));
      if (!result.ok) toast(result.message);
    });
  const mail = p.email === "sent" ? "Emailed them." : p.email === "sending" ? "Sending the email." : p.email === "failed" ? "The email didn't send." : "";
  return (
    <div className="pf-ref-work">
      <StatusGlyph state="paid" />
      <p>
        {methodLabel[p.method]} on {shortDate(p.onIso)}
      </p>
      <span className="mono">{formatRupees(p.paise)}</span>
      <p className="why">
        {[p.reference && `${p.reference}.`, mail].filter(Boolean).join(" ")}{" "}
        {p.email === "failed" && maySend && (
          <button type="button" className="pf-prop-edit" onClick={() => resend({ payoutId: p.id })} disabled={resending}>
            Try again
          </button>
        )}{" "}
        <button type="button" className="pf-prop-edit" onClick={remove} disabled={removing} aria-label={`Remove the payout of ${formatRupees(p.paise)}`}>
          Remove
        </button>
      </p>
    </div>
  );
}
