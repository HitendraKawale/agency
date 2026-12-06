// Before a request is saved, the realtime Worker's POST /admit charges the visitor's IP one send from its
// bucket (3 per 10 minutes, realtime/limiter.ts) and returns the Concierge's lines this visit saw, which the
// request keeps. The Worker trusts the call because of CONTACT_FORWARD_SECRET.
//
// A request is worth more than the limit: if the Worker is not set up, down or slow (3 s), the request is
// saved anyway without lines. BotID has already checked it.
import { Effect, Schema } from "effect";

const WORKER = process.env.NEXT_PUBLIC_REALTIME_URL?.replace(/^ws/, "http");
const SECRET = process.env.CONTACT_FORWARD_SECRET;

const Admitted = Schema.Struct({ lines: Schema.Record(Schema.String, Schema.String) });

export type Admission = { kind: "admitted"; lines: Record<string, string> } | { kind: "limited" };

export const admit = Effect.fn("admit")(function* (visit: string, ip: string) {
  if (!WORKER || !SECRET) return { kind: "admitted", lines: {} } satisfies Admission;
  const res = yield* Effect.tryPromise(() =>
    fetch(`${WORKER}/admit`, {
      method: "POST",
      headers: { "x-forward-secret": SECRET, "x-visitor-ip": ip },
      body: JSON.stringify({ visit }),
      signal: AbortSignal.timeout(3_000),
    }),
  ).pipe(Effect.option);
  if (res._tag === "Some" && res.value.status === 429) return { kind: "limited" } satisfies Admission;
  if (res._tag === "Some" && res.value.ok) {
    const body = yield* Effect.tryPromise(() => res.value.json()).pipe(Effect.flatMap(Schema.decodeUnknownEffect(Admitted)), Effect.option);
    if (body._tag === "Some") return { kind: "admitted", lines: { ...body.value.lines } } satisfies Admission;
  }
  yield* Effect.logWarning(`admit: the Worker didn't answer (${res._tag === "Some" ? res.value.status : "no response"}); saving without lines`);
  return { kind: "admitted", lines: {} } satisfies Admission;
});
