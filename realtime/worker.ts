// blank-realtime: the Cloudflare side of blankinterfaces.com (the site itself is on Vercel).
//
//   WebSocket /?id=&tab=   joins the room: the nav's "Online (n)", everyone's cursors and chat (room.ts)
//   POST /ask              a question about Blank, answered as streamed plain text (ask.ts)
//   POST /concierge        a line of the /contact form written for this visitor, streamed (concierge.ts)
//   POST /admit            the site's /api/contact, before it saves a request in Postgres: charges the
//                          visitor's IP one send and returns the Concierge's lines for the visit
//   cron every 15 minutes  POST to the site's /api/jobs/tick (TICK_URL), signed with TICK_SECRET; the site
//                          runs what is due, the 09:00 digest of requests among it
//
// The site saves project requests itself (its /api/contact, in Postgres). This Worker used to store them
// and send the digest; the stored ones were imported on 7 Dec 2026.
//
// Only our own pages may use /ask, /concierge and the room: the Origin must be one of ORIGINS, exact
// origins or "*.domain" for any subdomain (Vercel previews). `alchemy dev` reads realtime/.env.dev, which
// swaps in the local site; deploys read only realtime/.env.prod, the secrets, so they get the list below
// (alchemy.run.ts). /admit is for the site alone: it needs CONTACT_FORWARD_SECRET in x-forward-secret.
//
// Bodies are text/plain (JSON inside for /concierge), so the browser sends them without a CORS preflight.
// /ask answers 200 with the text as it is written, 400 for an empty or long question, 429 when this IP has
// asked 6 in a minute, 503 when Workers AI refuses (the day's free allowance is spent).
//
// /concierge is limited per IP and per Origin by token buckets (limiter.ts, RULES): the Origin bucket caps
// the whole site, so a script faking our Origin can't spend the day's AI allowance. When the Origin bucket
// refuses, the IP's token is given back. It answers 200 with the line (possibly empty: the form then keeps
// its fixed line), 429 when a bucket is empty. The Origin check is not authentication: anyone can send that
// header. The gate for a request is Vercel BotID on the site's /api/contact.
//
// Run locally: `pnpm realtime:dev`. Deploy: `pnpm realtime:deploy`.
import * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import { Config, Effect, Stream } from "effect";
import * as Headers from "effect/http/Headers";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { conciergeBriefs, type ConciergeMoment } from "../content/contact";
import { Ask } from "./ask";
import Concierge, { type Answers } from "./concierge";
import Limiter, { type Rule } from "./limiter";
import Room from "./room";

// agency.aryank.space is where the Vercel project serves the site today
const ORIGINS = "https://agency.aryank.space,https://blankinterfaces.com,https://www.blankinterfaces.com,*.vercel.app";
const MAX_QUESTION = 300;

/** Token buckets for the contact form, per IP and per Origin. `send` is charged by /admit, per IP only. */
const RULES = {
  line: { ip: { capacity: 10, seconds: 60 }, origin: { capacity: 120, seconds: 60 } },
  send: { ip: { capacity: 3, seconds: 600 }, origin: { capacity: 30, seconds: 3600 } },
} satisfies Record<string, Record<"ip" | "origin", Rule>>;

const VISIT = /^[A-Za-z0-9_-]{8,64}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isMoment = (v: unknown): v is ConciergeMoment => typeof v === "string" && Object.hasOwn(conciergeBriefs, v);

/** The form's answers out of an untrusted body, trimmed and cut to length. */
const readAnswers = (m: Record<string, unknown>): Answers => ({
  name: text(m.name, 80),
  email: text(m.email, 120),
  company: text(m.company, 80),
  details: text(m.details, 2000),
});

