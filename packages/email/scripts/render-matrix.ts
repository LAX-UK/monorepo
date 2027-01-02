/**
 * Screenshots sample emails as mail apps show them, and checks layout rules a snapshot cannot.
 * Dev tool only; see ../README.md.
 */
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type Browser, type Page, chromium } from "@playwright/test";
import { checkDesignedDark, checkLayout } from "./render-matrix-checks.js";

const ASSET_ORIGIN = "http://email-assets.invalid";
const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const COVER_PATH = "/fixtures/cover.webp";
const COVER_FILE = "apps/web/public/images/gallery-team/gallery.webp";

type Mode = {
  name: "light" | "forced-dark" | "designed-dark";
  args: string[];
  colorScheme: "light" | "dark";
};

const MODES: Mode[] = [
  { name: "light", args: [], colorScheme: "light" },
  {
    // What Gmail's apps and Outlook for Windows do: they recolour the email themselves, without
    // its dark styles, and leave images alone.
    name: "forced-dark",
    args: ["--blink-settings=forceDarkModeEnabled=true"],
    colorScheme: "light",
  },
  // What Apple Mail does in dark mode: it follows the email's own dark styles.
  { name: "designed-dark", args: [], colorScheme: "dark" },
];

/** The email as a mail app that reads none of its dark styles sees it. */
function withoutDarkStyles(html: string): string {
  return html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, "")
    .replace(/<meta [^>]*color-schemes?"[^>]*>/g, "");
}

const WIDTHS = [900, 375] as const;

/** Serves the hosted email assets from the repository, so no server is needed. */
async function serveAssets(page: Page): Promise<void> {
  await page.route(`${ASSET_ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const file =
      pathname === COVER_PATH ? COVER_FILE : join("apps/web/public", decodeURIComponent(pathname));
    await route.fulfill({
      body: await readFile(join(REPO_ROOT, file)),
      contentType: file.endsWith(".png") ? "image/png" : "image/webp",
    });
  });
}

/**
 * Chromium's forced dark inverts dark artwork on wider viewports, which mail apps do not. A canvas
 * is never inverted, so each image is redrawn into one with the same box before the screenshot.
 */
async function drawImagesAsAuthored(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const img of Array.from(document.images)) {
      const { width, height } = img.getBoundingClientRect();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.style.cssText = img.style.cssText;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.getContext("2d")?.drawImage(img, 0, 0);
      img.replaceWith(canvas);
    }
  });
}

function rgb(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgb(${value >> 16}, ${(value >> 8) & 255}, ${value & 255})`;
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  const out = resolve(values.out ?? join(import.meta.dirname, "../.render-matrix"));
  await mkdir(out, { recursive: true });

  // The asset origin is read when the branding module loads, so set it before importing.
  process.env.EMAIL_ASSETS_BASE_URL = ASSET_ORIGIN;
  const { COLORS, EMAIL_DARK } = await import("@auction/branding");
  const { renderEmail } = await import("../src/render.js");
  const { samples } = await import("./render-matrix-samples.js");
  const lightButton = { fill: rgb(COLORS.ctaBg), edge: rgb(COLORS.ctaEdge) };
  const darkButton = { fill: rgb(EMAIL_DARK.ctaBg), edge: rgb(EMAIL_DARK.ctaBg) };

  const emails = await Promise.all(
    samples(`${ASSET_ORIGIN}${COVER_PATH}`).map(async ({ name, template, vars }) => ({
      name,
      html: (await renderEmail(template, vars as never)).html,
    })),
  );

  const failures: string[] = [];
  for (const mode of MODES) {
    const browser: Browser = await chromium.launch({ channel: "chromium", args: [...mode.args] });
    try {
      for (const width of WIDTHS) {
        const context = await browser.newContext({
          colorScheme: mode.colorScheme,
          deviceScaleFactor: 2,
          viewport: { width, height: 800 },
        });
        const page = await context.newPage();
        await serveAssets(page);
        const forced = mode.name === "forced-dark";
        const designed = mode.name === "designed-dark";
        for (const { name, html } of emails) {
          const shot = `${name}-${width}-${mode.name}`;
          await page.setContent(forced ? withoutDarkStyles(html) : html, { waitUntil: "load" });
          // tsx wraps named functions in a helper that the page does not have.
          await page.evaluate("globalThis.__name = (fn) => fn");
          const problems = await checkLayout(page, designed ? darkButton : lightButton);
          if (designed) problems.push(...(await checkDesignedDark(page, darkButton.fill)));
          failures.push(...problems.map((problem) => `${shot}: ${problem}`));
          if (forced) await drawImagesAsAuthored(page);
          await page.screenshot({ path: join(out, `${shot}.png`), fullPage: true });
        }
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }

  const shots = emails.length * MODES.length * WIDTHS.length;
  console.log(`${shots} screenshots written to ${out}`);
  if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exitCode = 1;
  }
}

await main();
