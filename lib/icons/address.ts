// Whether an IP address is one on the public internet. lib/icons/fetch.ts asks before it connects to a site a client
// typed, so a domain that resolves to 127.0.0.1, the cloud's metadata address or a private network can't make our
// server fetch from inside. Pure, so it is tested on its own (address.test.ts).
import { isIP } from "node:net";

const v4 = (ip: string): number[] | null => {
  const parts = ip.split(".").map(Number);
  return parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? parts : null;
};

/** Ranges no site we fetch from should be in: this network, private, carrier NAT, loopback, link-local, test and benchmark nets, multicast and above. */
function publicV4([a = 0, b = 0, c = 0]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

/** The address's 8 groups of 16 bits, with `::` and a trailing IPv4 part written out; null when it isn't IPv6. */
function groups(ip: string): number[] | null {
  let text = ip.toLowerCase().split("%")[0] ?? "";
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text)?.[1];
  if (tail) {
    const four = v4(tail);
    if (!four) return null;
    text = `${text.slice(0, -tail.length)}${((four[0]! << 8) | four[1]!).toString(16)}:${((four[2]! << 8) | four[3]!).toString(16)}`;
  }
  const [head = "", rest] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = rest === undefined ? [] : rest ? rest.split(":") : [];
  const missing = 8 - left.length - right.length;
  if (rest === undefined ? left.length !== 8 : missing < 1) return null;
  const all = [...left, ...Array<string>(rest === undefined ? 0 : missing).fill("0"), ...right].map((g) => parseInt(g, 16));
  return all.length === 8 && all.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? all : null;
}

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip.split("%")[0] ?? "");
  if (family === 4) {
    const parts = v4(ip);
    return parts !== null && publicV4(parts);
  }
  if (family !== 6) return false;
  const g = groups(ip);
  if (!g) return false;
  const [g0 = 0, g1 = 0, , , , g5 = 0, g6 = 0, g7 = 0] = g;
  // ::ffff:a.b.c.d and 64:ff9b::a.b.c.d carry an IPv4 address: judge that one
  if (g.slice(0, 5).every((x) => x === 0) && g5 === 0xffff) return publicV4([g6 >> 8, g6 & 255, g7 >> 8, g7 & 255]);
  if (g0 === 0x64 && g1 === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return publicV4([g6 >> 8, g6 & 255, g7 >> 8, g7 & 255]);
  // unspecified, loopback, unique local, link-local, documentation, multicast; global unicast is 2000::/3
  if (g.every((x) => x === 0) || (g.slice(0, 7).every((x) => x === 0) && g7 === 1)) return false;
  if ((g0 & 0xfe00) === 0xfc00 || (g0 & 0xffc0) === 0xfe80 || g0 >= 0xff00) return false;
  if (g0 === 0x2001 && g1 === 0x0db8) return false;
  return (g0 & 0xe000) === 0x2000;
}
