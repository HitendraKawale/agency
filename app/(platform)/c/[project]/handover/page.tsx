import { notFound } from "next/navigation";
import { CopyRow } from "@/components/platform/portal/actions";
import { Opened, QuoteAnswer } from "@/components/platform/portal/handover";
import { LinkRow, SubHeader } from "@/components/platform/portal/parts";
import { Avatar } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { fileCount, hostOf } from "@/lib/handover/handover";
import { shortDate } from "@/lib/platform/format";
import { linkText, linkUrl, SHARE_PCT } from "@/lib/referrals/share";
import { openProject } from "@/lib/server/portal";
import "@/components/platform/handover/handover.css";

type Props = { params: Promise<{ project: string }> };

export const metadata = { title: "Handover" };

/** The end of their project (C12): our letter, what goes with it, the quote for them to answer, and their referral link. Not found until it is sent. */
export default async function HandoverPage({ params }: Props) {
  const { project: id } = await params;
  const { project: p, viewer } = await openProject(id, "/handover");
  const { handover: h, files } = p;
  if (!h?.sentIso) notFound();
  const { quote, link } = h;
  const asked = quote.state === "asked" || quote.state === "approved";
  return (
    <main className="pf-c-page">
      {viewer.kind === "client" && <Opened projectId={p.id} />}
      <SubHeader back={p.work?.title || p.name} href={`/c/${p.id}`} client={p.clientName} title="Handover" />
      {h.by && (
        <p className="pf-ho-by">
          <Avatar initials={h.by.initials} />
          {h.by.name}
          <span className="dim">{shortDate(h.sentIso)}</span>
        </p>
      )}
      <div className="pf-ho-words">
        {h.letter.split(/\n{2,}/).map((text, i) => (
          <p key={i}>{text}</p>
        ))}
      </div>

      {(h.docUrl || files.length > 0) && (
        <nav className="pf-c-links" aria-label="What goes with it">
          {h.docUrl && <LinkRow href={h.docUrl} external icon="file" label="Handover doc" meta={hostOf(h.docUrl)} />}
          {files.length > 0 && <LinkRow href={`/c/${p.id}/files`} icon="board" label="Files" meta={fileCount(files.length)} />}
        </nav>
      )}

      {(asked || quote.state === "declined") && (
        <section className="pf-c-section" aria-label="Your quote" id="quote">
          <h2 className="pf-c-h">{quote.state === "asked" ? "Can we quote you?" : "Your quote"}</h2>
          {quote.state === "asked" && <p className="pf-c-text">We&apos;d like to put this on our site. We use it only if you approve the words.</p>}
          {asked && (
            <div className="pf-ho-card">
              <blockquote>&quot;{quote.words}&quot;</blockquote>
              <p className="who">
                {quote.name}
                {quote.role && `, ${quote.role}`}
              </p>
              <div className="pf-ho-answer">
                <QuoteAnswer projectId={p.id} rev={h.rev} quote={quote} disabled={viewer.kind === "crew"} />
              </div>
            </div>
          )}
          {quote.state !== "asked" && quote.onIso && (
            <p className="pf-c-status">
              <StatusGlyph state={quote.state === "approved" ? "done" : "closed"} />
              {quote.state === "approved" ? `You approved it on ${shortDate(quote.onIso)}.` : `You said no on ${shortDate(quote.onIso)}. We won't use it.`}
            </p>
          )}
        </section>
      )}

      {link && (
        <section className="pf-c-section" aria-label="Your referral link">
          <h2 className="pf-c-h">Your referral link</h2>
          <p className="pf-c-text">
            If someone you send our way becomes a client, you get {SHARE_PCT}% of our profit on every invoice they pay, for as long as they work with us. {link.takes === "credit" ? "It comes as credit on your invoices. If you'd rather be paid, tell us." : "We pay it to you by UPI or bank transfer."}
          </p>
          <dl className="pf-ho-link">
            <CopyRow label="Your referral link" value={linkText(link.id)} copy={linkUrl(link.id)} />
          </dl>
        </section>
      )}

      <p className="pf-c-foot">Reply to any of our emails and it reaches the whole crew.</p>
    </main>
  );
}
