// POST /api/unsubscribe/<token>: takes the address in the link off our broadcasts (lib/broadcasts/link.ts). A mail app's own
// Unsubscribe posts `List-Unsubscribe=One-Click` here (RFC 8058) and wants a 200; the button on /unsubscribe/<token> posts a
// form and goes back to its page, which says how it stands. `back` puts the address on again. A GET changes nothing, because
// mail scanners open every link: it only leads to the page.
import { Effect } from "effect";
import { readToken } from "@/lib/broadcasts/link";
import { setUnsubscribed } from "@/lib/broadcasts/write";
import { hasDatabase, run } from "@/lib/server/runtime";

type Props = { params: Promise<{ token: string }> };
const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
const toPage = (token: string, failed = false) => new Response(null, { status: 303, headers: { location: `/unsubscribe/${encodeURIComponent(token)}${failed ? "?failed=1" : ""}`, "cache-control": "no-store" } });

export async function GET(_request: Request, { params }: Props) {
  return toPage((await params).token);
}

export async function POST(request: Request, { params }: Props) {
  if (!hasDatabase()) return text("not set up", 503);
  const { token } = await params;
  const who = readToken(token);
  const form = await request.formData().catch(() => null);
  const oneClick = form?.has("List-Unsubscribe") ?? false;
  if (!who) return oneClick ? text("this link is not one of ours", 400) : toPage(token);
  const ok = await run(
    setUnsubscribed({ ...who, off: !form?.has("back") }).pipe(
      Effect.as(true),
      Effect.catch((e) => Effect.logError("unsubscribe", e).pipe(Effect.as(false))),
    ),
  );
  if (oneClick) return ok ? text("ok", 200) : text("try again", 503);
  return toPage(token, !ok);
}
