import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const compose = readFileSync(join(root, "docker-compose.prod.yml"), "utf8");
const nginx = readFileSync(join(root, "nginx/nginx.conf"), "utf8");

/** `a.b.c.d/n` as [network, prefix length], network as a 32-bit number. */
function parseCidr(cidr) {
  const [address, bits] = cidr.split("/");
  const network = address.split(".").reduce((acc, part) => acc * 256 + Number(part), 0);
  return [network, Number(bits)];
}

function cidrContains(outer, inner) {
  const [outerNet, outerBits] = parseCidr(outer);
  const [innerNet, innerBits] = parseCidr(inner);
  if (innerBits < outerBits) return false;
  const size = 2 ** (32 - outerBits);
  return Math.floor(innerNet / size) === Math.floor(outerNet / size);
}

test("the compose network has a fixed subnet", () => {
  assert.match(compose, /^networks:\n {2}default:\n {4}ipam:\n {6}config:\n {8}- subnet: \S+$/m);
});

test("the API trusts exactly the compose subnet that web and nginx send from", () => {
  const subnet = compose.match(/- subnet: (\S+)/)?.[1];
  const trusted = compose.match(/^\s+API_TRUSTED_PROXY_CIDRS: (\S+)$/m)?.[1];
  assert.ok(subnet, "compose declares a subnet");
  assert.ok(trusted, "the api service sets API_TRUSTED_PROXY_CIDRS");
  assert.ok(cidrContains(trusted, subnet), `${trusted} must cover ${subnet}`);
  assert.ok(cidrContains(subnet, trusted), `${trusted} must not be wider than ${subnet}`);
});

test("every nginx upstream gets the visitor address from the TCP peer, not the client", () => {
  const proxied = nginx.split("\n").filter((line) => /^\s+proxy_pass /.test(line)).length;
  const peerSet = nginx.match(/proxy_set_header DO-Connecting-IP \$remote_addr;/g) ?? [];
  const cfCleared = nginx.match(/proxy_set_header CF-Connecting-IP "";/g) ?? [];
  assert.ok(proxied > 0);
  assert.equal(peerSet.length, proxied);
  assert.equal(cfCleared.length, proxied);
});
