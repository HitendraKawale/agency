import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/platform/icon";
import { Avatar } from "@/components/platform/primitives";

// The client's pages (/c), drawn on the Doop "Client (/c)" page: C2 Project and its sub-pages. Phone first; on a
// wider screen the same column sits in the middle.

/** C2's header: the wordmark and the signed-in client's initials. */
export function PortalHeader({ initials, name }: { initials: string; name: string }) {
  return (
    <header className="pf-c-top">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/platform/wordmark.svg" alt="Blank" />
      <Avatar initials={initials} size="lg" title={name} />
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
      <p className="pf-c-client">{client}</p>
      <h1 className="pf-c-title">{title}</h1>
      {children}
    </>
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
