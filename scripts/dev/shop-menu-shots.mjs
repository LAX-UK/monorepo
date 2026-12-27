#!/usr/bin/env node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
/**
 * Proof shots of the lax shop header's Editions and Artists picture menus, drawn by the real
 * `ShopHeaderClient` and the real `buildShopMenuAsides` (bundled with esbuild, styled by the shop's
 * Tailwind setup and tokens) with sample tiles. Pictures are sample SVGs served in place of the
 * image route. Scenes: all pictures, one missing picture (no picture, and one that fails to load),
 * and an empty row (no tiles, so the panel stays the plain list). Desktop 1024 and 1440, the phone drawer at 375, light and dark.
 *
 * Usage: node scripts/dev/shop-menu-shots.mjs [--out <dir>] [--chromium <path>]
 */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const argv = process.argv.slice(2);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const ROOT = path.resolve(import.meta.dirname, "../..");
const SHOP = path.join(ROOT, "apps/shop");
const outDir = path.resolve(
  opt("--out") ?? path.join(ROOT, "docs/design/screenshots/header-menus-shop"),
);
mkdirSync(outDir, { recursive: true });
const require = createRequire(path.join(SHOP, "package.json"));
const work = mkdtempSync(path.join(tmpdir(), "shop-menu-"));
const stubs = (name) => path.join(import.meta.dirname, "stubs", name);

const entry = `
import React from "react";
import { createRoot } from "react-dom/client";
import { ShopHeaderClient } from ${JSON.stringify(path.join(SHOP, "src/components/header/shop-header.client.tsx"))};
import { withShopMenuAsides } from ${JSON.stringify(path.join(SHOP, "src/components/header/merge-shop-menu-asides.ts"))};
import { buildShopDesktopMenuSections } from ${JSON.stringify(path.join(SHOP, "src/components/header/shop-desktop-sections.ts"))};
import { buildShopMenuAsides } from ${JSON.stringify(path.join(SHOP, "src/components/header/shop-menu-asides.tsx"))};
const scene = new URLSearchParams(location.search).get("s");
const t = (id, title, line, picture) => ({ id, title, href: "/" + id, picture, line });
const cover = (n) => ({ kind: "cover", url: "/sample/" + n + ".jpg" });
const work = (n) => ({ kind: "work", url: "/sample/" + n + ".jpg" });
const editions = [
  t("prints", "Prints", "42 editions", cover("prints")),
  t("photography", "Photography", "18 editions", cover("photography")),
  t("limited-sets", "Limited sets", "9 editions", work("limited-sets")),
  t("drawings", "Drawings", "13 editions", cover("drawings")),
  t("sculpture", "Sculpture", "6 editions", cover("sculpture")),
  t("posters", "Posters", "27 editions", cover("posters")),
];
const artists = [
  t("a-rivera", "Ana Rivera", "12 editions", cover("rivera")),
  t("j-okafor", "Jide Okafor", "8 editions", cover("okafor")),
  t("m-lindqvist", "Maja Lindqvist", "5 editions", work("lindqvist")),
  t("t-park", "Taeyang Park", "14 editions", cover("park")),
  t("s-haddad", "Samira Haddad", "7 editions", cover("haddad")),
  t("e-novak", "Eliska Novak", "3 editions", cover("novak")),
];
const withMissing = (tiles) =>
  tiles.map((x, i) =>
    i === 1 ? { ...x, picture: { kind: "none" } } : i === 3 ? { ...x, picture: { kind: "cover", url: "/sample/missing.jpg" } } : x,
  );
const tiles =
  scene === "missing"
    ? { editions: withMissing(editions), artists: withMissing(artists) }
    : scene === "empty"
      ? { editions: null, artists: null }
      : { editions, artists };
const data = {
  categories: editions.map((x) => ({ label: x.title, href: x.href })),
  artists: artists.map((x) => ({ name: x.title, href: x.href, imageUrl: null })),
};
const sections = withShopMenuAsides(
  buildShopDesktopMenuSections(false, data),
  buildShopMenuAsides(tiles, (url) => url),
);
const links = ["art", "shop", "bid", "account"].map((id) => ({
  id,
  label: id === "account" ? "lax account" : "lax " + id,
  href: "#" + id,
  current: id === "shop",
}));
createRoot(document.getElementById("root")).render(
  <ShopHeaderClient
    account={{ kind: "guest", loginHref: "#login", registerHref: "#register" }}
    familyLinks={links}
    basketCount={2}
    merchandiseEnabled={false}
    navData={data}
    desktopSections={sections}
  />,
);
`;

