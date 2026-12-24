// What a sent version's PDF says (lib/platform/pdf/proposal-document.tsx draws it), gathered from the project as
// whoever is asking may see it. Pure, so a version they can't open is simply not in `project`.
import { projectBySlug } from "@/content/showcase";
import type { PortalProject } from "@/lib/db/portal";
import { istDate } from "@/lib/platform/format";
import type { Content } from "./content";
import type { Signed } from "./load";

export type ProposalPdf = {
  number: string;
  version: number;
  sentIso: string;
  /** the day it can be accepted until */
  untilIso: string;
  content: Content;
  clientName: string;
  contactName: string;
  /** the crew member who sent it */
  from: string;
  /** where they read and sign it */
  url: string;
  /** our projects it points to, by their page on the site */
  projects: { name: string; url: string }[];
  /** why this version can't be signed any more, as a headline of one or two lines; null while it can */
  closed: string | null;
  signed: Signed | null;
};

const longDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

/**
 * Version `version` of the project's proposal, or without one the version they signed, or else the newest. Null when
 * there is no such version. `origin` is this site's, for the links.
 */
export function proposalPdf(project: PortalProject, version: string | null, origin: string): ProposalPdf | null {
  const { proposal } = project;
  if (!proposal) return null;
  const { versions, latest, signed, canAccept, moment } = proposal;
  const wanted = version ?? String(signed?.version ?? latest.version);
  const shown = versions.find((v) => String(v.version) === wanted);
  if (!shown) return null;

  const closed = (): string | null => {
    if (signed) return signed.version === shown.version ? null : `Version ${signed.version}\nwas signed.`;
    if (shown.version !== latest.version) return `Version ${latest.version}\nreplaces this one.`;
    if (canAccept) return null;
    return moment === "stopped" ? `This project\nis ${project.step}.` : `This ended on\n${longDay(proposal.untilIso)}.`;
  };
  return {
    number: proposal.number,
    version: shown.version,
    sentIso: istDate(new Date(shown.sentAtIso)),
    untilIso: shown.version === latest.version ? proposal.untilIso : shown.validUntilIso,
    content: shown.content,
    clientName: project.clientName,
    contactName: project.contactName,
    from: shown.by.name,
    url: `${origin}/c/${project.id}`,
    projects: shown.content.projects.flatMap((slug) => {
      const found = projectBySlug(slug);
      return found ? [{ name: found.name, url: `${origin}/showcase/${slug}` }] : [];
    }),
    closed: closed(),
    signed: signed?.version === shown.version ? signed : null,
  };
}
