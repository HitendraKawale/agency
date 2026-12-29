import assert from "node:assert/strict";
import { test } from "node:test";
import { isPublicAddress } from "./address";

test("public addresses pass", () => {
  for (const ip of ["93.184.216.34", "1.1.1.1", "2606:4700:4700::1111", "2a00:1450:4009:81f::200e"]) assert.equal(isPublicAddress(ip), true, ip);
});

test("our own machine, private networks and the cloud's metadata address are refused", () => {
  for (const ip of [
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",
    "fd00::1",
    "fc00::1",
    "ff02::1",
    "2001:db8::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:7f00:1",
    "64:ff9b::10.0.0.1",
  ])
    assert.equal(isPublicAddress(ip), false, ip);
});

test("what isn't an address is refused", () => {
  for (const ip of ["", "localhost", "example.com", "1.2.3", "999.1.1.1", "::g"]) assert.equal(isPublicAddress(ip), false, ip);
});
