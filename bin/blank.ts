// blank: the platform's control CLI. `pnpm blank <command>` runs against DATABASE_URL from .env.local (the
// local Postgres); `pnpm blank:prod <command>` runs against production's, with Vercel's env for it.
// Every listing takes --json for machine-readable output. `pnpm blank help` lists the commands.
import { inspect } from "node:util";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Effect, Layer, ManagedRuntime } from "effect";
import { authOrigins, makeAuth, whoIs } from "@/lib/auth/auth";
import { clearApp, clearPasskeys } from "@/lib/auth/security";
import { Db } from "@/lib/db/db";
import { createLocalDatabase, localUrl, startLocal } from "@/lib/db/local";
import { migrateDatabase } from "@/lib/db/migrate";
import { loadPortalProject } from "@/lib/db/portal";
import { activity, audit, authUser, client, crew, outbox, project } from "@/lib/db/schema";
import { loadInbox } from "@/lib/inbox/load";
import { setSpam } from "@/lib/inbox/write";
import { loadInvoices } from "@/lib/invoices/load";
import { nameOf } from "@/lib/invoices/record";
import { owed, stateLabel } from "@/lib/invoices/status";
import { Mailer } from "@/lib/jobs/mail";
import { redrive } from "@/lib/jobs/outbox";
import { tick } from "@/lib/jobs/tick";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { formatRupees, istDate } from "@/lib/platform/format";
import { rowMeta } from "@/lib/platform/inbox";
import { editProject } from "@/lib/projects/edit";
import { addedTo, removePerson } from "@/lib/projects/people";
import { problems, total } from "@/lib/proposals/content";
import { loadProposal } from "@/lib/proposals/load";
import { listRequests } from "@/lib/requests/save";

const HELP = `blank <command> [options]

  db up                 start the local Postgres (Docker), create the blank database, migrate it
  db migrate            apply lib/db/migrations to DATABASE_URL
  db seed [--today D]   fill an empty database with the Pipeline fixtures, dated from D (default today)

  requests [--json]     the newest 200 requests, newest first
  inbox [--json]        what needs a reply now: who has it, how long it has waited, replies that didn't send
  proposal <project> [--json]
                        a project's proposal: the draft and what it still needs, each version sent and
                        whether its email went, what was said about it, and who signed
  invoices [--project ID] [--json]
                        every invoice and credit note, newest first: what is owed, when it is due, and
                        whether its email went
  spam <request> on|off --as <crew-id>
                        take a request out of the Inbox, the Pipeline and the digest, or put it back
  outbox [--all] [--json]
                        pending and dead jobs (--all adds done ones)
  dead [--json]         dead jobs, with their last error
  redrive <id> [--dry-run]
                        send a dead job back to the outbox
  tick [--at ISO]       run one tick now (or as if it were ISO): enqueue what is due, drain the outbox

  audit [--project ID] [--json]
                        the newest 200 edits made in /admin: who, what, before and after
  crew [--json]         the crew and the email each signs in with
  crew email <id> <address>
                        set the address a crew member signs in with ("-" clears it and locks them out)
  crew reset-codes <id>
                        take the authenticator app off a crew member who lost their phone and recovery codes
  crew role <id> admin|member
                        for when no admin can sign in; otherwise it is in Settings
  crew reset-passkeys <id>
                        remove a crew member's passkeys and sign them out everywhere, for a lost or stolen device
  people <project> [--json]
                        who is on a project: its client's contact and whoever they added in /c
  people <project> remove <email> --as <crew-id>
                        take someone the contact added off the project (an activity line and an audit row)
  share <project> on|off --as <crew-id>
                        open a project to its client in /c, or close it again, as that crew member
                        (the same edit as the peek's Share with client: an activity line and an audit row)
  sign-in-link <email>  print a sign-in link instead of emailing it (BETTER_AUTH_SECRET, BETTER_AUTH_URL);
                        for agents and local testing, and only for a crew address or a client with a
                        shared project

Runs against DATABASE_URL. pnpm blank:prod <command> uses production's.`;

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const json = flag("json");
const print = (value: unknown, human: () => string) => console.log(json ? JSON.stringify(value, null, 2) : human());
const when = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "-");

