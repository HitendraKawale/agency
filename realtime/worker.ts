// blank-realtime: the Cloudflare side of blankinterfaces.com (the site itself is on Vercel).
//
//   WebSocket /?id=&tab=   joins the room: the nav's "Online (n)", everyone's cursors and chat (room.ts)
//   POST /ask              a question about Blank, answered as streamed plain text (ask.ts)
//   POST /concierge        a line of the /contact form written for this visitor, streamed (concierge.ts)
//   POST /contact          a project request from /contact, saved (requests.ts), sent on by the site's
//                          /api/contact once Vercel BotID has passed it
//   POST /admit            the site's /api/contact, before it saves a request in Postgres: charges the
//                          visitor's IP one send and returns the Concierge's lines for the visit
//   cron 03:30 UTC         the requests since the last digest emailed as one (mail.ts)
//   cron every minute      POST to the site's /api/jobs/tick (TICK_URL), signed with TICK_SECRET
//   GET  /requests         the saved requests as JSON, with `Authorization: Bearer <REQUESTS_TOKEN>`
//
// /contact, /requests, the Requests store and the 03:30 digest stay until the site saving to Postgres is
// live and the stored requests are imported (`pnpm blank import-worker`); the site's tick sends the digest
// after that.
//
// Only our own pages may use the first four: the Origin must be one of ORIGINS, exact origins or
// "*.domain" for any subdomain (Vercel previews). `alchemy dev` reads realtime/.env.dev, which swaps
// in the local site; deploys read only realtime/.env.prod, the secrets, so they get the list below
// (alchemy.run.ts).
//
// Bodies are text/plain (JSON inside for /concierge and /contact), so the browser sends them without
// a CORS preflight. /ask answers 200 with the text as it is written, 400 for an empty or long
// question, 429 when this IP has asked 6 in a minute, 503 when Workers AI refuses (the day's free
// allowance is spent).
//
// /concierge and /contact are limited per IP and per Origin by token buckets (limiter.ts, RULES):
// the Origin bucket caps the whole site, so a script faking our Origin can't spend the day's AI
// allowance or fill the store. When the Origin bucket refuses, the IP's token is given back.
//
// The Origin check is not authentication: anyone can send that header. The real gate for /contact is
// Vercel BotID on the site's /api/contact, which passes the request on with CONTACT_FORWARD_SECRET in
// x-forward-secret and the visitor's IP, country and page origin in x-visitor-*. A request with the
// secret skips the Origin check and is charged only to the visitor's IP bucket, so a busy hour on the
// site can't turn away a real person. A request posted straight here still works, under both buckets.
//
// /concierge answers 200 with the line (possibly empty: the form then keeps its fixed line), 429 when
// a bucket is empty. /contact answers 200 once saved, 400 for a missing name, email or project, 429
// when a bucket is empty, 503 when saving fails. A
// request with the hidden `website` field filled in is a bot: it gets 200 and is not saved. Sending
// the same answers again from the same visit saves nothing new and answers 200 (requests.ts).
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
import { DIGEST_ROWS, mailDigest, RESEND } from "./mail";
import Requests from "./requests";
import Room from "./room";

// agency.aryank.space is where the Vercel project serves the site today
const ORIGINS = "https://agency.aryank.space,https://blankinterfaces.com,https://www.blankinterfaces.com,*.vercel.app";
const MAX_QUESTION = 300;

/** Token buckets for the contact form, per IP and per Origin. */
const RULES = {
  line: { ip: { capacity: 10, seconds: 60 }, origin: { capacity: 120, seconds: 60 } },
  send: { ip: { capacity: 3, seconds: 600 }, origin: { capacity: 30, seconds: 3600 } },
} satisfies Record<string, Record<"ip" | "origin", Rule>>;

