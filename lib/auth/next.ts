import { WELCOME_PATH } from "./link";

const HERE = "https://here.invalid";

/**
 * Where to go after signing in: a path on this site, or /admin. `next` comes from the URL, so anyone can write it. It is judged as
 * the browser will read it, which drops tabs and line breaks and takes a backslash for a slash: "/<tab>/elsewhere" is elsewhere.
 * One that leads to the welcome (a sign-in that stopped for a code) gives where that leads, as every way in shows the welcome itself.
 */
export function safeNext(next: string | string[] | undefined): string {
  if (typeof next !== "string" || !next.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(next) || !URL.canParse(next, HERE)) return "/admin";
  const { origin, pathname, search, hash, searchParams } = new URL(next, HERE);
  if (origin !== HERE || pathname.startsWith("//")) return "/admin";
  if (pathname !== WELCOME_PATH) return pathname + search + hash;
  const on = searchParams.get("next") ?? undefined;
  return on?.startsWith(WELCOME_PATH) ? "/admin" : safeNext(on);
}
