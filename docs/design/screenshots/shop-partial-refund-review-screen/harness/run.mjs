// Draws LAX Admin › Payouts and its refund review for each state, at 1440 and 375, light and dark,
// and writes `{state}-{width}-{theme}.png` to the folder above. It bundles the real screen (see
// entry.tsx) with esbuild, compiles `globals.css` with Tailwind 4 and drives it in Chromium.
//
//   node docs/design/screenshots/shop-partial-refund-review-screen/harness/run.mjs [--out <dir>] [state ...]
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args.splice(at, 2)[1] : fallback;
};
const out = resolve(flag("out", resolve(here, "..")));
const admin = join(root, "apps/shop-admin");

const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");

const stub = (file) => join(here, "stubs", file);
const aliasPlugin = {
  name: "alias",
  setup(build) {
    build.onResolve({ filter: /^next\/link$/ }, () => ({ path: stub("next-link.tsx") }));
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: stub("next-navigation.ts") }));
    build.onResolve({ filter: /^server-only$/ }, () => ({ path: stub("next-navigation.ts") }));
    // Every other server action is not reached by these screens: it answers "failed" if it is.
    // The payouts actions are answered from the scenario (stubs/admin-operations-actions.ts).
    const answered = ["loadPayoutRefundReview", "reviewPayoutRefund", "markPayoutPaid"];
    build.onLoad({ filter: /\.server\.ts$/ }, (loadArgs) => {
      const isOperations = loadArgs.path.endsWith("admin-operations-actions.server.ts");
      const names = [
        ...readFileSync(loadArgs.path, "utf8").matchAll(/export (?:async )?function (\w+)/g),
      ]
        .map((match) => match[1])
        .filter((name) => !(isOperations && answered.includes(name)));
      const own = isOperations
        ? `export { ${answered.join(", ")} } from ${JSON.stringify(stub("admin-operations-actions.ts"))};\n`
        : "";
      return {
        loader: "js",
        contents:
          own +
          names
            .map(
              (name) =>
                `export async function ${name}() { return { ok: false, kind: "failed", message: "Not available here" }; }`,
            )
            .join("\n"),
      };
    });
    build.onResolve({ filter: /^@\// }, (resolveArgs) =>
      build.resolve(`./${resolveArgs.path.slice(2)}`, {
        resolveDir: join(admin, "src"),
        kind: resolveArgs.kind,
      }),
    );
  },
};

