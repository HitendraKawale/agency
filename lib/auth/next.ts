const HERE = "https://here.invalid";

/**
 * Where to go after signing in: a path on this site, or /admin. `next` comes from the URL, so anyone can write it. It is judged as
 * the browser will read it, which drops tabs and line breaks and takes a backslash for a slash: "/<tab>/elsewhere" is elsewhere.
 */
export function safeNext(next: string | string[] | undefined): string {
  if (typeof next !== "string" || !next.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(next) || !URL.canParse(next, HERE)) return "/admin";
  const { origin, pathname, search, hash } = new URL(next, HERE);
  return origin !== HERE || pathname.startsWith("//") ? "/admin" : pathname + search + hash;
}
