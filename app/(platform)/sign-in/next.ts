/** Only a path on this site, never `//elsewhere` or `/\elsewhere`: `next` comes from the URL. */
export const safeNext = (next: string | string[] | undefined) => (typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/admin");
