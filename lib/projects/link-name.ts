// What a pasted link is called, from its address alone: nothing is fetched, so a private address is never asked for. Pure.
const sites: [RegExp, (path: string[]) => string | null, string][] = [
  // /design/<key>/<name>
  [/(^|\.)figma\.com$/, (p) => (p[2] ? spaced(p[2]) : null), "Figma"],
  // <owner>/<repo>, and what in it
  [/^github\.com$/, (p) => (p[1] ? [p[1], { pull: "pull request", issues: "issue" }[p[2] ?? ""] && p[3] ? `${p[2] === "pull" ? "pull request" : "issue"} ${p[3]}` : null].filter(Boolean).join(", ") : null), "GitHub"],
  [/^docs\.google\.com$/, (p) => ({ document: "Google Doc", spreadsheets: "Google Sheet", presentation: "Google Slides", forms: "Google Form" })[p[0] ?? ""] ?? null, "Google Docs"],
  [/^drive\.google\.com$/, (p) => (p.includes("folders") ? "Google Drive folder" : null), "Google Drive"],
  // <name>-<32 hex>
  [/(^|\.)notion\.(so|site|com)$/, (p) => spaced((p.at(-1) ?? "").replace(/-?[0-9a-f]{32}$/i, "")) || null, "Notion"],
  [/^linear\.app$/, (p) => (p[2] && p[1] === "issue" ? p[2] : null), "Linear"],
  [/(^|\.)loom\.com$/, () => null, "Loom video"],
];

/** "booking-flow_v2" as someone would say it. */
function spaced(slug: string): string {
  let text = slug;
  try {
    text = decodeURIComponent(slug);
  } catch {
    // not an encoded one
  }
  return text.replace(/\.(html?|php|aspx?)$/i, "").replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim();
}

export const MAX_LABEL = 120;

/** A name for `url`, which has to be a web address. It can be changed afterwards. */
export function linkName(url: string): string {
  const at = new URL(url);
  const host = at.hostname.replace(/^www\./, "");
  const path = at.pathname.split("/").filter(Boolean);
  const site = sites.find(([is]) => is.test(host));
  if (site) return (site[1](path) ?? site[2]).slice(0, MAX_LABEL);
  const last = spaced(path.at(-1) ?? "");
  // a number, or a key nobody would read out, says nothing: the address does
  return (/[a-z]{3}/i.test(last) && last.length <= 60 && !/\d[a-z]+\d/i.test(last) ? last : host).slice(0, MAX_LABEL);
}

/** The web address `text` is, when it is one and nothing else, written the way it is stored. */
export function onlyLink(text: string): string | null {
  const t = text.trim();
  return /^https:\/\/\S+$/i.test(t) && URL.canParse(t) ? new URL(t).href : null;
}
