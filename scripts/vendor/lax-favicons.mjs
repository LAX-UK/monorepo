#!/usr/bin/env node
/**
 * Copy LAX favicons from packages/branding/public/favicons into deploy surfaces.
 * Source of truth: packages/branding/public/favicons (from thelax.art /images/f-icons).
 * Next apps also get `public/favicon.ico` so the browser's default `/favicon.ico` request
 * is answered on every host (hosted auth serves it from a route in apps/auth).
 *
 * Usage: node scripts/vendor/lax-favicons.mjs
 */
import { copyFileSync, cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const source = join(repoRoot, "packages/branding/public/favicons");

/** Next apps whose `public/favicon.ico` is the branding favicon.ico. */
const rootIcoApps = ["shop", "shop-admin", "art", "account"];

const targets = [
  join(repoRoot, "apps/shop/public/favicons"),
  join(repoRoot, "apps/shop-admin/public/favicons"),
  join(repoRoot, "apps/art/public/favicons"),
  join(repoRoot, "apps/account/public/favicons"),
  join(repoRoot, "packages/auth/src/hosted-auth/assets/favicons"),
];

if (!existsSync(source)) {
  console.error(`Missing favicon source directory: ${source}`);
  process.exit(1);
}

for (const target of targets) {
  mkdirSync(target, { recursive: true });
  cpSync(source, target, { recursive: true });
  console.log(`Synced favicons → ${target}`);
}

for (const app of rootIcoApps) {
  const target = join(repoRoot, "apps", app, "public/favicon.ico");
  copyFileSync(join(source, "favicon.ico"), target);
  console.log(`Synced favicon.ico → ${target}`);
}
