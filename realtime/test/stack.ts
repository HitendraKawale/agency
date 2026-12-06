// The realtime Worker as the tests run it: the same Worker (../worker.ts) with its state kept on disk
// instead of in Cloudflare, so `alchemy dev` runs it on the local workerd with no Cloudflare login.
// worker.test.ts starts it from an empty temporary folder, so every run begins with no requests and no
// buckets, and the developer's own local data in realtime/.alchemy is never touched.
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { localState } from "alchemy/State";
import * as Effect from "effect/Effect";
import Realtime from "../worker";

export default Alchemy.Stack(
  "BlankRealtimeTest",
  { providers: Cloudflare.providers(), state: localState() },
  Effect.gen(function* () {
    const realtime = yield* Realtime;
    return { url: realtime.url.as<string>() };
  }),
);
