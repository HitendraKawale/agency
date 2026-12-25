// A referrer's link, /r/<id>: remember them in this browser for 90 days and open /contact (lib/referrals/link.ts). An id nobody
// has, or a referrer who has ended, just opens /contact. The visitor sees the same page either way.
import { Effect } from "effect";
import { NextResponse } from "next/server";
import { REFERRER_COOKIE, REFERRER_DAYS, REFERRER_ID } from "@/lib/referrals/link";
import { findReferrer } from "@/lib/referrals/load";
import { hasDatabase, run } from "@/lib/server/runtime";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id.toLowerCase();
  // a relative address, so it stays on whichever domain they opened
  const to = new NextResponse(null, { status: 307, headers: { location: "/contact", "cache-control": "no-store", "x-robots-tag": "noindex" } });
  if (!hasDatabase() || !REFERRER_ID.test(id)) return to;
  // the page matters more than the credit: if the database is away they still get there
  const known = await run(findReferrer(id).pipe(Effect.catchTag("DbError", (e) => Effect.logError("referrer link", e.cause).pipe(Effect.as(null)))));
  if (known) to.cookies.set(REFERRER_COOKIE, known.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: REFERRER_DAYS * 86_400, path: "/" });
  return to;
}