export default class Realtime extends Cloudflare.Worker<Realtime>()(
  "Realtime",
  {
    main: import.meta.url,
    name: "blank-realtime",
    compatibility: { date: "2026-10-01" },
    // portless names it https://realtime.blank-agency.localhost:1355, the site's NEXT_PUBLIC_REALTIME_URL
    dev: { port: 8787, strictPort: true },
  },
  Effect.gen(function* () {
    const rooms = yield* Room;
    const ask = yield* Ask;
    const concierges = yield* Concierge;
    const limiters = yield* Limiter;
    const origins = (yield* Config.String("ORIGINS").pipe(Config.withDefault(ORIGINS))).split(",").map((o) => o.trim());
    // what the site's /api/contact sends with /admit once BotID has passed a request; unset, /admit is closed
    const forwardSecret = yield* Config.String("CONTACT_FORWARD_SECRET").pipe(Config.withDefault(""));
    // the site's job runner and the secret both sides sign the tick with; either unset, no tick is sent
    const tickUrl = yield* Config.String("TICK_URL").pipe(Config.withDefault(""));
    const tickSecret = yield* Config.String("TICK_SECRET").pipe(Config.withDefault(""));

    // on every quarter of an hour: tell the site to run what is due (lib/jobs/tick.ts there). It sends what someone
    // presses by itself, so this is for what has a time of day, and for tries that failed. Most of these the site answers
    // without waking the database (lib/jobs/sleep.ts there), since Neon bills each minute it is awake. The signature is `t=<ms>,v1=<HMAC-SHA256 of t>`,
    // checked by lib/jobs/signature.ts. A failed tick is logged; the next one picks up whatever this one missed.
    yield* Cloudflare.Workers.cron("*/15 * * * *", (controller) =>
      Effect.gen(function* () {
        if (!tickUrl || !tickSecret) return;
        const t = controller.scheduledTime;
        const signature = yield* Effect.promise(async () => {
          const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(tickSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
          const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(String(t)));
          return `t=${t},v1=${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
        });
        const res = yield* Effect.tryPromise(() =>
          fetch(tickUrl, { method: "POST", headers: { "x-tick-signature": signature }, signal: AbortSignal.timeout(55_000) }),
        );
        if (!res.ok) yield* Effect.logError(`tick: the site answered ${res.status}`);
      }).pipe(Effect.catchCause((cause) => Effect.logError("tick: failed", cause))),
    );

    const allowed = (origin: string) =>
      origins.some((o) => origin === o || (o.startsWith("*") && origin.endsWith(o.slice(1))));

    /**
     * Spend a token from this IP's bucket for `kind` and from this Origin's; false when either is empty.
     * The IP's token is given back when the Origin's bucket refuses.
     */
    const within = (kind: keyof typeof RULES, ip: string, origin: string) =>
      Effect.gen(function* () {
        const rule = RULES[kind];
        const own = limiters.getByName(`${kind}:ip:${ip}`);
        if (!(yield* own.take(rule.ip))) return false;
        if (yield* limiters.getByName(`${kind}:origin:${origin}`).take(rule.origin)) return true;
        yield* own.refund(rule.ip);
        return false;
      });

    /** The JSON object in a text/plain body, or null. */
    const json = (request: HttpServerRequest.HttpServerRequest) =>
      request.text.pipe(
        Effect.map((body): Record<string, unknown> | null => {
          try {
            const value: unknown = JSON.parse(body);
            return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
          } catch {
            return null;
          }
        }),
      );

    const answer = (request: HttpServerRequest.HttpServerRequest, origin: string) =>
      Effect.gen(function* () {
        const headers = { "access-control-allow-origin": origin, vary: "Origin" };
        const reply = (status: number, body: string) => HttpServerResponse.text(body, { status, headers });

        if (request.method !== "POST") return reply(405, "POST a question");
        const question = (yield* request.text).trim();
        if (!question || question.length > MAX_QUESTION) return reply(400, `1 to ${MAX_QUESTION} characters`);
        const ip = request.headers["cf-connecting-ip"] ?? "unknown";

        return yield* ask.answer(question, ip).pipe(
          Effect.map((text) =>
            HttpServerResponse.stream(Stream.encodeText(text), {
              contentType: "text/plain; charset=utf-8",
              headers: { ...headers, "cache-control": "no-store" },
            }),
          ),
          Effect.catchTags({
            AskRateLimited: () => Effect.succeed(reply(429, "too many questions")),
            AskUnavailable: (error) =>
              Effect.logError("ask: Workers AI refused", error.cause).pipe(
                Effect.as(reply(503, "no answers right now")),
              ),
          }),
        );
      });

    /** POST /concierge {visit, moment, answers}: the Concierge's line, streamed. */
    const concierge = (request: HttpServerRequest.HttpServerRequest, origin: string) =>
      Effect.gen(function* () {
        const headers = { "access-control-allow-origin": origin, vary: "Origin" };
        const reply = (status: number, body: string) => HttpServerResponse.text(body, { status, headers });
        if (request.method !== "POST") return reply(405, "POST {visit, moment, answers}");

        const body = yield* json(request);
        const visit = text(body?.visit, 64);
        if (!body || !VISIT.test(visit) || !isMoment(body.moment)) return reply(400, "expected {visit, moment, answers}");
        const answers = readAnswers(typeof body.answers === "object" && body.answers ? (body.answers as Record<string, unknown>) : {});

        const ip = request.headers["cf-connecting-ip"] ?? "unknown";
        if (!(yield* within("line", ip, origin))) return reply(429, "too many lines");

        // the stub's stream runs after this handler returns, so it takes this request's runtime along
        const runtime = yield* RuntimeContext;
        const line = concierges.getByName(visit).line(body.moment, answers).pipe(Stream.provideService(RuntimeContext, runtime));
        return HttpServerResponse.stream(Stream.encodeText(line), {
          contentType: "text/plain; charset=utf-8",
          headers: { ...headers, "cache-control": "no-store" },
        });
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logError("concierge: failed", cause).pipe(
            Effect.as(HttpServerResponse.text("", { status: 503, headers: { "access-control-allow-origin": origin, vary: "Origin" } })),
          ),
        ),
      );

    /**
     * POST /admit {visit}, from the site with CONTACT_FORWARD_SECRET and the visitor's IP in x-visitor-ip:
     * 200 {lines} once the IP's send bucket gives a token, 429 when it's empty.
     */
    const admit = (request: HttpServerRequest.HttpServerRequest) =>
      Effect.gen(function* () {
        if (request.method !== "POST") return HttpServerResponse.text("POST {visit}", { status: 405 });
        const ip = request.headers["x-visitor-ip"] || "unknown";
        if (!(yield* limiters.getByName(`send:ip:${ip}`).take(RULES.send.ip))) return HttpServerResponse.text("too many requests", { status: 429 });
        const visit = text((yield* json(request))?.visit, 64);
        const lines = VISIT.test(visit)
          ? yield* concierges.getByName(visit).lines().pipe(Effect.orElseSucceed((): Record<string, string> => ({})))
          : {};
        return yield* HttpServerResponse.json({ lines });
      });

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const path = new URL(request.url, "http://realtime").pathname;
        if (path === "/admit") {
          if (!forwardSecret || request.headers["x-forward-secret"] !== forwardSecret) return HttpServerResponse.text("forbidden", { status: 403 });
          return yield* admit(request);
        }

        const origin = request.headers.origin ?? "";
        if (!allowed(origin)) return HttpServerResponse.text("origin not allowed", { status: 403 });
        if (path === "/ask") return yield* answer(request, origin);

        if (path === "/concierge") return yield* concierge(request, origin);
        // the country Cloudflare located the connection in: the cursor's flag
        const raw = yield* Cloudflare.Workers.Request;
        const country = typeof raw.cf?.country === "string" ? raw.cf.country : "";
        if (request.headers.upgrade !== "websocket") return HttpServerResponse.text("blank-realtime", { status: 426 });

        const forwarded = request.modify({ headers: Headers.set(request.headers, "x-country", country) });
        return yield* rooms.getByName("global").fetch(forwarded);
      }),
    };
  }).pipe(Effect.provide(Ask.layer), Effect.provide(Cloudflare.Workers.CronEventSourceLive)),
) {}
