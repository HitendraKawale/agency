// Two jobs, both before a page renders.
//
// 1. /admin and /c without a session cookie go to /sign-in, keeping where they were headed in `next`. This
//    only looks for the cookie; the pages and route handlers check the session itself (lib/auth/server.ts).
//    Without a database (development on the fixtures) there is no sign-in, so it lets them through.
// 2. Markdown twins, as basement serves them: /services.md, and /services asked for with
//    `Accept: text/markdown`, both answer from app/md. /index.md and / are the home page.
import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const signedArea = ["/admin", "/c"].some((area) => pathname === area || pathname.startsWith(`${area}/`));
  if (signedArea && process.env.DATABASE_URL && !getSessionCookie(request)) {
    const to = new URL("/sign-in", request.url);
    to.searchParams.set("next", pathname + search);
    return NextResponse.redirect(to);
  }

  let path: string | undefined;
  if (pathname.endsWith(".md")) path = pathname.slice(0, -3);
  else if (request.headers.get("accept")?.includes("text/markdown")) path = pathname;
  if (path === undefined) return;
  const twin = path === "/" || path === "/index" ? "" : path;
  return NextResponse.rewrite(new URL(`/md${twin}`, request.url));
}

export const config = {
  // pages only: no Next internals, API routes, /ai, /md or files with other extensions
  matcher: ["/((?!_next/|api/|ai/|md/|_realtime|.*\\.(?!md$)[^/]+$).*)"],
};
