"use client";

import type { ReactNode } from "react";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink } from "@/components/platform/button";
import { PropRow } from "@/components/platform/primitives";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import { toast } from "@/components/platform/toast";
import { fileCount, hostOf, quoteLine, type HandoverPress, type QuoteState } from "@/lib/handover/handover";
import { shortDate } from "@/lib/platform/format";
import { linkText, linkUrl } from "@/lib/referrals/share";
import type { ProjectHandover } from "@/lib/server/handover";
import "./handover.css";

const quoteGlyph: Record<QuoteState, GlyphState> = { none: "draft", draft: "draft", asked: "waiting", approved: "done", declined: "closed" };

/** The end of a project on its Client page (A3 Handover): the letter, the doc, the files, their referral link and the quote, each with what can be done about it. */
export function HandoverSection({ projectId, data, them, open, theirPage, onPress, onDoc, onFile, busy }: { projectId: string; data: ProjectHandover; them: string; /** false on a paused or closed project, which can't be handed over */ open: boolean; /** whether their page can be shown to whoever looks */ theirPage: boolean; onPress: (press: HandoverPress) => void; onDoc: () => void; onFile: () => void; busy: boolean }) {
  const may = useMay("clients");
  const { ready, handover: h, files, link } = data;
  if (!ready && !h) return null;
  const sent = Boolean(h?.sentIso);
  const quote = h?.quote;
  const words = quote?.words;
  const copy = () => link && void navigator.clipboard.writeText(linkUrl(link)).then(() => toast("Link copied", { about: linkText(link) }), () => toast("Couldn't copy it"));
  const mailed = h?.mailed === "failed";
  return (
    <section className="pf-client-section" aria-label="Handover" id="handover">
      <div className="pf-ho-head">
        <h3 className="pf-h">
          Handover {h?.sentIso && <span>{`Sent ${shortDate(h.sentIso)}`}</span>}
        </h3>
        {may && open && !sent && (
          <Button tone={h ? "primary" : "quiet"} onClick={() => onPress("write")} aria-keyshortcuts="H">
            {h ? "Open the draft" : "Write the letter"}
          </Button>
        )}
      </div>
      <ul className="pf-ho-list">
        <Row
          glyph={mailed ? "failed" : sent ? "done" : "draft"}
          title="Letter"
          fact={mailed ? `${them} hasn't been told. The email didn't send` : h?.openedIso ? `${them} opened it ${shortDate(h.openedIso)}` : sent ? "Not opened yet" : h ? "Draft" : "Not written"}
        >
          {may && mailed && (
            <Button disabled={busy} onClick={() => onPress("resend")}>
              Try again
            </Button>
          )}
          {sent && theirPage && <ButtonLink href={`/c/${projectId}/handover`} tone="ghost">Read it</ButtonLink>}
        </Row>
        <Row glyph={h?.docUrl ? "done" : "draft"} title="Handover doc" fact={h?.docUrl ? hostOf(h.docUrl) : "No link yet"}>
          {may && sent && <Button tone="ghost" onClick={onDoc}>{h?.docUrl ? "Change" : "Add the link"}</Button>}
          {h?.docUrl && (
            <ButtonLink href={h.docUrl} tone="ghost" target="_blank" rel="noreferrer">
              Open
            </ButtonLink>
          )}
        </Row>
        <Row glyph={files.length ? "done" : "draft"} title="Files" fact={files.length ? fileCount(files.length) : "None yet"}>
          {may && <Button tone="ghost" onClick={onFile}>Add file</Button>}
          {files.length > 0 && (
            <ButtonLink href={`/admin/clients/${projectId}?tab=work#files`} tone="ghost">
              Open
            </ButtonLink>
          )}
        </Row>
        <Row glyph={sent && link ? "done" : "draft"} title="Referral link" fact={link ? linkText(link) : sent ? "They have none" : "Made when you send it"}>
          {link && <Button tone="ghost" onClick={copy}>Copy link</Button>}
        </Row>
        <Row glyph={quote?.mailed === "failed" && quote.state === "asked" ? "failed" : quoteGlyph[quote?.state ?? "none"]} title="Quote for our site" fact={quoteLine(quote ?? NO_QUOTE, them, sent)}>
          {may && sent && quote && (
            <>
              {quote.state === "asked" && !quote.today && (
                <Button disabled={busy} onClick={() => onPress("remind")}>
                  {quote.mailed === "failed" ? "Try again" : `Remind ${them}`}
                </Button>
              )}
              <Button tone="ghost" onClick={() => onPress("quote")}>
                {words ? "Change" : "Write one"}
              </Button>
            </>
          )}
        </Row>
      </ul>
      {quote && words && (
        <figure className="pf-ho-quote">
          <blockquote>&quot;{words}&quot;</blockquote>
          <figcaption>
            <PropRow label="Name">{quote.name}</PropRow>
            {quote.role && <PropRow label="Role">{quote.role}</PropRow>}
          </figcaption>
        </figure>
      )}
    </section>
  );
}

const NO_QUOTE = { words: "", name: "", role: "", state: "none", onIso: null, mailed: null, today: false } as const;

function Row({ glyph, title, fact, children }: { glyph: GlyphState; title: string; fact: string; children?: ReactNode }) {
  return (
    <li>
      <StatusGlyph state={glyph} />
      <p>
        <span>{title}</span> {fact}
      </p>
      <span className="pf-ho-do">{children}</span>
    </li>
  );
}
