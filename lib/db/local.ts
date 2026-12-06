// The local Postgres: one Docker container (`blank-postgres`, Postgres 18, the same major version as Neon)
// on 127.0.0.1:5432, with its data in the `blank-postgres` volume. `pnpm blank db up` starts it with a
// `blank` database for `pnpm dev`; the tests make a throwaway database in it per run.
import { execFileSync } from "node:child_process";

const CONTAINER = "blank-postgres";
const IMAGE = "postgres:18-alpine";
const PASSWORD = "blank";

export const localUrl = (database: string) => `postgres://postgres:${PASSWORD}@127.0.0.1:5432/${database}`;

const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// over TCP: during the image's first-run setup a temporary server answers on the socket only, then restarts
const psql = (sql: string) => docker("exec", CONTAINER, "psql", "-h", "127.0.0.1", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", sql);

/** Start the container (creating it the first time) and wait until it takes connections. */
export function startLocal() {
  let state = "";
  try {
    state = docker("inspect", "-f", "{{.State.Running}}", CONTAINER);
  } catch {
    docker("run", "-d", "--name", CONTAINER, "-e", `POSTGRES_PASSWORD=${PASSWORD}`, "-p", "127.0.0.1:5432:5432", "-v", `${CONTAINER}:/var/lib/postgresql`, IMAGE);
  }
  if (state === "false") docker("start", CONTAINER);
  for (let i = 0; i < 100; i++) {
    try {
      psql("select 1");
      return;
    } catch {
      execFileSync("sleep", ["0.2"]);
    }
  }
  throw new Error(`${CONTAINER} didn't accept connections in 20 s: docker logs ${CONTAINER}`);
}

/** Create `name` unless it exists. */
export function createLocalDatabase(name: string) {
  if (psql(`select 1 from pg_database where datname = '${name}'`) !== "1") psql(`create database "${name}"`);
}

export function dropLocalDatabase(name: string) {
  psql(`drop database if exists "${name}" with (force)`);
}
