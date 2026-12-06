// The realtime Worker on the real runtime: `alchemy dev` runs test/stack.ts on the local workerd, from an
// empty temporary folder, and these tests talk to it over HTTP like the site does. Resend is a server
// the tests run themselves (RESEND_URL), and the digest is fired through workerd's cron route.
//
// Needs port 8787 free (the Worker's dev port), so stop `pnpm realtime:dev` first. Run: `pnpm test` in
// realtime/, or `pnpm realtime:test` at the root.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const ALCHEMY = join(ROOT, "node_modules/.bin/alchemy");
const STACK = join(ROOT, "test/stack.ts");
const WORKER = "http://localhost:8787";
const ORIGIN = "http://site.test";
const TOKEN = "test-token";
const FORWARD = "test-forward-secret";
const TICK = "test-tick-secret";

const portTaken = () =>
  new Promise<boolean>((resolve) => {
    const socket = createConnection({ port: 8787, host: "localhost" });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });

/** Run the Worker with `env` until `stop`. Every run gets its own empty state. */
async function startWorker(env: Record<string, string>) {
  if (await portTaken()) throw new Error("port 8787 is in use: stop `pnpm realtime:dev` (or the last test run) and try again");
  const dir = await mkdtemp(join(tmpdir(), "blank-realtime-test-"));
  const child: ChildProcess = spawn(ALCHEMY, ["dev", STACK, "--stage", "test", "--no-input"], {
    cwd: dir,
    // set every key the Worker reads, so the developer's shell can't change what is tested
    env: { ...process.env, ORIGINS: ORIGIN, REQUESTS_TOKEN: TOKEN, RESEND_API_KEY: "", RESEND_URL: "", CONTACT_FORWARD_SECRET: "", TICK_URL: "", TICK_SECRET: "", ...env },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the Worker didn't start in 90 s:\n${log}`)), 90_000);
    const read = (chunk: Buffer) => {
      log += chunk.toString();
      if (log.includes("ready at")) (clearTimeout(timer), resolve());
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    child.once("exit", (code) => (clearTimeout(timer), reject(new Error(`alchemy dev exited (${code}):\n${log}`))));
  });
  return async () => {
    const exited = new Promise((resolve) => child.once("exit", resolve));
    if (child.pid) process.kill(-child.pid, "SIGTERM"); // the whole group: alchemy and the workerd it started
    await exited;
    while (await portTaken()) await new Promise((r) => setTimeout(r, 100));
    await rm(dir, { recursive: true, force: true });
  };
}

type Answers = { name?: string; email?: string; company?: string; details?: string; website?: string; visit?: string };
let ipCount = 0;
/** A fresh IP per call unless one is given, so the per-IP bucket only matters where a test wants it to. */
const send = (body: Answers, ip = `10.0.0.${++ipCount}`, origin = ORIGIN) =>
  fetch(`${WORKER}/contact`, { method: "POST", headers: { origin, "cf-connecting-ip": ip }, body: JSON.stringify(body) });
const request = (details: string, visit = `visit-${details.replace(/\W/g, "")}-0000`): Answers => ({
  visit,
  name: "Sam",
  email: "sam@acme.com",
  company: "Acme",
  details,
  website: "",
});
type Saved = { id: number; details: string; mailed: string | null };
const saved = async (): Promise<Saved[]> => (await fetch(`${WORKER}/requests`, { headers: { authorization: `Bearer ${TOKEN}` } })).json();
/** The site's /api/contact passing a request on after BotID: no Origin, the visitor in x-visitor-*. */
const forward = (body: Answers, secret: string, ip = `10.1.0.${++ipCount}`) =>
  fetch(`${WORKER}/contact`, {
    method: "POST",
    headers: { "x-forward-secret": secret, "x-visitor-ip": ip, "x-visitor-country": "IN", "x-visitor-origin": "https://blankinterfaces.com" },
    body: JSON.stringify(body),
  });
const digest = () => fetch(`${WORKER}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent("30 3 * * *")}`);
const minute = () => fetch(`${WORKER}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent("* * * * *")}`);
/** The site's /api/contact asking before it saves a request in Postgres. */
const admit = (visit: string, secret: string, ip = `10.2.0.${++ipCount}`) =>
  fetch(`${WORKER}/admit`, { method: "POST", headers: { "x-forward-secret": secret, "x-visitor-ip": ip }, body: JSON.stringify({ visit }) });

describe("the Worker", () => {
  /** What the fake Resend answers next, in order; then 200. And what it was sent. */
  const answers: number[] = [];
  const sent: { subject: string; text: string }[] = [];
  /** The x-tick-signature of each tick the Worker posted to the site. */
  const ticks: string[] = [];
  let resend: Server;
  let stop: () => Promise<void>;

  before(async () => {
    resend = createServer((req, res) => {
      let body = "";
      req.on("data", (c: Buffer) => (body += c.toString()));
      req.on("end", () => {
        if (req.url === "/tick") {
          ticks.push(String(req.headers["x-tick-signature"]));
          return res.writeHead(200).end("{}");
        }
        const status = answers.shift() ?? 200;
        if (status === 200) sent.push(JSON.parse(body) as { subject: string; text: string });
        else sent.push({ subject: `refused ${status}`, text: "" });
        res.writeHead(status, { "content-type": "application/json" }).end("{}");
      });
    });
    await new Promise<void>((resolve) => resend.listen(0, "127.0.0.1", resolve));
    const address = resend.address();
    const port = typeof address === "object" && address ? address.port : 0;
    stop = await startWorker({
      RESEND_API_KEY: "re_test",
      RESEND_URL: `http://127.0.0.1:${port}`,
      CONTACT_FORWARD_SECRET: FORWARD,
      TICK_URL: `http://127.0.0.1:${port}/tick`,
      TICK_SECRET: TICK,
    });
  });
  after(async () => {
    await stop?.();
    resend?.close();
  });

  test("only our own pages may send", async () => {
    assert.equal((await send(request("from elsewhere"), undefined, "https://evil.test")).status, 403);
  });

  test("a request without a name, a real email or details is refused", async () => {
    assert.equal((await send({ ...request("no name"), name: "" })).status, 400);
    assert.equal((await send({ ...request("bad email"), email: "sam@" })).status, 400);
    assert.equal((await send({ ...request(""), details: "" })).status, 400);
  });

  test("the honeypot answers 200 and saves nothing", async () => {
    assert.equal((await send({ ...request("a bot"), website: "https://spam.test" })).status, 200);
    assert.ok(!(await saved()).some((r) => r.details === "a bot"));
  });

  test("a double tap saves one request; a different one from the same visit is still saved", async () => {
    const twice = request("a booking site", "visit-double-tap-1");
    assert.equal((await send(twice)).status, 200);
    assert.equal((await send(twice)).status, 200);
    assert.equal((await send({ ...twice, details: "and a second site" })).status, 200);
    const mine = (await saved()).filter((r) => r.details === "a booking site" || r.details === "and a second site");
    assert.equal(mine.length, 2);
  });

  test("/requests needs the token", async () => {
    assert.equal((await fetch(`${WORKER}/requests`)).status, 401);
    assert.equal((await fetch(`${WORKER}/requests`, { headers: { authorization: "Bearer wrong" } })).status, 401);
  });

  test("one IP gets 3 sends, then 429", async () => {
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await send(request(`limit ${i}`), "10.9.9.9")).status);
    assert.deepEqual(codes, [200, 200, 200, 429]);
  });

  test("a request the site passes on with the secret is saved with the visitor's origin and country", async () => {
    assert.equal((await forward(request("passed by botid"), FORWARD)).status, 200);
    const mine = (await saved()).find((r) => r.details === "passed by botid") as (Saved & { origin: string; country: string }) | undefined;
    assert.equal(mine?.origin, "https://blankinterfaces.com");
    assert.equal(mine?.country, "IN");
  });

  test("a wrong secret is treated as a stranger: no Origin, so 403", async () => {
    assert.equal((await forward(request("wrong secret"), "guess")).status, 403);
  });

  test("passed-on requests are still limited per visitor IP", async () => {
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await forward(request(`forwarded limit ${i}`), FORWARD, "10.8.8.8")).status);
    assert.deepEqual(codes, [200, 200, 200, 429]);
  });

  test("a digest Resend refuses leaves the requests for the next one", async () => {
    answers.push(400);
    await digest();
    assert.equal(sent.length, 1, "a 400 is not tried again");
    assert.ok((await saved()).every((r) => r.mailed === null));
  });

  test("a digest that fails once is tried again, then marks what it sent", async () => {
    const waiting = (await saved()).length;
    answers.push(503);
    await digest();
    assert.equal(sent.length, 3, "the 503, then the retry");
    const mail = sent.at(-1);
    assert.equal(mail?.subject.startsWith(`${waiting} project requests`), true, mail?.subject);
    assert.ok((await saved()).every((r) => r.mailed !== null));
  });

  test("a digest with nothing new sends nothing", async () => {
    await digest();
    assert.equal(sent.length, 3);
  });

  test("/admit needs the secret, gives a known visit's lines, and charges the visitor's IP", async () => {
    assert.equal((await admit("visit-admit-0001", "guess")).status, 403);
    const first = await admit("visit-admit-0001", FORWARD, "10.7.7.7");
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { lines: {} });
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await admit(`visit-admit-000${i + 2}`, FORWARD, "10.7.7.7")).status);
    assert.deepEqual(codes, [200, 200, 429]);
  });

  test("the minute cron posts a tick the site can verify", async () => {
    await minute();
    const header = ticks.at(-1) ?? "";
    const [, t = "", v1 = ""] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header) ?? [];
    assert.ok(t, header);
    assert.equal(v1, createHmac("sha256", TICK).update(t).digest("hex"));
  });
});