function fail(message: string): never {
  console.error(`blank: ${message}`);
  process.exit(1);
}

async function main() {
  const [command, sub] = args;
  if (!command || command === "help" || flag("help")) return console.log(HELP);

  if (command === "db" && sub === "up") {
    startLocal();
    createLocalDatabase("blank");
    await migrateDatabase(localUrl("blank"));
    return console.log(`Postgres is up and migrated. In .env.local:\nDATABASE_URL=${localUrl("blank")}`);
  }

  const url = process.env.DATABASE_URL;
  if (!url) fail("DATABASE_URL is not set (pnpm blank db up prints the local one for .env.local)");
  // which database this is, on stderr so --json output stays clean
  const host = new URL(url).hostname;
  console.error(`blank: ${host === "127.0.0.1" || host === "localhost" ? "local database" : `database at ${host.split(".")[0]}`}`);
  if (command === "db" && sub === "migrate") {
    await migrateDatabase(url);
    return console.log("Migrated.");
  }

  const runtime = ManagedRuntime.make(Layer.mergeAll(Db.fromUrl(url), Mailer.layer));
  const run = <A, E>(effect: Effect.Effect<A, E, Db | Mailer>) => runtime.runPromise(effect);
  const db = await run(
    Effect.gen(function* () {
      return (yield* Db).drizzle;
    }),
  );

  /** the crew member `--as` names, for edits that record who made them */
  const editor = async () => {
    const as = option("as");
    if (!as) fail("say who is doing this: --as <crew-id> (blank crew lists them)");
    const [by] = await db.select().from(crew).where(eq(crew.id, as));
    return by ?? fail(`no crew member ${as} (blank crew lists them)`);
  };

  try {
    switch (command) {
      case "requests": {
        const list = await run(listRequests());
        return print(list, () =>
          list.length === 0
            ? "No requests yet."
            : list
                .map((r) => `#${r.id}  ${when(r.at)}  ${r.country}  ${r.mailedAt ? "mailed" : "not mailed"}  → ${r.projectId}\n${r.name} <${r.email}>${r.company ? `, ${r.company}` : ""}\n${r.details}\n`)
                .join("\n"),
        );
      }

      case "inbox": {
        const data = await run(loadInbox(new Date()));
        const items = data.items.filter((i) => !i.answered && !i.spam);
        const owner = (id: string | null) => data.crew.find((c) => c.id === id)?.name ?? "nobody";
        return print(items, () =>
          items.length === 0
            ? "Nothing to answer."
            : items.map((i) => `${(i.stored?.requestId ? `#${i.stored.requestId}` : "-").padEnd(4)}  ${rowMeta(i, data.nowIso).padEnd(8)}  ${owner(i.ownerId).padEnd(9)} ${i.title}: ${i.line}`).join("\n"),
        );
      }

      case "proposal": {
        if (!sub) fail("which project: blank proposal <project>");
        const found = await run(loadPortalProject(sub, { kind: "crew" }));
        const record = found && (await run(loadProposal(sub)));
        if (!found) fail(`no project ${sub}`);
        if (!record) return print(null, () => `${sub} has no proposal yet.`);
        const { draft, versions, signed } = record;
        const missing = draft ? problems(draft, found.todayIso) : [];
        return print({ ...record, moment: found.proposal?.moment ?? null, untilIso: found.proposal?.untilIso ?? null, problems: missing, said: found.said }, () =>
          [
            `${record.number}  ${found.name}${found.proposal ? `, ${found.proposal.moment}, valid until ${found.proposal.untilIso}` : ""}`,
            ...versions.map((v) => `v${v.version}  ${when(new Date(v.sentAtIso))}  ${formatRupees(total(v.content))}  by ${v.by.name}, email ${v.email}`),
            ...(draft ? [`v${(versions.at(-1)?.version ?? 0) + 1}  draft, ${formatRupees(total(draft))}${missing.length ? `. Still to do: ${missing.map((p) => p.text).join("; ")}` : ", ready to send"}`] : []),
            ...found.said.map((m) => `${m.name}${m.anchor ? ` on ${m.anchor}` : ""}: ${m.body}`),
            ...(signed ? [`Signed ${signed.dayIso} by ${signed.signerName} for ${signed.company}: v${signed.version}, ${formatRupees(signed.pricePaise)}${signed.plan === "monthly" ? " a month" : ""}`] : []),
          ].join("\n"),
        );
      }

      case "invoices": {
        const id = option("project");
        const list = (await run(loadInvoices())).filter((i) => !id || i.project.id === id);
        return print(list, () =>
          list.length === 0
            ? "No invoices yet."
            : list
                .map((i) => {
                  const state = i.kind === "credit" ? `against ${i.against?.number}` : `${stateLabel[i.state].toLowerCase()}${i.dueIso ? `, ${formatRupees(owed(i))} owed, due ${i.dueIso}` : ""}`;
                  return `#${i.id}  ${nameOf(i).padEnd(13)}  ${formatRupees(i.totalPaise).padEnd(12)} ${i.project.id}: ${i.title}. ${state}${i.email ? `, email ${i.email}` : ""}`;
                })
                .join("\n"),
        );
      }

      case "spam": {
        const [, id, state] = args;
        if (!Number.isInteger(Number(id)) || (state !== "on" && state !== "off")) fail("spam <request> on|off --as <crew-id>: the request's number from `blank requests`");
        await run(setSpam({ requestId: Number(id), spam: state === "on", by: await editor() }));
        return console.log(state === "on" ? `Request #${id} is spam.` : `Request #${id} is back.`);
      }

      case "outbox":
      case "dead": {
        const where = command === "dead" ? isNotNull(outbox.deadAt) : flag("all") ? undefined : isNull(outbox.doneAt);
        const jobs = await db.select().from(outbox).where(where).orderBy(desc(outbox.id)).limit(200);
        return print(jobs, () =>
          jobs.length === 0
            ? command === "dead"
              ? "No dead jobs."
              : "The outbox is empty."
            : jobs
                .map((j) => {
                  const state = j.deadAt ? `dead ${when(j.deadAt)}` : j.doneAt ? `done ${when(j.doneAt)}` : `due ${when(j.runAfter)}`;
                  return `#${j.id}  ${j.key}  ${state}  attempts ${j.attempts}${j.lastError ? `\n    ${j.lastError}` : ""}`;
                })
                .join("\n"),
        );
      }

      case "redrive": {
        const id = Number(sub);
        if (!Number.isInteger(id)) fail("redrive <id>: the job's number from `blank dead`");
        const [job] = await db.select({ id: outbox.id }).from(outbox).where(and(eq(outbox.id, id), isNotNull(outbox.deadAt)));
        if (flag("dry-run")) return console.log(job ? `Would send job #${id} back to the outbox.` : `Job #${id} is not dead.`);
        const done = await run(redrive(id));
        if (!done) fail(`job #${id} is not dead (blank dead lists the dead ones)`);
        return console.log(`Job #${id} is back in the outbox; the next tick runs it, or run 'tick' now.`);
      }

      case "tick": {
        const at = option("at");
        const result = await run(tick(at ? new Date(at) : undefined));
        return print(result, () => `Done ${result.done}, retried ${result.retried}, dead ${result.dead}.${result.checks ? ` Checks not saved: ${result.checks}.` : ""}`);
      }

      case "audit": {
        const id = option("project");
        const rows = await db
          .select({ id: audit.id, at: audit.at, crew: crew.name, project: audit.projectId, action: audit.action, before: audit.before, after: audit.after })
          .from(audit)
          .innerJoin(crew, eq(crew.id, audit.crewId))
          .where(id ? eq(audit.projectId, id) : undefined)
          .orderBy(desc(audit.id))
          .limit(200);
        return print(rows, () => {
          if (rows.length === 0) return "No edits yet.";
          const changed = (r: (typeof rows)[number]) =>
            Object.keys(r.after)
              .filter((k) => JSON.stringify(r.before[k]) !== JSON.stringify(r.after[k]))
              .map((k) => `${k} ${JSON.stringify(r.before[k])} -> ${JSON.stringify(r.after[k])}`)
              .join(", ");
          return rows.map((r) => `#${r.id}  ${when(r.at)}  ${r.crew.padEnd(9)} ${r.project ?? (r.after.crewId ? `person ${String(r.after.crewId)}` : "-")}  ${r.action}: ${changed(r)}`).join("\n");
        });
      }

      case "crew": {
        if (sub === "email") {
          const [, , id, address] = args;
          if (!id || !address) fail("crew email <id> <address>: an id from `blank crew`, and an address or - to clear it");
          const email = address === "-" ? null : address.trim().toLowerCase();
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(`${address} isn't an email address`);
          const [row] = await db.update(crew).set({ email }).where(and(eq(crew.id, id), isNull(crew.removedAt))).returning({ id: crew.id });
          if (!row) fail(`no crew member ${id} (blank crew lists them)`);
          return console.log(email ? `${id} signs in with ${email}.` : `${id} has no address now and can't sign in.`);
        }
        if (sub === "role") {
          const [, , id, role] = args;
          if (!id || (role !== "admin" && role !== "member")) fail("crew role <id> admin|member: an id from `blank crew`");
          const [row] = await db.update(crew).set({ role }).where(and(eq(crew.id, id), isNull(crew.removedAt))).returning({ id: crew.id });
          if (!row) fail(`no crew member ${id} (blank crew lists them)`);
          return console.log(`${id} is ${role === "admin" ? "an admin" : "a member"} now.`);
        }
        if (sub === "reset-passkeys") {
          const [, , id] = args;
          const [row] = id ? await db.select({ user: authUser.id }).from(crew).innerJoin(authUser, eq(sql`lower(${authUser.email})`, sql`lower(${crew.email})`)).where(eq(crew.id, id)) : [];
          if (!row) fail("crew reset-passkeys <id>: the id of a crew member who has signed in (blank crew lists them)");
          const gone = await clearPasskeys(db, row.user);
          return console.log(`${id}: ${gone} passkey${gone === 1 ? "" : "s"} removed, and signed out everywhere.`);
        }
        if (sub === "reset-codes") {
          const [, , id] = args;
          const [row] = id ? await db.select({ user: authUser.id, on: authUser.twoFactorEnabled }).from(crew).innerJoin(authUser, eq(sql`lower(${authUser.email})`, sql`lower(${crew.email})`)).where(eq(crew.id, id)) : [];
          if (!row) fail("crew reset-codes <id>: the id of a crew member who has signed in (blank crew lists them)");
          await clearApp(db, row.user);
          return console.log(row.on ? `${id} signs in without a code now, until they turn it on again.` : `${id} had no authenticator app on.`);
        }
        if (sub && !sub.startsWith("--")) fail(`unknown: crew ${sub}`);
        const rows = await db.select().from(crew).orderBy(asc(crew.id));
        return print(rows, () => rows.map((c) => `${c.id.padEnd(10)} ${c.initials}  ${c.name.padEnd(10)} ${(c.removedAt ? "removed" : c.role).padEnd(8)} ${c.email ?? "no address, can't sign in"}`).join("\n"));
      }

      case "people": {
        const [, id, act, email] = args;
        if (!id) fail("people <project> [remove <email> --as <crew-id>]");
        if (act === "remove") {
          if (!email) fail("people <project> remove <email> --as <crew-id>");
          await run(removePerson({ projectId: id, email, by: { kind: "crew", editor: await editor() } }));
          return console.log(`${email} is off ${id}; they can't sign in to it from their next request.`);
        }
        const [c] = await db.select({ name: client.contactName, email: client.contactEmail }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(eq(project.id, id));
        if (!c) fail(`no project ${id}`);
        const added = await addedTo(db, id);
        const rows = [{ name: c.name, email: c.email, role: "contact" }, ...added.map((a) => ({ name: a.name, email: a.email, role: `added ${a.addedAt.toISOString().slice(0, 10)} by ${a.addedBy}` }))];
        return print(rows, () => rows.map((r) => `${r.name.padEnd(24)} ${(r.email ?? "no address").padEnd(32)} ${r.role}`).join("\n"));
      }

      case "share": {
        const [, id, state] = args;
        if (!id || (state !== "on" && state !== "off")) fail("share <project> on|off --as <crew-id>");
        const by = await editor();
        const [p] = await db.select({ rev: project.rev }).from(project).where(eq(project.id, id));
        if (!p) fail(`no project ${id}`);
        await run(editProject({ projectId: id, rev: p.rev, change: { kind: state === "on" ? "share" : "unshare" }, by }));
        return console.log(state === "on" ? `${id} is shared with its client in /c.` : `${id} is crew-only again.`);
      }

      case "sign-in-link": {
        const email = sub;
        if (!email) fail("sign-in-link <email>");
        const secret = process.env.BETTER_AUTH_SECRET;
        if (!secret) fail("BETTER_AUTH_SECRET is not set");
        const who = await whoIs(db, email);
        if (!who) fail(`${email} isn't on the crew or a client with a shared project (blank crew, blank share)`);
        let link: string | undefined;
        const auth = makeAuth({ db, secret, ...authOrigins(), log: () => {}, sendCode: async () => {}, sendLink: async (_to, url) => void (link = url) });
        await auth.api.signInMagicLink({ body: { email, callbackURL: who.kind === "crew" ? "/admin" : "/c" }, headers: new Headers() });
        if (!link) fail(`no link came back for ${email}`);
        return console.log(link);
      }

      case "db": {
        if (sub !== "seed") fail(`unknown: db ${sub ?? ""}`);
        const [any] = await db.select({ id: project.id }).from(project).limit(1);
        if (any) fail("the database already has projects; seed only fills an empty one");
        const today = option("today") ?? istDate(new Date());
        const fixture = pipelineFixture(today);
        const at = (iso: string) => new Date(`${iso}T10:00:00+05:30`);
        await db.transaction(async (tx) => {
          for (const r of fixture.rows) {
            await tx.insert(client).values({ id: r.clientId, name: r.name, contactName: r.contact.name, contactRole: r.contact.role, createdAt: at(r.createdIso) }).onConflictDoNothing();
            await tx.insert(project).values({
              id: r.id,
              clientId: r.clientId,
              name: r.name,
              summary: r.summary,
              description: r.description,
              ownerId: r.ownerId,
              ball: r.ball,
              waitingSince: r.ball === "client" ? new Date() : null,
              sourceLabel: r.source.label,
              referrer: r.source.referrer,
              valuePaise: r.valuePaise,
              dueOn: r.dueIso,
              createdAt: at(r.createdIso),
              closedAt: r.step === "closed" ? at(r.activityIso) : null,
              pausedAt: r.step === "paused" ? at(r.activityIso) : null,
            });
            for (const a of r.activity) await tx.insert(activity).values({ projectId: r.id, initials: a.initials, text: a.text, quote: a.quote, at: at(a.whenIso) });
          }
        });
        return console.log(
          `Seeded ${fixture.rows.length} projects dated from ${today}. They all start at Request: write a proposal on the Client page to move one along. Work in progress isn't stored yet.`,
        );
      }

      default:
        fail(`unknown command: ${command}\n\n${HELP}`);
    }
  } finally {
    await runtime.dispose();
  }
}

// an Effect error (DbError, MailFailed) keeps its detail in `cause`, not in `message`
main().catch((error: unknown) => fail(error instanceof Error && error.message ? error.message : inspect(error, { depth: 4 })));

