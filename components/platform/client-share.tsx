// A project's client, as the crew sees them: the contact, the "Client view" property and the one share action
// that makes sense for a row. The peek, the Client page and Cmd K all use these, so they say the same.
import { PropRow } from "@/components/platform/primitives";
import { shortDate } from "@/lib/platform/format";
import type { PipelineRow } from "@/lib/platform/pipeline";

/** Shared when, and when the client last signed in; or not shared. Nothing for fixture rows, which can't be shared. */
export function ClientViewProp({ row }: { row: PipelineRow }) {
  if (row.sharedIso === undefined) return null;
  return (
    <PropRow label="Client view">
      {row.sharedIso ? (
        <>
          Shared {shortDate(row.sharedIso)}
          <span className="dim">{row.clientSignedInIso ? `signed in ${shortDate(row.clientSignedInIso)}` : "not signed in yet"}</span>
        </>
      ) : (
        <span className="dim">{row.contact.email ? "Not shared" : "Not shared, no email"}</span>
      )}
    </PropRow>
  );
}

export const shareLabel = { share: "Share with client", unshare: "Stop sharing with client" } as const;

/** Share or stop sharing, whichever applies; null on the fixtures, or when the client has no email to sign in with. */
export function shareAction(row: PipelineRow): { kind: keyof typeof shareLabel; label: string } | null {
  if (row.sharedIso === undefined) return null;
  if (row.sharedIso) return { kind: "unshare", label: shareLabel.unshare };
  return row.contact.email ? { kind: "share", label: shareLabel.share } : null;
}

/** The Contact property: who they are, and with `onEdit` a button that opens the contact form. */
export function ContactValue({ row, onEdit }: { row: PipelineRow; onEdit?: () => void }) {
  const who = (
    <>
      {row.contact.name}
      {row.contact.role && <span className="dim">{row.contact.role}</span>}
    </>
  );
  if (!onEdit) return who;
  return (
    <button type="button" className="pf-prop-edit" aria-label={`Contact: ${row.contact.name}. Edit`} onClick={onEdit}>
      {who}
    </button>
  );
}
