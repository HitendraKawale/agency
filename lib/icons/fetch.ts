// A site's icon, fetched by our server from a domain a client or the crew typed (R9, R10) or their email's (lib/jobs/icon.ts).
// Because anyone can type the domain, the fetch must not reach inside our own network: it goes only over https to port
// 443, and connects through a DNS lookup that refuses a name resolving to any private, loopback or link-local address
// (./address.ts). The check is made at the moment of connecting, so a name can't pass it and then point elsewhere. Each
// request stops after 5 seconds or 1 MB and follows at most 3 redirects, each checked the same way.
//
// It reads the page's <link rel="icon"> and apple-touch-icon tags, largest first, then tries /apple-touch-icon.png and
// /favicon.ico, and keeps the first that is an image we can read (./store.ts).
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request, type RequestOptions } from "node:https";
import { isPublicAddress } from "./address";
import { IconUnreadable, makeIcon, MAX_ICON_BYTES, type MadeIcon } from "./store";

const TIMEOUT = 5_000;
const MAX_REDIRECTS = 3;
const MAX_HTML = 512_000;
/** how many icons it tries before it gives up */
const MAX_TRIES = 5;
const AGENT = "Mozilla/5.0 (compatible; BlankIconFetcher/1.0)";

/** Whether new projects get an icon job at all. On unless BLANK_ICON_FETCH is "off": the database tests turn it off so they reach no real site, and it stops fetching if ever needed. */
export const iconFetchOn = () => process.env.BLANK_ICON_FETCH !== "off";

export type Fetched ={ kind: "found"; made: MadeIcon; host: string } | { kind: "none"; host: string } | { kind: "unreachable"; host: string } | { kind: "bad-domain" };

/** "https://www.Lumen-Clinics.in/about" or "lumenclinics.in" as a hostname; null when it can't be one we fetch from. */
export function hostOf(input: string): string | null {
  const text = input.trim().toLowerCase();
  if (!text || text.length > 253) return null;
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return null;
  }
  // a name with a dot and a letter top-level domain: no addresses, no "localhost", no single-label intranet names
  return /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(host) ? host : null;
}

class Refused extends Error {}

/** Resolve `hostname` and hand the connection only addresses on the public internet; any private one refuses the lot. */
export function publicLookup(hostname: string, options: { all?: boolean; family?: number }, callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  dnsLookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    if (addresses.length === 0 || !addresses.every((a) => isPublicAddress(a.address))) return callback(Object.assign(new Refused(`${hostname} is not on the public internet`), { code: "EREFUSED" }), "", 0);
    const usable = options.family ? addresses.filter((a) => a.family === options.family) : addresses;
    const first = usable[0] ?? addresses[0]!;
    return options.all ? callback(null, usable.length ? usable : addresses) : callback(null, first.address, first.family);
  });
}

type Got = { status: number; location: string | null; type: string; body: Buffer };

/** One GET, refused before it connects when the address is private, stopped at `max` bytes or 5 seconds. */
function get(url: URL, max: number): Promise<Got> {
  return new Promise((resolve, reject) => {
    if (url.protocol !== "https:" || (url.port && url.port !== "443")) return reject(new Refused("only https on port 443"));
    const options: RequestOptions = { method: "GET", headers: { "user-agent": AGENT, accept: "text/html,image/*;q=0.9,*/*;q=0.5" }, lookup: publicLookup as RequestOptions["lookup"], timeout: TIMEOUT };
    const req = request(url, options, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > max) return req.destroy(new Refused("too large"));
        chunks.push(chunk);
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, location: typeof res.headers.location === "string" ? res.headers.location : null, type: String(res.headers["content-type"] ?? ""), body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    const timer = setTimeout(() => req.destroy(new Refused("too slow")), TIMEOUT);
    req.on("close", () => clearTimeout(timer));
    req.on("timeout", () => req.destroy(new Refused("too slow")));
    req.on("error", reject);
    req.end();
  });
}