/** A sample picture: a flat colour with a simple shape, so the crop and the mat read. */
function samplePicture(name, w, h) {
  let seed = 0;
  for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="hsl(${seed} 28% 62%)"/><circle cx="${w * 0.62}" cy="${h * 0.4}" r="${Math.min(w, h) * 0.22}" fill="hsl(${(seed + 40) % 360} 35% 82%)"/><rect x="${w * 0.12}" y="${h * 0.62}" width="${w * 0.5}" height="${h * 0.2}" fill="hsl(${(seed + 200) % 360} 30% 34%)"/></svg>`;
}

try {
  writeFileSync(path.join(work, "entry.tsx"), entry);
  const esbuild = require("esbuild");
  await esbuild.build({
    entryPoints: [path.join(work, "entry.tsx")],
    bundle: true,
    outfile: path.join(work, "bundle.js"),
    jsx: "automatic",
    tsconfig: path.join(SHOP, "tsconfig.json"),
    banner: { js: 'var process = { env: { NODE_ENV: "development" } };' },
    define: { "process.env.NODE_ENV": '"development"' },
    nodePaths: [path.join(SHOP, "node_modules"), path.join(ROOT, "node_modules")],
    loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl", ".webp": "dataurl" },
    plugins: [
      {
        name: "next-stubs",
        setup(b) {
          const map = {
            "next/link": stubs("next-link.tsx"),
            "next/image": stubs("next-image.tsx"),
            "next/navigation": stubs("next-navigation.ts"),
          };
          b.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (a) => ({
            path: map[a.path],
          }));
        },
      },
    ],
    logLevel: "error",
  });
  const postcss = require("postcss");
  const tailwind = require("@tailwindcss/postcss");
  const appCss = path.join(SHOP, "src/app");
  const css = ["base", "elements", "header"]
    .map((f) => `@import "${path.join(appCss, `${f}.css`)}";`)
    .join("\n")
    .concat(`\n@source "${path.join(SHOP, "src")}";\n@source "${path.join(work, "entry.tsx")}";\n`);
  writeFileSync(
    path.join(work, "fixture.css"),
    (await postcss([tailwind({ base: SHOP })]).process(css, { from: path.join(appCss, "x.css") }))
      .css,
  );
  const page = (theme) =>
    `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}" data-lax-density="client"><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"></head><body><div id="root"></div><script src="bundle.js"></script></body></html>`;
  const { chromium } = require("playwright");
  const exe = opt("--chromium") ?? process.env.LAX_SHOTS_CHROMIUM;
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const server = createServer((req, res) => {
    const name = new URL(req.url, "http://x").pathname.replace(/^\/$/, "/index.html");
    try {
      res.setHeader("content-type", types[path.extname(name)] ?? "application/octet-stream");
      res.end(readFileSync(path.join(work, path.basename(name))));
    } catch {
      res.statusCode = 404;
      res.end();
    }
  }).listen(0);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const theme of ["light", "dark"]) {
    writeFileSync(path.join(work, "index.html"), page(theme));
    const open = async (p, width, label) => {
      const trigger = p.getByRole("button", { name: label, exact: true }).first();
      await trigger.hover();
      await p.waitForTimeout(700);
      if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
      await p.waitForTimeout(500);
      // Rest the pointer inside the open panel so hovering out does not close it.
      await p.mouse.move(Math.round(width * 0.1), 360);
      await p.waitForTimeout(300);
    };
    for (const width of [1440, 1024]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 620 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      await ctx.route("**/_next/image*", (route) => {
        const url = new URL(route.request().url()).searchParams.get("url") ?? "";
        if (url.includes("missing")) return route.fulfill({ status: 404, body: "" });
        const portrait = /rivera|okafor|park|haddad|novak/.test(url);
        return route.fulfill({
          contentType: "image/svg+xml",
          body: samplePicture(url, portrait ? 384 : 384, portrait ? 480 : 480),
        });
      });
      const p = await ctx.newPage();
      for (const scene of ["pictures", "missing", "empty"]) {
        for (const menu of ["Editions", "Artists"]) {
          await p.goto(`${origin}/index.html?s=${scene}`);
          await p.waitForLoadState("networkidle");
          await p.evaluate(() => document.fonts.ready);
          await open(p, width, menu);
          await p.waitForLoadState("networkidle");
          await p.waitForTimeout(300);
          await p.screenshot({
            path: path.join(outDir, `${menu.toLowerCase()}-${scene}-${width}-${theme}.png`),
          });
        }
      }
      await ctx.close();
    }
    const phone = await browser.newContext({
      viewport: { width: 375, height: 760 },
      deviceScaleFactor: 1,
      colorScheme: theme,
      reducedMotion: "reduce",
    });
    const p = await phone.newPage();
    await p.goto(`${origin}/index.html?s=pictures`);
    await p.waitForLoadState("networkidle");
    await p.evaluate(() => document.fonts.ready);
    await p.getByRole("button", { name: "Open menu", exact: true }).first().click();
    await p.waitForTimeout(600);
    await p.screenshot({ path: path.join(outDir, `drawer-375-${theme}.png`) });
    await phone.close();
  }
  await browser.close();
  server.close();
} finally {
  if (!process.env.KEEP) rmSync(work, { recursive: true, force: true });
}
