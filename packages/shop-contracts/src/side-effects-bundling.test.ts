import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

type Webpack = (
  config: Record<string, unknown>,
  cb: (err: Error | null, stats?: { hasErrors(): boolean; toString(): string }) => void,
) => void;

/**
 * Regression guard: a production webpack build (sideEffects + usedExports, as in Next) must
 * keep TypeBox format registration. `sideEffects` once marked dist/index.js side-effect-free,
 * so the barrel's `import "./contract-formats.js"` was dropped and Value.Check failed with
 * "Unknown format".
 */
describe("bundled shop-contracts keeps TypeBox format registration", () => {
  let bundled: {
    uuid: boolean;
    dateTime: boolean;
    email: boolean;
    date: boolean;
    validDateTime: boolean;
    invalidDateTime: boolean;
  };

  beforeAll(async () => {
    const tsc = require.resolve("typescript/bin/tsc");
    for (const cwd of [path.join(packageRoot, "../identity-contracts"), packageRoot]) {
      execFileSync(process.execPath, [tsc, "-p", "tsconfig.json"], { cwd, stdio: "pipe" });
    }
    const work = mkdtempSync(path.join(tmpdir(), "shop-contracts-bundle-"));
    try {
      const entry = path.join(work, "entry.mjs");
      writeFileSync(
        entry,
        [
          `import { FormatRegistry } from "@sinclair/typebox";`,
          `import { Value } from "@sinclair/typebox/value";`,
          `import { EditorialVersionSchema } from "@auction/shop-contracts";`,
          `export const uuid = FormatRegistry.Has("uuid");`,
          `export const dateTime = FormatRegistry.Has("date-time");`,
          `export const email = FormatRegistry.Has("email");`,
          `export const date = FormatRegistry.Has("date");`,
          `export const validDateTime = Value.Check(EditorialVersionSchema, "2026-01-02T03:04:05.000Z");`,
          `export const invalidDateTime = Value.Check(EditorialVersionSchema, "not a date");`,
        ].join("\n"),
      );
      const webpack = require("webpack") as Webpack;
      await new Promise<void>((resolve, reject) => {
        webpack(
          {
            mode: "production",
            target: "node",
            entry,
            context: packageRoot,
            devtool: false,
            optimization: { sideEffects: true, usedExports: true, minimize: false },
            resolve: {
              alias: { "@auction/shop-contracts$": path.join(packageRoot, "dist/index.js") },
              modules: [
                path.join(packageRoot, "node_modules"),
                path.join(packageRoot, "../../node_modules"),
              ],
            },
            output: { path: work, filename: "out.cjs", library: { type: "commonjs2" } },
          },
          (err, stats) => {
            if (err) return reject(err);
            if (stats?.hasErrors()) return reject(new Error(stats.toString()));
            resolve();
          },
        );
      });
      bundled = require(path.join(work, "out.cjs"));
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }, 120_000);

  it("registers the formats", () => {
    expect(bundled.uuid).toBe(true);
    expect(bundled.dateTime).toBe(true);
    expect(bundled.email).toBe(true);
    expect(bundled.date).toBe(true);
  });

  it("validates format-bearing schemas", () => {
    expect(bundled.validDateTime).toBe(true);
    expect(bundled.invalidDateTime).toBe(false);
  });
});

describe("sideEffects configuration", () => {
  it("keeps the barrel and format registration in the side-effect list", () => {
    const pkg = JSON.parse(readFileSync(path.join(packageRoot, "package.json"), "utf8"));
    expect(pkg.sideEffects).toEqual(
      expect.arrayContaining(["./dist/contract-formats.js", "./dist/index.js"]),
    );
  });

  it("imports ./contract-formats.js from every module that validates with Value.*", () => {
    const srcDir = path.join(packageRoot, "src");
    const missing = readdirSync(srcDir)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "contract-formats.ts")
      .filter((f) => {
        const text = readFileSync(path.join(srcDir, f), "utf8");
        return (
          /\bValue\.(Check|Errors|Parse|Decode)\(/.test(text) &&
          !text.includes('"./contract-formats.js"')
        );
      });
    expect(missing).toEqual([]);
  });
});