/** `url` after at most 3 redirects, each one checked as the first was. */
async function follow(url: URL, max: number): Promise<{ url: URL; got: Got }> {
  let at = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const got = await get(at, max);
    if (got.status >= 300 && got.status < 400 && got.location) {
      at = new URL(got.location, at);
      continue;
    }
    return { url: at, got };
  }
  throw new Refused("too many redirects");
}

const attr = (tag: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((v) => v !== undefined) ?? null;

/** The icons a page names, best first: apple-touch-icon by size, then SVG or "any", then the rest by size. */
export function iconLinks(html: string, page: URL): URL[] {
  const found: { url: URL; score: number }[] = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(tag, "rel") ?? "").toLowerCase().split(/\s+/);
    const href = attr(tag, "href");
    if (!href || rel.includes("mask-icon") || !rel.some((r) => r === "icon" || r.startsWith("apple-touch-icon"))) continue;
    let url: URL;
    try {
      url = new URL(href.replace(/&amp;/g, "&"), page);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "data:") continue;
    const sizes = (attr(tag, "sizes") ?? "").toLowerCase();
    const side = Math.max(0, ...[...sizes.matchAll(/(\d+)x\d+/g)].map((m) => Number(m[1])));
    const svg = sizes === "any" || (attr(tag, "type") ?? "").includes("svg") || /\.svg(\?|$)/i.test(url.pathname);
    found.push({ url, score: rel.some((r) => r.startsWith("apple-touch-icon")) ? 1000 + (side || 180) : svg ? 900 : side || 16 });
  }
  return found.sort((a, b) => b.score - a.score).map((f) => f.url);
}

/** A `data:` icon's bytes, without fetching anything. */
function dataBytes(url: URL): Buffer | null {
  const m = /^data:([^,]*?)(;base64)?,([\s\S]*)$/.exec(url.href);
  if (!m) return null;
  return m[2] ? Buffer.from(m[3] ?? "", "base64") : Buffer.from(decodeURIComponent(m[3] ?? ""), "utf8");
}

/** Fetch an icon for `input` (a domain or an address). Never throws: what went wrong is in the answer. */
export async function fetchIcon(input: string): Promise<Fetched> {
  const host = hostOf(input);
  if (!host) return { kind: "bad-domain" };
  const home = new URL(`https://${host}/`);
  let page = home;
  let candidates: URL[] = [];
  let reached = false;
  try {
    const { url, got } = await follow(home, MAX_HTML);
    reached = got.status > 0;
    page = url;
    if (got.status === 200 && /html/i.test(got.type)) candidates = iconLinks(got.body.toString("utf8"), url);
  } catch {
    // no page: the usual places may still answer
  }
  const fallbacks = [new URL("/apple-touch-icon.png", page), new URL("/favicon.ico", page)];
  const tries = [...candidates, ...fallbacks].filter((u, i, all) => all.findIndex((v) => v.href === u.href) === i).slice(0, MAX_TRIES);
  for (const url of tries) {
    try {
      const bytes = url.protocol === "data:" ? dataBytes(url) : await follow(url, MAX_ICON_BYTES).then(({ got }) => (reached = true, got.status === 200 ? got.body : null));
      if (!bytes) continue;
      return { kind: "found", made: await makeIcon(bytes), host };
    } catch (e) {
      if (!(e instanceof IconUnreadable || e instanceof Refused || e instanceof Error)) throw e;
    }
  }
  return reached ? { kind: "none", host } : { kind: "unreachable", host };
}

/** What a person is told when a fetch found nothing. */
export const fetchedProblem = (f: Exclude<Fetched, { kind: "found" }>) =>
  f.kind === "bad-domain" ? "That doesn't look like a website's address." : f.kind === "none" ? `${f.host} has no icon we can use. Upload one instead.` : `We couldn't reach ${f.host}. Check the address, or upload an icon.`;
