// POST /api/contact: the /contact form's request, checked by Vercel BotID, then passed to the realtime
// worker's /contact (realtime/worker.ts), which saves it. The form posts here instead of to the worker so
// BotID can see the request; instrumentation-client.ts marks this route for the check.
//
// The worker trusts what comes with CONTACT_FORWARD_SECRET: it reads the visitor's IP, country and page
// origin from the headers below (it can't see them itself, the request now comes from our server) and
// charges only that IP's bucket, not the one the whole site shares. Its answer goes back to the form as it
// is: 200 saved, 400 something missing, 429 too many from this IP, 503 not saved.
//
// 403 when BotID says bot. 503 when the worker URL or the secret isn't set, or the worker doesn't answer.
import { checkBotId } from "botid/server";

const WORKER = process.env.NEXT_PUBLIC_REALTIME_URL?.replace(/^ws/, "http");
const SECRET = process.env.CONTACT_FORWARD_SECRET;
/** A request is a few kilobytes of text; anything bigger is cut, and the worker cuts each field again. */
const MAX_BODY = 16_000;

const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function POST(request: Request) {
  if (!WORKER || !SECRET) return text("not set up", 503);

  const { isBot } = await checkBotId();
  if (isBot) return text("bot", 403);

  const h = request.headers;
  // Vercel sets both; the first x-forwarded-for entry is the visitor
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const body = (await request.text()).slice(0, MAX_BODY);
  const res = await fetch(`${WORKER}/contact`, {
    method: "POST",
    body,
    headers: {
      "x-forward-secret": SECRET,
      "x-visitor-ip": ip,
      "x-visitor-country": h.get("x-vercel-ip-country") ?? "",
      "x-visitor-origin": h.get("origin") ?? "",
    },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res) return text("not saved", 503);
  return text(await res.text(), res.status);
}
