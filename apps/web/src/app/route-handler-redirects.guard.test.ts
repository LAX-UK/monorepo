import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Behind the platform proxy a route handler's `request.url` and `request.nextUrl` carry the
 * container's internal address (0.0.0.0:3000). A redirect target built on them sends visitors to a
 * dead page, so a handler must not use the request URL as the base of a URL it redirects to. Use
 * `relativeSeeOther` (lib/http/relative-redirect) for same-site redirects, or
 * `resolvePublicOriginUrl` for an absolute public address. Reading the query string from the
 * request URL is fine.
 */
const APP_DIR = __dirname;

/** Handlers allowed to use the request URL as a base, with the reason. */
const ALLOWED: Record<string, string> = {};

const REQUEST_URL_AS_BASE =
  /new URL\([^)]*,\s*(?:req|request)\.(?:url|nextUrl)\b|(?:req|request)\.nextUrl\.clone\(/;

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(path);
    return /^route\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("route handler redirects", () => {
  it("never build a URL on the request URL, which is internal behind the proxy", () => {
    const offenders = routeFiles(APP_DIR)
      .map((file) => file.slice(APP_DIR.length + 1))
      .filter((file) => !(file in ALLOWED))
      .filter((file) =>
        REQUEST_URL_AS_BASE.test(withoutComments(readFileSync(join(APP_DIR, file), "utf8"))),
      );
    expect(offenders).toEqual([]);
  });

  it("recognises the pattern it guards against", () => {
    expect(REQUEST_URL_AS_BASE.test('const url = new URL("/", req.url);')).toBe(true);
    expect(REQUEST_URL_AS_BASE.test("const u = req.nextUrl.clone();")).toBe(true);
    expect(REQUEST_URL_AS_BASE.test("const p = new URL(request.url).searchParams;")).toBe(false);
  });
});
