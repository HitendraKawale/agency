"use client";

import { Menu } from "@base-ui/react/menu";
import { useRef } from "react";
import { useSwap } from "@/components/platform/cursor";
import { pfPortal } from "@/components/platform/fonts";
import { Button, ButtonLink, IconButton } from "@/components/platform/button";
import { ClientViewProp, ContactValue, shareAction } from "@/components/platform/client-share";
import { ActivityItem, Avatar, Kbd, PropRow } from "@/components/platform/primitives";
import { QuietProp } from "@/components/platform/quiet/quiet-prop";
import { clockAction } from "@/components/platform/quiet/use-quiet";
import { SourceValue } from "@/components/platform/referrals/source-prop";
import { MorphGlyph } from "@/components/platform/status-glyph";
import { agoLabel, daysBetween, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { activityKey, rowGlyph, stepWord, type Crew, type PipelineRow } from "@/lib/platform/pipeline";
import { gstWord } from "@/lib/platform/tax";
import { stepActions, type ProjectChange } from "@/lib/projects/change";

type Props = {
  row: PipelineRow;
  /** the signed-in crew member's id, for Take it */
  me: string;
  /** on Postgres: the owner, whose move, pause, close, reopen and sharing with the client can be changed here */
  editable: boolean;
  /** may open it to its client, or close it again */
  sharable: boolean;
  /** may see what it is worth */
  priced: boolean;
  onEdit: (change: ProjectChange) => void;
  /** begin the work on a signed project; undefined when it can't be */
  onStart?: () => void;
  /** email the client what is waiting on them; undefined when they have nothing to answer, or had one today */
  onNudge?: () => void;
  /** open Set owner beside `anchor` (the Owner row) */
  onSetOwner: (anchor: Element) => void;
  onEditContact: () => void;
  owner: Crew | undefined;
  todayIso: string;
  /** its place in the list, so the next project arrives from below and the one before from above */
  position: number;
  favorite: boolean;
  /** replays the key hint's flash; bump it when the F key is pressed */
  favoriteFlash: number;
  onToggleFavorite: () => void;
  onClose: () => void;
};

/**
 * The peek (Space): one project's properties, activity and its one primary action, beside the list. It
 * follows the keyboard cursor while it is open, so J and K read down the pipeline without leaving it.
 */
export function Peek({ row, me, editable, sharable, priced, onEdit, onStart, onNudge, onSetOwner, onEditContact, owner, todayIso, position, favorite, favoriteFlash, onToggleFavorite, onClose }: Props) {
  const validUntil = row.proposal?.validUntilIso;
  const untilDays = validUntil ? daysBetween(todayIso, validUntil) : null;
  const share = shareAction(row);
  const body = useRef<HTMLDivElement>(null);
  useSwap(body, row.id, position);
  return (
    <aside className="pf-peek-col" aria-label={`${row.name}, peek`}>
      <div className="pf-peek-top" data-sheet-grab>
        <MorphGlyph state={rowGlyph(row)} />
        <span>{row.health ? (row.health === "late" ? "Late" : "At risk") : stepWord(row)}</span>
        <span className="pf-grow" />
        <Menu.Root>
          <Menu.Trigger render={<IconButton icon="more" label="More" />} />
          <Menu.Portal>
            <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
              <Menu.Popup className="pf-pop pop pop-menu">
                {onStart && (
                  <Menu.Item className="menu-item" onClick={onStart}>
                    <span className="grow">Start the work</span>
                  </Menu.Item>
                )}
                {onNudge && (
                  <Menu.Item className="menu-item" onClick={onNudge}>
                    <span className="grow">Nudge {firstName(row.contact.name)}</span>
                  </Menu.Item>
                )}
                {editable && (
                  <>
                    {row.ownerId !== me && (
                      <Menu.Item className="menu-item" onClick={() => onEdit({ kind: "owner", ownerId: me })}>
                        <span className="grow">Take it</span>
                        <Kbd k="I" />
                      </Menu.Item>
                    )}
                    <Menu.Item className="menu-item" onClick={() => onEdit({ kind: "ball", ball: row.ball === "us" ? "client" : "us" })}>
                      <span className="grow">{row.ball === "us" ? "Mark as waiting on client" : "Mark as needing us"}</span>
                      <Kbd k="B" />
                    </Menu.Item>
                    {stepActions(row.step).map((a) => (
                      <Menu.Item key={a} className="menu-item" onClick={() => onEdit({ kind: a })}>
                        <span className="grow">{a === "pause" ? "Pause" : a === "close" ? "Close" : "Reopen"}</span>
                      </Menu.Item>
                    ))}
                    {row.step !== "closed" && (
                      <Menu.Item className="menu-item" onClick={() => onEdit({ kind: clockAction(row).kind })}>
                        <span className="grow">{clockAction(row).label}</span>
                      </Menu.Item>
                    )}
                  </>
                )}
                {sharable && share && (
                  <Menu.Item className="menu-item" onClick={() => onEdit({ kind: share.kind })}>
                    <span className="grow">{share.label}</span>
                  </Menu.Item>
                )}
                {row.rev !== undefined && (priced || !row.proposal) && (
                  <>
                    <Menu.LinkItem className="menu-item" href={`/c/${row.id}`}>
                      <span className="grow">View as client</span>
                    </Menu.LinkItem>
                    <Menu.Separator className="pf-menu-gap" />
                  </>
                )}
                <Menu.Item className="menu-item" onClick={onToggleFavorite}>
                  <span className="grow">{favorite ? "Remove from favorites" : "Add to favorites"}</span>
                  <Kbd k="F" />
                </Menu.Item>
                <Menu.LinkItem className="menu-item" href={`/admin/clients/${row.id}`}>
                  <span className="grow">Open</span>
                  <Kbd k="↵" />
                </Menu.LinkItem>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <IconButton icon="close" label="Close" keys={["Esc"]} onClick={onClose} />
      </div>

      <div className="pf-peek-body" ref={body}>
      <div className="pf-peek-title">
        <h2>{row.name}</h2>
        <p>{row.description ?? row.summary}</p>
      </div>

      <div className="pf-peek-props">
        {row.phase && <PropRow label="Work">{row.phase}</PropRow>}
        {row.handedIso && <PropRow label="Handover">Sent {shortDate(row.handedIso)}</PropRow>}
        {row.proposal && <PropRow label="Proposal">{row.proposal.label}</PropRow>}
        {priced && <PropRow label="Value">
          {row.valuePaise === null ? (
            <span className="dim">None yet</span>
          ) : (
            <>
              <span className="mono">{formatRupees(row.valuePaise)}</span>
              <span className="dim">{row.rev !== undefined ? gstWord : "+ GST"}</span>
            </>
          )}
        </PropRow>}
        {validUntil && untilDays !== null && (
          <PropRow label="Valid until">
            {shortDate(validUntil)}
            <span className="dim">{untilDays < 0 ? `${-untilDays} days ago` : untilDays === 0 ? "today" : `in ${untilDays} days`}</span>
          </PropRow>
        )}
        <PropRow label="Source">
          <SourceValue row={row} />
        </PropRow>
        <PropRow label="Owner">
          {editable ? (
            <button type="button" className="pf-prop-edit" aria-label={`Owner: ${owner?.name ?? "nobody"}. Change`} onClick={(e) => onSetOwner(e.currentTarget)}>
              {owner ? (
                <>
                  <Avatar initials={owner.initials} />
                  {owner.name}
                </>
              ) : (
                <span className="dim">Nobody has it</span>
              )}
            </button>
          ) : owner ? (
            <>
              <Avatar initials={owner.initials} />
              {owner.name}
            </>
          ) : (
            <span className="dim">Nobody has it</span>
          )}
        </PropRow>
        <PropRow label="Contact">
          <ContactValue row={row} onEdit={editable ? onEditContact : undefined} />
        </PropRow>
        <ClientViewProp row={row} />
        <QuietProp row={row} />
      </div>

      <div className="pf-peek-activity">
        <p>Activity</p>
        <ol>
          {[...row.activity]
            .sort((a, b) => b.whenIso.localeCompare(a.whenIso))
            .map((a, i) => (
              <ActivityItem key={activityKey(a, i)} initials={a.initials} action={a.text} when={agoLabel(a.whenIso, todayIso)} quote={a.quote} />
            ))}
        </ol>
      </div>

      </div>

      <div className="pf-peek-foot">
        <Button onClick={onToggleFavorite} hint="F" flash={favoriteFlash}>
          {favorite ? "Unfavorite" : "Favorite"}
        </Button>
        <ButtonLink tone="primary" href={`/admin/clients/${row.id}`} hint="↵">
          Open
        </ButtonLink>
      </div>
    </aside>
  );
}

