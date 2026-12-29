import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchIcon, hostOf, iconLinks, publicLookup } from "./fetch";

test("a domain is read out of whatever was typed, and what can't be a public site is refused", () => {
  assert.equal(hostOf("lumenclinics.in"), "lumenclinics.in");
  assert.equal(hostOf("  https://www.Lumen-Clinics.in/about?x=1 "), "www.lumen-clinics.in");
  for (const bad of ["", "localhost", "127.0.0.1", "http://10.0.0.1/", "[::1]", "intranet", "a..b.com", "lumen clinics.in"]) assert.equal(hostOf(bad), null, bad);
});

test("the page's icons come best first: apple-touch-icon, then SVG, then the rest by size", () => {
  const html = `
    <link rel="icon" href="/favicon-16.png" sizes="16x16">
    <link rel="mask-icon" href="/mask.svg">
    <link rel="icon" type="image/svg+xml" href="/icon.svg">
    <link href='/touch.png' rel='apple-touch-icon' sizes='180x180'>
    <link rel="shortcut icon" href="http://insecure.example/x.ico">
    <link rel="icon" href="/favicon-32.png" sizes="32x32">`;
  const got = iconLinks(html, new URL("https://www.lumen.in/home")).map((u) => u.href);
  assert.deepEqual(got, ["https://www.lumen.in/touch.png", "https://www.lumen.in/icon.svg", "https://www.lumen.in/favicon-32.png", "https://www.lumen.in/favicon-16.png"]);
});

const resolve = (host: string) =>
  new Promise<{ err: string | null; address: unknown }>((done) => publicLookup(host, {}, (err, address) => done({ err: err?.code ?? null, address })));

test("the lookup refuses a public name that points at our own machine, before anything connects", async () => {
  // localtest.me is a public DNS name whose only address is 127.0.0.1
  assert.equal((await resolve("localtest.me")).err, "EREFUSED");
  assert.deepEqual(await fetchIcon("not a domain"), { kind: "bad-domain" });
  assert.notEqual((await fetchIcon("localtest.me")).kind, "found");
});
