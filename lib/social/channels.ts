// The channels we post to by hand: how long a post may be, how its link is tagged and where it goes up. Pure, so the page
// counts as you type and approving checks the same count.
export const channels = ["linkedin", "x", "instagram"] as const;
export type Channel = (typeof channels)[number];
export const states = ["drafted", "approved", "posted"] as const;
export type SocialState = (typeof states)[number];
export const stateLabel: Record<SocialState, string> = { drafted: "Drafted", approved: "Approved", posted: "Posted" };

export const channelInfo: Record<Channel, { name: string; limit: number; /** where a new post is written */ open: string; hosts: string[] }> = {
  linkedin: { name: "LinkedIn", limit: 3000, open: "https://www.linkedin.com/feed/", hosts: ["linkedin.com", "lnkd.in"] },
  x: { name: "X", limit: 280, open: "https://x.com/compose/post", hosts: ["x.com", "twitter.com"] },
  instagram: { name: "Instagram", limit: 2200, open: "https://www.instagram.com/", hosts: ["instagram.com"] },
};
/** room for anything before it is cut to a channel */
export const MAX_WORDS = 6000;
export const MAX_LINK = 1000;

/** The address someone typed, with https:// when they left it out; null when it isn't one. */
export function webAddress(typed: string): URL | null {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") && !url.username ? url : null;
  } catch {
    return null;
  }
}

/** `link` with its tags, so a visit from this post can be told from the others; "" when there is no usable link. The campaign is the page it leads to, unless the link names its own. */
export function taggedLink(post: { id: number; channel: Channel; link: string }): string {
  const url = webAddress(post.link);
  if (!url) return "";
  const page = url.pathname.split("/").filter(Boolean).at(-1)?.replace(/\.[a-z]+$/i, "") || "home";
  url.searchParams.set("utm_source", post.channel);
  url.searchParams.set("utm_medium", "social");
  if (!url.searchParams.get("utm_campaign")) url.searchParams.set("utm_campaign", page);
  url.searchParams.set("utm_content", `post-${post.id}`);
  return url.toString();
}

/** X counts every address as 23 characters, and emoji and most scripts beyond Latin as two each. */
const X_LINK = 23;
const xLength = (text: string) => {
  let n = 0;
  const plain = text.normalize("NFC").replace(/https?:\/\/\S+/g, () => ((n += X_LINK), ""));
  for (const { segment } of new Intl.Segmenter().segment(plain)) {
    if (/\p{Extended_Pictographic}/u.test(segment)) n += 2;
    else for (const c of segment) n += lightOnX(c.codePointAt(0) ?? 0) ? 1 : 2;
  }
  return n;
};
const lightOnX = (c: number) => c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247);

/** How long the post is on its channel, its link and the space before it included. Instagram's captions don't link, so it isn't there. */
export function lengthOf(post: { id: number; channel: Channel; body: string; link: string }): number {
  const words = post.body.trim();
  const link = post.channel === "instagram" ? "" : taggedLink(post);
  if (post.channel === "x") return xLength(words) + (link ? X_LINK + 1 : 0);
  return words.length + (link ? link.length + 1 : 0);
}

/** Why it can't be approved yet, or null. */
export function missing(post: { id: number; channel: Channel; body: string; link: string }): string | null {
  if (!post.body.trim()) return "It has no words yet.";
  if (post.link.trim() && !webAddress(post.link)) return "Its link isn't an address.";
  const over = lengthOf(post) - channelInfo[post.channel].limit;
  return over > 0 ? `It is ${over} ${over === 1 ? "character" : "characters"} too long for ${channelInfo[post.channel].name}.` : null;
}

/** The post's own address on its channel, or null. */
export function postAddress(channel: Channel, typed: string): string | null {
  const url = webAddress(typed);
  if (!url || url.pathname === "/") return null;
  return channelInfo[channel].hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`)) ? url.toString() : null;
}
