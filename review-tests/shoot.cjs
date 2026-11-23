// Resolve .lax-logo colours and screenshot a specimen page per app x theme x width, on main and head CSS.
const R = "/home/user/monorepo/.claude/worktrees/agent-a75ed0d6487a34ee3";
const req = (m) => require(require.resolve(m, { paths: [R] }));
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const { PNG } = req("pngjs");
const fs = require("node:fs");
const path = require("node:path");
const D = __dirname;
const M = JSON.parse(fs.readFileSync(path.join(D, "markup.json"), "utf8"));
const OUT = path.join(D, "shots");
fs.mkdirSync(OUT, { recursive: true });

const specimens = {
  art: `<header class="site-header" style="padding:12px 16px">${M.artHeader}<div style="height:8px"></div>${M.artMark}</header>
        <header data-header-tone="on-dark" style="padding:12px 16px;background:#3a3a3a">${M.artHeader}</header>
        <footer style="padding:12px 16px">${M.artFooter}</footer>`,
  shop: `<header class="site-header" style="padding:12px 16px">${M.shopCompact}${M.shopFull}</header>
         <header data-header-tone="on-dark" style="padding:12px 16px;background:#3a3a3a">${M.shopCompact}${M.shopFull}</header>
         <footer style="padding:12px 16px">${M.shopFooter}</footer>`,
  // Bid draws no .lax-logo in the app; the specimen covers the class (shared CSS is loaded) and Bid's real header lockup tone.
  web: `<header class="site-header" style="padding:12px 16px">${M.exchangeLogo}<div class="text-on-surface" style="margin-top:8px">${M.bidLockup}</div></header>
        <header data-header-tone="on-dark" style="padding:12px 16px;background:#3a3a3a">${M.exchangeLogo}</header>`,
  // Account does not load marketing-header.css: the class falls back to inherited colour (shown for completeness).
  account: `<header style="padding:12px 16px">${M.accountLockup}<div style="margin-top:8px">${M.exchangeLogo}</div></header>
            <header data-header-tone="on-dark" style="padding:12px 16px;background:#3a3a3a">${M.exchangeLogo}</header>`,
};

function page(css, body, dark) {
  return `<!doctype html><html class="${dark ? "dark" : "light"}" lang="en"><head><meta charset="utf-8"><style>${css}</style>
  <style>.lax-logo svg{height:40px;width:auto}</style></head>
  <body style="margin:0;background:var(--color-page-bg,var(--color-background,var(--color-surface)));color:var(--color-on-surface)">${body}</body></html>`;
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  for (const app of Object.keys(specimens)) {
    const css = {
      main: fs.readFileSync(path.join(D, "main", `${app}.css`), "utf8"),
      head: fs.readFileSync(path.join(D, "head", `${app}.css`), "utf8"),
    };
    for (const dark of [false, true]) {
      for (const width of [375, 1280]) {
        const shot = {};
        const colours = {};
        for (const ref of ["main", "head"]) {
          const ctx = await browser.newContext({
            viewport: { width, height: 400 },
            deviceScaleFactor: 1,
            colorScheme: dark ? "dark" : "light",
          });
          const p = await ctx.newPage();
          await p.setContent(page(css[ref], specimens[app], dark));
          colours[ref] = await p.evaluate(() => {
            const cs = (el) => getComputedStyle(el);
            const root = cs(document.documentElement);
            const tok = Object.fromEntries(
              [
                "--brand-light-cream",
                "--color-brand-light-cream",
                "--color-on-surface",
                "--color-brand-900",
                "--color-hero-foreground",
              ].map((t) => [t, root.getPropertyValue(t).trim()]),
            );
            const logos = [...document.querySelectorAll(".lax-logo")].map((el) => ({
              onDark: !!el.closest("[data-header-tone=on-dark]"),
              color: cs(el).color,
              fill: (() => {
                const s = el.querySelector("svg path, svg [fill]");
                return s ? cs(s).fill : null;
              })(),
            }));
            const lockups = [...document.querySelectorAll("svg.lax-lockup")]
              .filter((s) => !s.closest(".lax-logo"))
              .map((s) => cs(s).color);
            return { tok, logos, lockups };
          });
          const file = path.join(OUT, `${app}-${dark ? "dark" : "light"}-${width}-${ref}.png`);
          await p.screenshot({ path: file, fullPage: true });
          shot[ref] = PNG.sync.read(fs.readFileSync(file));
          await ctx.close();
        }
        let diff = 0;
        const a = shot.main;
        const b = shot.head;
        if (a.width !== b.width || a.height !== b.height) diff = -1;
        else
          for (let i = 0; i < a.data.length; i += 4)
            if (
              a.data[i] !== b.data[i] ||
              a.data[i + 1] !== b.data[i + 1] ||
              a.data[i + 2] !== b.data[i + 2] ||
              a.data[i + 3] !== b.data[i + 3]
            )
              diff++;
        results.push({
          app,
          theme: dark ? "dark" : "light",
          width,
          pixelsDifferent: diff,
          sameColours: JSON.stringify(colours.main) === JSON.stringify(colours.head),
          head: colours.head,
          main: colours.main,
        });
      }
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(D, "results.json"), JSON.stringify(results, null, 1));
  for (const r of results)
    console.log(
      r.app,
      r.theme,
      r.width,
      `pixelsDiff=${r.pixelsDifferent}`,
      `sameColours=${r.sameColours}`,
      JSON.stringify(r.head.logos.map((l) => (l.onDark ? "hero:" : "") + l.color)),
      `lockups=${JSON.stringify(r.head.lockups)}`,
      `cream=${r.head.tok["--brand-light-cream"]}`,
    );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
