// Runs in the browser before the app starts. Vercel BotID adds its challenge to the requests listed here,
// and the routes check the answer with checkBotId() (app/api/contact/route.ts, app/api/apply/route.ts, app/api/auth/[...all]/route.ts).
import { initBotId } from "botid/client/core";
import { SENDS_EMAIL } from "@/lib/auth/link";

initBotId({
  protect: [
    { path: "/api/contact", method: "POST" },
    { path: "/api/apply", method: "POST" },
    ...SENDS_EMAIL.map((path) => ({ path, method: "POST" })),
  ],
});
