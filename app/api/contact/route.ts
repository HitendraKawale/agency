// POST /api/contact: the /contact form's request. Vercel BotID checks it (instrumentation-client.ts marks
// this route), the realtime Worker charges the visitor's IP one send and hands over the Concierge's lines
// (lib/requests/admit.ts), then one transaction saves it in Postgres as a request and a Pipeline project
// (lib/requests/save.ts). The form sends JSON as text/plain.
//
// 200 saved, with the day they hear back by and the path of the request's own page as JSON (or a repeat of one already saved, or the honeypot), 400 something missing, 403 BotID says bot,
// 429 too many from this IP, 503 the database isn't set up or didn't save it.
import { checkBotId } from "botid/server";
import { Effect, Option, Schema } from "effect";
import { cookies } from "next/headers";
import { REFERRER_COOKIE } from "@/lib/referrals/link";
import { admit } from "@/lib/requests/admit";
import { Complete, decodeBody } from "@/lib/requests/body";
import { followPath } from "@/lib/requests/link";
import { saveRequest } from "@/lib/requests/save";
import { hasDatabase, run } from "@/lib/server/runtime";

/** A request is a few kilobytes of text; anything bigger is cut, and each field is cut again. */
const MAX_BODY = 16_000;

const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function POST(request: Request) {
  if (!hasDatabase()) return text("not set up", 503);

  const { isBot } = await checkBotId();
  if (isBot) return text("bot", 403);

  const h = request.headers;
  // Vercel sets both; the first x-forwarded-for entry is the visitor
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const raw = (await request.text()).slice(0, MAX_BODY);
  const referrerId = (await cookies()).get(REFERRER_COOKIE)?.value;

  const program = Effect.gen(function* () {
    const decoded = yield* decodeBody(raw);
    if (Option.isNone(decoded)) return text("expected a JSON body", 400);
    const body = decoded.value;
    if (body.website) return Response.json({}); // the honeypot: a person never sees this field
    if (Schema.decodeUnknownExit(Complete)(body)._tag === "Failure") return text("name, email and details are needed", 400);

    const admission = yield* admit(body.visit, ip);
    if (admission.kind === "limited") return text("too many requests", 429);

    const saved = yield* saveRequest(body.visit, body, { origin: h.get("origin") ?? "", country: h.get("x-vercel-ip-country") ?? "", lines: admission.lines }, { referrerId, acknowledge: true });
    // it is saved whatever happens now: without the secret that signs links there is only no link
    return Response.json({ answerBy: saved.answerBy, follow: process.env.BETTER_AUTH_SECRET ? followPath(saved.id) : null });
  }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("contact: not saved", e.cause).pipe(Effect.as(text("not saved", 503)))));

  return run(program);
}
