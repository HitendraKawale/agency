import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/platform/button";
import { Icon, type IconName } from "@/components/platform/icon";
import { Avatar } from "@/components/platform/primitives";
import { proposalPdfHref } from "@/lib/proposals/content";

// The client's pages (/c), drawn on the Doop "Client (/c)" page: C2 Project and its sub-pages. Phone first; on a
// wider screen the same column sits in the middle.

/**
 * C2's header: the wordmark and the signed-in client's profile picture, or their initials without one. On a page inside the
 * project the wordmark goes to it (`href`).
 */
export function PortalHeader({ initials, name, href, photo = null }: { initials: string; name: string; href?: string; photo?: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  const wordmark = <img src="/platform/wordmark.svg" alt={href === "/c" ? "Blank, your home" : href ? "Blank, your project" : "Blank"} />;
  return (
    <header className="pf-c-top">
      {href ? (
        <Link href={href} className="pf-c-home">
          {wordmark}
        </Link>
      ) : (
        wordmark
      )}
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt={name} className="pf-c-me-photo" />
      ) : (
        <Avatar initials={initials} size="lg" title={name} />
      )}
    </header>
  );
}

/** A sub-page's header (C3 to C7): back to the project, then the client's name and the page's title. */
export function SubHeader({ back, href, client, title, children }: { back: string; href: string; client: string; title: string; children?: ReactNode }) {
  return (
    <>
      <header className="pf-c-back">
        <Link href={href}>
          <span className="pf-c-chev">
            <Icon name="chevron" />
          </span>
          {back}
        </Link>
      </header>
      {/* a project without a name of its own has its client's */}
      {client !== back && <p className="pf-c-client">{client}</p>}
      <h1 className="pf-c-title">{title}</h1>
      {children}
    </>
  );
}

/** Opens version `version` of a project's proposal as a PDF, in a tab of its own. Never prefetched: that would draw it. */
export function ProposalPdfLink({ projectId, version, size }: { projectId: string; version: number; size?: "sm" | "md" }) {
  return (
    <ButtonLink href={proposalPdfHref(projectId, version)} size={size} target="_blank" prefetch={false} aria-label="Download PDF">
      {/* the crew's header drops the first word when it is narrow (shell.css) */}
      <span className="pf-wide">Download </span>PDF
    </ButtonLink>
  );
}

/** A row that opens a sub-page, with one fact on the right (the Doop LinkRow). */
export function LinkRow({ href, label, meta, icon, lead, external }: { href: string; label: string; meta?: string; icon?: IconName; lead?: ReactNode; external?: boolean }) {
  return (
    <Link className="lk" data-pf="LinkRow" href={href} target={external ? "_blank" : undefined}>
      <span className="lki">{lead ?? (icon && <Icon name={icon} />)}</span>
      <span className="lkl">{label}</span>
      {meta && <span className="lkm">{meta}</span>}
      <svg className="lkc" viewBox="0 0 24 24" aria-hidden>
        <path d="m9 6 6 6-6 6" />
      </svg>
    </Link>
  );
}

/** A project update as the client reads it: who and when, the title, two lines of what changed. */
export function UpdateCard({ initials, author, date, title, body }: { initials: string; author: string; date: string; title?: string; body: string }) {
  return (
    <article className="uc" data-pf="UpdateCard">
      <div className="ucm">
        <span className="ucav">{initials}</span>
        <span>{author}</span>
        <span className="ucd">{date}</span>
      </div>
      {title && <h4>{title}</h4>}
      <p>{body}</p>
    </article>
  );
}

/** One computed change: what, before (struck), after, and the difference in words. */
export function ChangeLine({ label, before, after, delta, tone = "none" }: { label: string; before: string; after: string; delta: string; tone?: "none" | "good" | "attention" | "bad" }) {
  return (
    <div className="cl" data-pf="ChangeLine" data-tone={tone}>
      <span className="cll">{label}</span>
      <div className="clv">
        <span className="clb">
          <span className="sr-only">was </span>
          {before}
        </span>
        <span className="cla">
          <span className="sr-only">now </span>
          {after}
        </span>
      </div>
      <span className="cld">{delta}</span>
    </div>
  );
}
