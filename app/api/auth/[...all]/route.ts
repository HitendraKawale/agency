// Better Auth's endpoints (lib/auth): the sign-in form posts to /api/auth/sign-in/magic-link, the emailed link
// opens /api/auth/magic-link/verify, sign out posts to /api/auth/sign-out. BotID checks the sign-in post
// (instrumentation-client.ts marks it) before Better Auth sees it.
import { checkBotId } from "botid/server";
import { getAuth } from "@/lib/auth/server";
import { hasDatabase } from "@/lib/server/runtime";

const SIGN_IN = "/api/auth/sign-in/magic-link";

async function handle(request: Request) {
  if (!hasDatabase()) return new Response("not set up", { status: 503 });
  if (request.method === "POST" && new URL(request.url).pathname === SIGN_IN) {
    const { isBot } = await checkBotId();
    if (isBot) return new Response("bot", { status: 403 });
  }
  return (await getAuth()).handler(request);
}

export { handle as GET, handle as POST };
