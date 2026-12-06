// Runs in the browser before the app starts. Vercel BotID adds its challenge to the requests listed here,
// and the route checks the answer with checkBotId() (app/api/contact/route.ts).
import { initBotId } from "botid/client/core";

initBotId({
  protect: [{ path: "/api/contact", method: "POST" }],
});