const work = mkdtempSync(join(tmpdir(), "refund-review-screen-harness-"));
await esbuild.build({
  entryPoints: [join(here, "entry.tsx")],
  outfile: join(work, "bundle.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  tsconfig: join(admin, "tsconfig.json"),
  loader: { ".css": "empty" },
  define: { "process.env.NODE_ENV": '"production"' },
  banner: { js: "var process = { env: {} };" },
  nodePaths: [join(admin, "node_modules"), join(root, "node_modules")],
  plugins: [aliasPlugin],
  logLevel: "warning",
});

const globals = join(admin, "src/app/globals.css");
const css = (
  await postcss([tailwind({ base: admin })]).process(readFileSync(globals, "utf8"), {
    from: globals,
  })
).css;
const fonts = join(root, "packages/branding/fonts");
const fontCss = `
@font-face{font-family:"LAX Montserrat";src:url("/fonts/montserrat-latin-wght-normal.woff2") format("woff2");font-weight:100 900}
@font-face{font-family:"LAX Outfit";src:url("/fonts/outfit-latin-wght-normal.woff2") format("woff2");font-weight:100 900}
:root{--font-montserrat:"LAX Montserrat";--font-outfit:"LAX Outfit"}`;

// What a person presses to reach each state (the screen starts at its address).
const steps = {
  "dialog-edited": async (page) => {
    await page.getByLabel("Item, off the artist's payout").fill("40");
    await page.getByLabel("Goodwill, paid by LAX").fill("20");
    await page
      .getByLabel("Reason for the change")
      .fill("Artist agreed to share the cost of the frame");
    // Typing scrolled the dialog down; show it from the top, Payee first.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('[role="dialog"] *')) el.scrollTop = 0;
    });
  },
  "dialog-invalid": async (page) => {
    // Two problems (the parts, and no reason): the summary and each field's own message.
    await page.getByLabel("Item, off the artist's payout").fill("50");
    await page.getByRole("button", { name: /Confirm and release/ }).click();
    await page.getByRole("alert", { name: /There is a problem/ }).waitFor();
  },
  "dialog-not-stated": async (page) => {
    await page.getByLabel("Item, off the artist's payout").fill("40");
  },
  "dialog-sending": async (page) => {
    await page.getByRole("button", { name: /Confirm and release/ }).click();
    await page.waitForTimeout(150);
  },
  "dialog-conflict": async (page) => {
    // What was typed stays when the figures refresh.
    await page.getByLabel("Item, off the artist's payout").first().fill("40");
    await page.getByLabel("Goodwill, paid by LAX").first().fill("20");
    await page.getByLabel("Reason for the change").fill("Artist agreed to share the cost");
    await page.getByRole("button", { name: /Confirm and release/ }).click();
    await page.getByText(/This payout changed while you were reviewing it/).waitFor();
  },
  "dialog-permission": async (page) => {
    await page.getByRole("button", { name: /Confirm and release/ }).click();
    await page
      .getByText("Your role can't review refunds. Finance or an Administrator can.")
      .waitFor();
  },
  "dialog-network-error": async (page) => {
    await page.getByRole("button", { name: /Confirm and release/ }).click();
    await page.getByRole("button", { name: "Retry" }).waitFor();
  },
  "dialog-step-up": async (page) => {
    await page.getByRole("button", { name: /Confirm and release/ }).click();
    await page.getByRole("dialog", { name: "Confirm it’s you" }).waitFor();
  },
};
// The state's heading, to know the screen has drawn before the picture.
const ready = {
  "list-loading": (page) => page.getByRole("heading", { name: "Payouts" }).waitFor(),
  overview: (page) => page.getByRole("heading", { name: "Good morning" }).waitFor(),
  "order-notice": (page) => page.getByRole("heading", { name: /Order/ }).first().waitFor(),
  "order-notice-no-review": (page) =>
    page.getByRole("heading", { name: /Order/ }).first().waitFor(),
};

// The screen is served from a local origin (a secure context, as the app is), so its address can change the way the app's does.
const ORIGIN = "http://localhost:4173";
async function serve(context) {
  await context.route(`${ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const file = pathname.startsWith("/fonts/")
      ? join(fonts, pathname.slice("/fonts/".length))
      : join(work, pathname === "/" ? "page.html" : pathname.slice(1));
    try {
      await route.fulfill({ path: file });
    } catch {
      await route.fulfill({ status: 404, body: "" });
    }
  });
}

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
mkdirSync(out, { recursive: true });
const names = await (async () => {
  const probeContext = await browser.newContext();
  await serve(probeContext);
  const probe = await probeContext.newPage();
  writeFileSync(
    join(work, "probe.html"),
    '<!doctype html><div id="root"></div><script src="bundle.js"></script>',
  );
  await probe.goto(`${ORIGIN}/probe.html`);
  const found = await probe.evaluate(() => window.scenarioNames);
  await probeContext.close();
  return found;
})();
const states = args.length ? args : names;
for (const state of states) {
  for (const theme of ["light", "dark"]) {
    const html = `<!doctype html><html lang="en-GB" class="${theme === "dark" ? "dark" : ""}" data-staff-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}${fontCss}</style></head><body data-staff-ui="" class="min-h-screen bg-staff-canvas text-staff-fg antialiased"><div id="root"></div><script src="bundle.js"></script></body></html>`;
    writeFileSync(join(work, "page.html"), html);
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 375 ? 812 : 900 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      await serve(ctx);
      const page = await ctx.newPage();
      page.on("pageerror", (e) => console.warn("  page error:", e.message));
      await page.goto(`${ORIGIN}/page.html`);
      await page.evaluate((s) => window.mountScenario(s), state);
      await (ready[state] ?? ((p) => p.getByRole("heading").first().waitFor()))(page);
      await page.waitForTimeout(500);
      await (steps[state] ?? (async () => {}))(page);
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (overflow > 0)
        console.warn(`  ${state} ${width} ${theme}: scrolls sideways by ${overflow}px`);
      await page.screenshot({ path: join(out, `${state}-${width}-${theme}.png`) });
      await ctx.close();
    }
  }
  console.log(state);
}
await browser.close();
