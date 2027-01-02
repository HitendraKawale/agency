"use server";

// The press on /request/<token>: add the request to one of their projects, or name it. No sign-in: the token is the
// permission (lib/requests/link.ts), and lib/requests/choose.ts checks it again with everything else. A refusal comes back
// in words for the page, since they are the client's to read.
import { Effect, Schema } from "effect";
import { addRequestTo, nameRequest } from "@/lib/requests/choose";
import { addToRequest } from "@/lib/requests/follow";
import { hasDatabase, run } from "@/lib/server/runtime";

export type Chose = { ok: true; to: string; owner: string | null } | { ok: true; named: string } | { ok: false; message: string };

const FAILED = "That didn't go through. Try again in a minute.";
const Add = Schema.Struct({ token: Schema.String.check(Schema.isMaxLength(600)), projectId: Schema.String.check(Schema.isMaxLength(200)) });
const Name = Schema.Struct({ token: Schema.String.check(Schema.isMaxLength(600)), name: Schema.String.check(Schema.isMaxLength(200)) });

/** A write's result as the page reads it. */
const answer = <A, R>(write: Effect.Effect<A, { _tag: string; reason?: string }, R>, ok: (a: A) => Chose) =>
  write.pipe(
    Effect.map(ok),
    Effect.catch((e: { _tag: string; reason?: string; cause?: unknown }) =>
      e._tag === "EditRefused" && e.reason ? Effect.succeed<Chose>({ ok: false, message: e.reason }) : Effect.logError("request choice failed", e.cause ?? e).pipe(Effect.as<Chose>({ ok: false, message: FAILED })),
    ),
  );

// Nothing is revalidated: that would draw this page again with the link spent, over the line that says it is done. The
// crew's pages read the database on every request, so they need no telling.
export async function addAction(input: unknown): Promise<Chose> {
  const decoded = Schema.decodeUnknownExit(Add)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return { ok: false, message: FAILED };
  return run(answer(addRequestTo(decoded.value), (d) => ({ ok: true, to: d.to, owner: d.owner })));
}

export async function nameAction(input: unknown): Promise<Chose> {
  const decoded = Schema.decodeUnknownExit(Name)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return { ok: false, message: FAILED };
  return run(answer(nameRequest(decoded.value), (d) => ({ ok: true, named: d.name })));
}

const More = Schema.Struct({ token: Schema.String.check(Schema.isMaxLength(600)), body: Schema.String.check(Schema.isMaxLength(4000)) });

/** More for a request, or the answer to what we asked, from its own page (lib/requests/follow.ts). */
export async function addMoreAction(input: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  const decoded = Schema.decodeUnknownExit(More)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return { ok: false, message: FAILED };
  return run(
    addToRequest(decoded.value).pipe(
      Effect.as({ ok: true as const }),
      Effect.catch((e) => (e._tag === "EditRefused" ? Effect.succeed({ ok: false as const, message: e.reason }) : Effect.logError("adding to a request failed", e).pipe(Effect.as({ ok: false as const, message: FAILED })))),
    ),
  );
}
