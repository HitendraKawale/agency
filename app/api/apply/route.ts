// POST /api/apply: the /apply form. It is guarded as /api/contact is: Vercel BotID (instrumentation-client.ts marks this
// route), then the realtime Worker charges the visitor's IP one send from the bucket both forms share, then one address can
// send 3 a day (lib/applications/save.ts). What someone sends here is personal and is never logged.
//
// 200 saved (or a repeat, or the honeypot), 400 something missing, 403 BotID says bot, 429 too many, 503 not saved.
import { checkBotId } from "botid/server";
import { Effect, Option } from "effect";
import { decodeApply, isComplete } from "@/lib/applications/body";
import { saveApplication } from "@/lib/applications/save";
import { admit } from "@/lib/requests/admit";
import { hasDatabase, run } from "@/lib/server/runtime";

/** Every field full comes to a few thousand characters; anything bigger did not come from the form. */
const MAX_BODY = 20_000;

const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function POST(request: Request) {
  if (!hasDatabase()) return text("not set up", 503);
  const { isBot } = await checkBotId();
  if (isBot) return text("bot", 403);

  const h = request.headers;
  // Vercel sets both; the first x-forwarded-for entry is the visitor
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const raw = await request.text();
  if (raw.length > MAX_BODY) return text("too long", 400);

  return run(
    Effect.gen(function* () {
      const decoded = yield* decodeApply(raw);
      if (Option.isNone(decoded)) return text("expected a JSON body", 400);
      const { visit, website, ...answers } = decoded.value;
      if (website) return text("ok", 200); // the honeypot: a person never sees this field
      if (!isComplete(answers)) return text("name, email, what you do and a few words are needed", 400);
      if ((yield* admit(visit, ip)).kind === "limited") return text("too many", 429);
      const result = yield* saveApplication(visit, answers);
      return result === "limited" ? text("too many", 429) : text("ok", 200);
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("apply: not saved", e.cause).pipe(Effect.as(text("not saved", 503))))),
  );
}
