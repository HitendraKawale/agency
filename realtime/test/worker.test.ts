// The realtime Worker on the real runtime: `alchemy dev` runs test/stack.ts on the local workerd, from an
// empty temporary folder, and these tests talk to it over HTTP like the site does. The site's tick
// endpoint is a server the tests run themselves (TICK_URL), and the cron is fired through workerd's
// cron route.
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
    env: { ...process.env, ORIGINS: ORIGIN, CONTACT_FORWARD_SECRET: "", TICK_URL: "", TICK_SECRET: "", ...env },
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

let ipCount = 0;
/** A Concierge line for a visit, from `origin`, from a fresh IP unless one is given. */
const line = (origin = ORIGIN, ip = `10.0.0.${++ipCount}`) =>
  fetch(`${WORKER}/concierge`, {
    method: "POST",
    headers: { origin, "cf-connecting-ip": ip },
    body: JSON.stringify({ visit: "visit-line-0001", moment: "email", answers: {} }),
  });
const minute = () => fetch(`${WORKER}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent("* * * * *")}`);
/** The site's /api/contact asking before it saves a request in Postgres. */
const admit = (visit: string, secret: string, ip = `10.2.0.${++ipCount}`) =>
  fetch(`${WORKER}/admit`, { method: "POST", headers: { "x-forward-secret": secret, "x-visitor-ip": ip }, body: JSON.stringify({ visit }) });

describe("the Worker", () => {
  /** The x-tick-signature of each tick the Worker posted to the site. */
  const ticks: string[] = [];
  let site: Server;
  let stop: () => Promise<void>;

  before(async () => {
    site = createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        if (req.url === "/tick") ticks.push(String(req.headers["x-tick-signature"]));
        res.writeHead(200, { "content-type": "application/json" }).end("{}");
      });
    });
    await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
    const address = site.address();
    const port = typeof address === "object" && address ? address.port : 0;
    stop = await startWorker({ CONTACT_FORWARD_SECRET: FORWARD, TICK_URL: `http://127.0.0.1:${port}/tick`, TICK_SECRET: TICK });
  });
  after(async () => {
    await stop?.();
    site?.close();
  });

  test("only our own pages may ask the Concierge", async () => {
    assert.equal((await line("https://evil.test")).status, 403);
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
