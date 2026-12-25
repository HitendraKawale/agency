// Better Auth's endpoints (lib/auth): the sign-in page asks for a code and gives it back, a crew invite asks for a link and
// opens it, sign out posts to /api/auth/sign-out. BotID checks whatever sends an email (SENDS_EMAIL, which
// instrumentation-client.ts marks too) before Better Auth sees it.
import { checkBotId } from "botid/server";
import { SENDS_EMAIL } from "@/lib/auth/link";
import { getAuth } from "@/lib/auth/server";
import { hasDatabase } from "@/lib/server/runtime";

async function handle(request: Request) {
  if (!hasDatabase()) return new Response("not set up", { status: 503 });
  if (request.method === "POST" && SENDS_EMAIL.includes(new URL(request.url).pathname)) {
    const { isBot } = await checkBotId();
    if (isBot) return new Response("bot", { status: 403 });
  }
  return (await getAuth()).handler(request);
}

export { handle as GET, handle as POST };
