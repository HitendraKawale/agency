// What a project gets (Notion: Services and Backend Needs). Services are picked per project; the
// non-negotiables come with every backend we build. A proposal copies the points it promises into the project,
// so a project can name its own specifics ("Razorpay webhooks" rather than "webhooks"), and each point is then
// ticked off as the work lands.
import type { GlyphState } from "@/components/platform/status-glyph";

export type ScopeItem = {
  id: string;
  name: string;
  /** the promise in one line, shown beside the name */
  note: string;
  points: string[];
};

export const services: readonly ScopeItem[] = [
  {
    id: "website",
    name: "Website, with design",
    note: "Next.js on Vercel, WCAG 2.2 AA, no sideways scroll at 360px",
    points: [
      "A grid per page: the page padding for content, column 2 for section titles",
      "GSAP, Motion and Lenis, each effect with a still fallback for reduced motion",
      "The client's brand rules as Tailwind tokens",
      "Checked at phone, tablet and desktop widths, no sideways scroll at 360px",
      "Next.js on Vercel, one typed content source, a .md per route and llms.txt",
      "CSP and HSTS headers, rate limits and bot checks on forms",
      "WCAG 2.2 AA, checked with a keyboard and a screen reader. A route per language",
    ],
  },
  {
    id: "backend",
    name: "Backend services",
    note: "Effect on Workers, Postgres in Mumbai, Razorpay, Sentry to Linear",
    points: [
      "Business logic in Effect with typed errors, on Workers and Durable Objects, deployed with Alchemy",
      "Postgres or MySQL on PlanetScale, files on R2, the Mumbai region when data stays in India",
      "Login, roles and permissions, admin panels, APIs documented with OpenAPI",
      "Transactional email through Resend, broadcasts with unsubscribes and bounces",
      "Razorpay for India, Stripe for international, webhooks tested",
      "Errors to Sentry, and in-app problem reports that land in Linear",
    ],
  },
  {
    id: "analytics",
    name: "Analytics",
    note: "SEO and AEO, UTM to the form, Web Analytics and Speed Insights",
    points: [
      "Metadata, sitemap, JSON-LD, llms.txt and a .md per page",
      "UTM sources and referrals tracked through to the form submission",
      "Sentiment read from chat transcripts, feedback and reviews",
      "Vercel Web Analytics, and Speed Insights from real visitors",
    ],
  },
  {
    id: "ai",
    name: "AI",
    note: "A chatbot on their own content, semantic search, recommendations",
    points: [
      "A chatbot that answers only from their content, links its source and hands over to a person",
      "Semantic search over the site and documents, combined with keyword search",
      "Products or articles recommended from what the visitor has viewed",
    ],
  },
  {
    id: "addons",
    name: "Add-ons",
    note: "Sold and shipped one at a time",
    points: [],
  },
];

