#!/usr/bin/env node
/**
 * Serves the fixture pictures over HTTPS on FIXTURE_PORT, for the home Lighthouse job only.
 * Usage: node fixture-server.mjs <key.pem> <cert.pem>. Only the five fixture paths are served;
 * anything else is a 404. Each request is logged, so the job log shows the pictures were fetched.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import { join } from "node:path";
import { FIXTURE_DIR, FIXTURE_PATHS, FIXTURE_PORT } from "./fixtures.mjs";

/** The response for one request path: the fixture's bytes, or null for anything else. */
export function fixtureFor(pathname, read = readFileSync) {
  if (!FIXTURE_PATHS.includes(pathname)) return null;
  return read(join(FIXTURE_DIR, pathname.split("/").at(-1)));
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const [keyPath, certPath] = process.argv.slice(2);
  if (!keyPath || !certPath) {
    console.error("usage: fixture-server.mjs <key.pem> <cert.pem>");
    process.exit(2);
  }
  const server = createServer(
    { key: readFileSync(keyPath), cert: readFileSync(certPath) },
    (req, res) => {
      const pathname = new URL(req.url ?? "/", "https://fixture.invalid").pathname;
      const body = fixtureFor(pathname);
      console.log(`${new Date().toISOString()} ${req.method} ${pathname} ${body ? 200 : 404}`);
      if (!body) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        "content-type": "image/jpeg",
        "content-length": body.length,
        "cache-control": "public, max-age=31536000, immutable",
      });
      res.end(req.method === "HEAD" ? undefined : body);
    },
  );
  server.listen(FIXTURE_PORT, "127.0.0.1", () => {
    console.log(`Fixture pictures on https://127.0.0.1:${FIXTURE_PORT}`);
  });
}
