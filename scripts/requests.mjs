// The project requests the realtime Worker stored, newest first: `pnpm requests` (add --json for the raw list).
// Requests saved in Postgres are in `pnpm blank requests`; this goes once the Worker's are imported.
// Reads REQUESTS_TOKEN from .env.local; the worker checks it against the same token in realtime/.env.prod.
const URL_ = "https://blank-realtime.blank-account-8e0.workers.dev/requests";

const token = process.env.REQUESTS_TOKEN;
if (!token) {
  console.error("REQUESTS_TOKEN is not set in .env.local");
  process.exit(1);
}

const res = await fetch(URL_, { headers: { authorization: `Bearer ${token}` } });
if (!res.ok) {
  console.error(`GET /requests answered ${res.status}: ${await res.text()}`);
  process.exit(1);
}
const list = await res.json();

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(list, null, 2));
} else if (list.length === 0) {
  console.log("No requests yet.");
} else {
  for (const r of list) {
    console.log(`#${r.id}  ${r.at.slice(0, 16).replace("T", " ")} UTC  ${r.country}`);
    console.log(`${r.name} <${r.email}>${r.company ? `, ${r.company}` : ""}`);
    console.log(`${r.details}\n`);
  }
}