export const nonNegotiables: readonly ScopeItem[] = [
  {
    id: "wsla",
    name: "Software quality (WSLA)",
    note: "SLOs, error budgets, RTO and RPO, load tests, tracing",
    points: [
      "SLOs per service for availability, p95/p99 latency and error rate",
      "Error budgets, with burn-rate alerts",
      "RTO and RPO agreed, and a recovery drill before launch",
      "A status page with uptime history",
      "Load tests before launch: steady, spike, soak and breakpoint (k6)",
      "Per-tenant rate limits, load shedding, timeouts, retries with capped backoff and jitter",
      "Tracing across services, with logs tied to traces",
    ],
  },
  {
    id: "soc2",
    name: "Security on par with SOC 2",
    note: "MFA, audit logs, encryption, ASVS checks, tested restores",
    points: [
      "Unique accounts, MFA everywhere, least-privilege keys",
      "Monitoring, an incident response plan, blameless postmortems",
      "Branch protection, required checks, reviewed PRs, audit logs",
      "Encryption in transit and at rest, secrets kept out of the repo",
      "OWASP ASVS checks, and authorization tests for IDOR and privilege escalation",
      "Dependency scanning, an SBOM per delivery, a yearly third-party pentest",
      "Backups with point-in-time recovery, restores tested on a schedule",
      "A subprocessor list, a DPA and a data retention policy",
    ],
  },
  {
    id: "testing",
    name: "Testing",
    note: "Strict TypeScript, real-runtime tests, contracts and webhooks",
    points: [
      "Strict TypeScript (noUncheckedIndexedAccess), input validated at every API boundary",
      "Unit, integration and end-to-end tests on the critical paths, a preview deploy per PR",
      "Tests on the real runtime, with a throwaway database per run",
      "OpenAPI breaking-change checks, Pact between services",
      "Webhooks tested for duplicates, out-of-order delivery and signatures",
      "Property tests for business rules (fast-check)",
    ],
  },
  {
    id: "release",
    name: "Release safety",
    note: "Canary releases that roll back, schema changes that can",
    points: [
      "Canary or rolling releases that roll back when an alarm fires",
      "Schema changes that can be rolled back: online DDL, reviewed deploy requests, expand then contract",
    ],
  },
  {
    id: "integrity",
    name: "Data integrity",
    note: "Idempotency keys, an outbox, dead-letter queues",
    points: [
      "Idempotency keys on writes, and an outbox for events",
      "Queues with bounded retries and a dead-letter queue",
      "Connection pooling, query insights and read replicas where the load needs them",
    ],
  },
  {
    id: "skills",
    name: "Skills",
    note: "A control CLI, a feature map and a verification flow",
    points: ["An agent skill for the project, so their team or their agents can operate what we built"],
  },
  {
    id: "docs",
    name: "Documentation",
    note: "Architecture diagram, runbooks, ADRs, OpenAPI, handover",
    points: ["An architecture diagram", "Runbooks", "ADRs", "An API reference (OpenAPI)", "One-command local setup", "A handover doc"],
  },
  {
    id: "india",
    name: "India compliance",
    note: "DPDP consent and erasure, CERT-In logs, the Mumbai region",
    points: [
      "DPDP: notice and consent before collecting personal data, with the purpose stated",
      "DPDP: access, correction and erasure requests handled, data deleted when its purpose is done",
      "DPDP: breaches reported to the Board and to users, access logs kept a year",
      "CERT-In: incidents reported within 6 hours, system logs kept 180 days in India, clocks synced to NIC or NPL",
      "Data in the Mumbai region (bom1) on Vercel and the database",
    ],
  },
];

/** A scope item as one project has it: its points, each done or not. */
export type ProjectScopeItem = { id: string; name: string; note: string; points: { label: string; done: boolean }[] };
export type ProjectScope = { services: ProjectScopeItem[]; nonNegotiables: ProjectScopeItem[] };

/**
 * Copy a catalogue item into a project: the first `done` points are done (work lands in the order the points
 * are written), and `labels` replaces a point's words with the project's own, by index.
 */
export function tailor(item: ScopeItem, done = 0, labels: Record<number, string> = {}): ProjectScopeItem {
  return { id: item.id, name: item.name, note: item.note, points: item.points.map((p, i) => ({ label: labels[i] ?? p, done: i < done })) };
}

/** The scope before anything is picked: no services yet, every non-negotiable with nothing done. */
export function emptyScope(): ProjectScope {
  return { services: [], nonNegotiables: nonNegotiables.map((n) => tailor(n)) };
}

export function itemProgress(item: ProjectScopeItem): { done: number; total: number; glyph: GlyphState } {
  const done = item.points.filter((p) => p.done).length;
  const total = item.points.length;
  return { done, total, glyph: total > 0 && done === total ? "done" : done > 0 ? "active" : "draft" };
}

/** The services a project does not include, by name: "AI, add-ons". */
export function servicesLeftOut(scope: ProjectScope): string[] {
  const picked = new Set(scope.services.map((s) => s.id));
  return services.filter((s) => !picked.has(s.id)).map((s) => s.name);
}