const VISIT = /^[A-Za-z0-9_-]{8,64}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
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
    const requests = yield* Requests;
    const origins = (yield* Config.String("ORIGINS").pipe(Config.withDefault(ORIGINS))).split(",").map((o) => o.trim());
    const token = yield* Config.String("REQUESTS_TOKEN").pipe(Config.withDefault(""));
    // unset in alchemy dev, so local runs never send email
    const resendKey = yield* Config.String("RESEND_API_KEY").pipe(Config.withDefault(""));
    // only the tests set it, to a server of their own
    const resendApi = yield* Config.String("RESEND_URL").pipe(Config.withDefault(RESEND));
    // what the site's /api/contact sends once BotID has passed a request; unset, nothing is trusted
    const forwardSecret = yield* Config.String("CONTACT_FORWARD_SECRET").pipe(Config.withDefault(""));
    // the site's job runner and the secret both sides sign the tick with; either unset, no tick is sent
    const tickUrl = yield* Config.String("TICK_URL").pipe(Config.withDefault(""));
    const tickSecret = yield* Config.String("TICK_SECRET").pipe(Config.withDefault(""));

    // every minute: tell the site to run what is due (lib/jobs/tick.ts there). The signature is
    // `t=<ms>,v1=<HMAC-SHA256 of t>`, checked by lib/jobs/signature.ts. A failed tick is logged; the next
    // minute's tick picks up whatever this one missed.
    yield* Cloudflare.Workers.cron("* * * * *", (controller) =>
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

    // the daily digest at 03:30 UTC, 09:00 in India: every request no digest has included yet, none sent
    // on an empty day. They're marked mailed only once Resend has the email, so a failed day goes out
    // with the next one.
    yield* Cloudflare.Workers.cron("30 3 * * *", (controller) =>
      Effect.gen(function* () {
        const store = requests.getByName("all");
        const pending = yield* store.unmailed(DIGEST_ROWS);
        if (!resendKey || pending.total === 0) return;
        yield* mailDigest(resendKey, controller.scheduledTime, pending.requests, pending.total, resendApi);
        yield* store.markMailed(pending.last, controller.scheduledTime);
      }).pipe(Effect.catchCause((cause) => Effect.logError("digest: failed, these requests go out with the next one", cause))),
    );
    const allowed = (origin: string) =>
      origins.some((o) => origin === o || (o.startsWith("*") && origin.endsWith(o.slice(1))));

    /**
     * Spend a token from this IP's bucket for `kind`, and from this Origin's unless BotID `passed` it;
     * false when either is empty. The IP's token is given back when the Origin's bucket refuses.
     */
    const within = (kind: keyof typeof RULES, ip: string, origin: string, passed = false) =>
      Effect.gen(function* () {
        const rule = RULES[kind];
        const own = limiters.getByName(`${kind}:ip:${ip}`);
        if (!(yield* own.take(rule.ip))) return false;
        if (passed || (yield* limiters.getByName(`${kind}:origin:${origin}`).take(rule.origin))) return true;
        yield* own.refund(rule.ip);
        return false;
      });

    /** The request's idempotency key: the visit, and a hash of what was written. */
    const idemKey = (visit: string, answers: Answers) =>
      Effect.promise(() => crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(answers)))).pipe(
        Effect.map((hash) => `${visit}:${[...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("")}`),
      );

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

    /** Who sent a /contact request, and whether BotID passed it on the way. */
    type Sender = { ip: string; origin: string; country: string; passed: boolean };

    /** POST /contact {visit, name, email, company, details, website}: save the request. */
    const contact = (request: HttpServerRequest.HttpServerRequest, { ip, origin, country, passed }: Sender) =>
      Effect.gen(function* () {
        const headers = { "access-control-allow-origin": origin, vary: "Origin" };
        const reply = (status: number, body: string) => HttpServerResponse.text(body, { status, headers });
        if (request.method !== "POST") return reply(405, "POST a request");

        const body = yield* json(request);
        if (!body) return reply(400, "expected a JSON body");
        if (text(body.website, 200)) return reply(200, "ok"); // the honeypot: a person never sees this field
        const answers = readAnswers(body);
        if (!answers.name || !EMAIL.test(answers.email) || !answers.details) return reply(400, "name, email and details are needed");

        if (!(yield* within("send", ip, origin, passed))) return reply(429, "too many requests");

        const visit = text(body.visit, 64);
        const known = VISIT.test(visit);
        const lines = known
          ? yield* concierges.getByName(visit).lines().pipe(Effect.orElseSucceed((): Record<string, string> => ({})))
          : {};
        const idem = known ? yield* idemKey(visit, answers) : null;
        yield* requests.getByName("all").add({ ...answers, lines, origin, country }, idem);
        return reply(200, "ok");
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logError("contact: failed to save", cause).pipe(
            Effect.as(HttpServerResponse.text("not saved", { status: 503, headers: { "access-control-allow-origin": origin, vary: "Origin" } })),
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

    /** GET /requests: the newest 200 requests, for whoever holds REQUESTS_TOKEN. 404 without a token set. */
    const list = (request: HttpServerRequest.HttpServerRequest) =>
      Effect.gen(function* () {
        if (!token) return HttpServerResponse.text("not found", { status: 404 });
        if (request.headers.authorization !== `Bearer ${token}`) return HttpServerResponse.text("unauthorized", { status: 401 });
        const all = yield* requests.getByName("all").list(200);
        return yield* HttpServerResponse.json(all);
      });

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const path = new URL(request.url, "http://realtime").pathname;
        if (path === "/requests") return yield* list(request);
        if (path === "/admit") {
          if (!forwardSecret || request.headers["x-forward-secret"] !== forwardSecret) return HttpServerResponse.text("forbidden", { status: 403 });
          return yield* admit(request);
        }
        if (path === "/contact" && forwardSecret && request.headers["x-forward-secret"] === forwardSecret) {
          const h = request.headers;
          const sender = { ip: h["x-visitor-ip"] || "unknown", origin: h["x-visitor-origin"] ?? "", country: h["x-visitor-country"] ?? "", passed: true };
          return yield* contact(request, sender);
        }

        const origin = request.headers.origin ?? "";
        if (!allowed(origin)) return HttpServerResponse.text("origin not allowed", { status: 403 });
        if (path === "/ask") return yield* answer(request, origin);

        // the country Cloudflare located the connection in: the cursor's flag, and a request's origin
        const raw = yield* Cloudflare.Workers.Request;
        const country = typeof raw.cf?.country === "string" ? raw.cf.country : "";
        if (path === "/concierge") return yield* concierge(request, origin);
        const ip = request.headers["cf-connecting-ip"] ?? "unknown";
        if (path === "/contact") return yield* contact(request, { ip, origin, country, passed: false });
        if (request.headers.upgrade !== "websocket") return HttpServerResponse.text("blank-realtime", { status: 426 });

        const forwarded = request.modify({ headers: Headers.set(request.headers, "x-country", country) });
        return yield* rooms.getByName("global").fetch(forwarded);
      }),
    };
  }).pipe(Effect.provide(Ask.layer), Effect.provide(Cloudflare.Workers.CronEventSourceLive)),
) {}
