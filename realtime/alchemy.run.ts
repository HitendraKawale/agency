// The realtime stack: one Worker (worker.ts) hosting the Room Durable Object, the Workers AI
// binding and the ASK_LIMIT rate limit. `alchemy dev` runs it locally; `alchemy deploy --stage prod`
// deploys it, keeping its state in the Cloudflare account.
//
// Where the Worker's Config comes from, by stage (the shell's own environment overrides both):
// - prod reads realtime/.env.prod, which holds only the secrets: REQUESTS_TOKEN, RESEND_API_KEY,
//   CONTACT_FORWARD_SECRET (the same value the site has, see app/api/contact/route.ts), and, once the
//   site runs jobs, TICK_URL and TICK_SECRET (the minute tick, lib/jobs/signature.ts). The file must
//   exist, so a deploy without it fails instead of binding "" (which would turn /requests into a 404
//   and stop the digest).
// - any other stage reads realtime/.env.dev if there is one (ORIGINS with the local site in it).
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Secrets from "alchemy/Secrets";
import * as Effect from "effect/Effect";
import { existsSync } from "node:fs";
import Realtime from "./worker";

export default Alchemy.Stack(
  "BlankRealtime",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
    secrets: ({ stage }) => Secrets.DotEnv({ path: stage === "prod" ? ".env.prod" : [".env.dev"].filter((f) => existsSync(f)) }),
  },
  Effect.gen(function* () {
    const realtime = yield* Realtime;
    return { url: realtime.url.as<string>() };
  }),
);
