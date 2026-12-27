#!/usr/bin/env node
/**
 * Screenshots of the Bid admin Sales list search, Department filter and cards, drawn with the
 * real list component, the sale view model and the app's own tokens, in light and dark at 1440
 * and 375: the cards, a search for an ATG id, the Filter sheet with Department open, and the
 * Department chip with Reset all.
 *
 * Usage: node scripts/dev/sales-list-search-department-shots.mjs --out <dir> [--chromium <path>]
 * Needs `pnpm turbo run build --filter=@auction/web^...` first.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const WEB = path.join(ROOT, "apps/web");
const require = createRequire(path.join(WEB, "package.json"));
const argv = process.argv.slice(2);
const opt = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
const outDir = path.resolve(opt("--out") ?? "shots");
mkdirSync(outDir, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), "sales-shots-"));

const stubs = {
  "@/components/exports/export-button": "export const ExportButton = () => null;",
  "@/components/admin/sales/use-sale-actions":
    "export const useSaleActions = () => ({ actionsFor: () => [], dialogs: null });",
  "@/components/admin/sales/use-sale-atg-actions":
    "export const useSaleAtgActions = () => ({ actionsFor: () => [], dialogs: null });",
  "@/components/admin/staff/staff-bulk-operations":
    "export const StaffBulkOperations = () => null;",
  "@/lib/admin/bulk-ops/sales": "export const getSaleBulkOperations = () => [];",
  "next/link": `import { createElement } from "react";
export default function Link({ href, children, prefetch, scroll, replace, ...rest }) { return createElement("a", { href, ...rest }, children); }`,
  "next/navigation": `export const useRouter = () => ({ push() {}, replace() {}, refresh() {} });
export const usePathname = () => "/admin/sales";
export const useSearchParams = () => new URLSearchParams();`,
};
const stubPlugin = {
  name: "stubs",
  setup(build) {
    build.onResolve({ filter: /.*/ }, (args) => {
      if (stubs[args.path]) return { path: args.path, namespace: "stub" };
      return undefined;
    });
    build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
      contents: stubs[args.path],
      loader: "jsx",
      resolveDir: WEB,
    }));
  },
};

const entry = `
import { createRoot } from "react-dom/client";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { SalesStaffList } from "@/components/admin/sales/sales-staff-list";
import { salesAttention, salesMetrics, salesViews } from "@/lib/admin/sales/sales-staff-list.vm";
import { ZERO_SALES_SUMMARY } from "@/lib/admin/sales/sales-summary.fixture";

const mode = new URLSearchParams(location.search).get("mode");
const WATCHES = "11111111-1111-4111-8111-111111111111";
const ART = "22222222-2222-4222-8222-222222222222";
const row = (id, title, o) => ({
  id, title, coverImageUrl: null, statusCode: "draft", delivery: "Online", saleroom: false,
  lotCount: 0, startsAt: "2026-12-20T18:00:00.000Z", endsAt: "2026-12-27T18:00:00.000Z",
  addedAt: "2026-11-01T09:00:00.000Z", href: "/admin/sales/" + id, editHref: null,
  publicHref: "/sales/" + id, canDelete: false, ...o,
});
const fact = (text, tone = "default", more = {}) => ({ text, tone, ...more });
const atgRow = row("s0", "Fine Watches on ATG", { status: { label: "Live", tone: "live", live: true }, statusCode: "draft",
  lotCount: 265, line: { facts: [fact("Watches"), fact("On ATG"), fact("265 lots", "default", { hideAtLg: true })], notes: [] },
  when: { phoneLabel: "First lot ends", phoneAt: "2026-12-27T19:00:00.000Z", endsNote: "First lot ends" },
  endsAt: "2026-12-27T19:00:00.000Z" });
const rows = [
  atgRow,
  row("s1", "Winter Watches", { status: { label: "Live", tone: "live", live: true }, statusCode: "active",
    lotCount: 84, line: { facts: [fact("Watches"), fact("Online"), fact("84 lots", "default", { hideAtLg: true })], notes: [] },
    when: { phoneLabel: "Ends", phoneAt: "2026-12-27T18:00:00.000Z", endsNote: null } }),
  row("s2", "Modern and Contemporary Art", { status: { label: "Upcoming", tone: "info", shape: "dot" }, statusCode: "scheduled",
    lotCount: 120, startsAt: "2027-01-14T10:00:00.000Z", endsAt: "2027-01-21T18:00:00.000Z",
    line: { facts: [fact("Fine art"), fact("Hybrid"), fact("120 lots", "default", { hideAtLg: true })], notes: [] },
    when: { phoneLabel: "Starts", phoneAt: "2027-01-14T10:00:00.000Z", endsNote: null } }),
  row("s3", "Jewellery Spring", { status: { label: "Draft", tone: "neutral", shape: "ring" },
    line: { facts: [fact("Jewellery"), fact("Online"), fact("No lots yet", "default", { hideAtLg: true })], notes: [] },
    startsAt: "2027-03-02T10:00:00.000Z", endsAt: null,
    when: { phoneLabel: "Starts", phoneAt: "2027-03-02T10:00:00.000Z", endsNote: null } }),
];
const summary = { ...ZERO_SALES_SUMMARY, activeCount: 2, atgActiveCount: 1, upcomingCount: 1, draftCount: 1,
  draftNeedsSetupCount: 1, draftSetup: { noLotsCount: 1, noVenueCount: 0, saleId: "s3" }, completedCount: 0,
  totalHammerValue: "66600", atgHammerValue: "18400",
  lensCounts: { all: 4, drafts: 1, upcoming: 1, live: 2, ended: 0, cancelled: 0 } };
const lenses = [["all","All"],["drafts","Drafts"],["upcoming","Upcoming"],["live","Live"],["ended","Ended"],["cancelled","Cancelled"]]
  .map(([id,label]) => ({ id, label, href: "#"+id, badge: summary.lensCounts[id] }));
const departmentOptions = [
  { value: WATCHES, label: "Watches" }, { value: ART, label: "Fine art" },
  { value: "33333333-3333-4333-8333-333333333333", label: "Jewellery" },
  { value: "44444444-4444-4444-8444-444444444444", label: "Cars" },
];
const searching = mode === "search";
const filtered = mode === "chip" || mode === "filter";
const search = searching ? { q: "7f3a9c" } : filtered ? { department: WATCHES + "," + ART } : {};
const chips = searching
  ? [{ id: "q", label: "Search: 7f3a9c", clearHref: "#" }]
  : mode === "chip"
    ? [{ id: "department", label: "Department: Watches, Fine art", clearHref: "#" },
       { id: "deliveryMode", label: "Delivery: Online", clearHref: "#" }]
    : [];
const shown = searching ? [atgRow] : mode === "chip" ? [rows[1], rows[2]] : rows;
const props = {
  rows: shown, search, views: salesViews(lenses), activeLens: "all",
  attention: salesAttention({}, summary, null, true),
  metrics: salesMetrics({}, summary),
  filterChips: chips, pageSize: 50, pagination: null, canManageSales: false, exportFilters: {},
  loadFailed: false, filtered: chips.length > 0, departmentOptions,
};
createRoot(document.getElementById("root")).render(
  <StaffTooltipProvider><div className="bg-staff-canvas p-4 md:p-6"><SalesStaffList {...props} /></div></StaffTooltipProvider>);
`;
try {
  const entryFile = path.join(WEB, ".sales-search-shots-entry.tsx");
  writeFileSync(entryFile, entry);
  const esbuild = require("esbuild");
  await esbuild.build({
    entryPoints: [entryFile],
    bundle: true,
    outfile: path.join(work, "app.js"),
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    absWorkingDir: WEB,
    logLevel: "error",
    banner: { js: "window.process = window.process || { env: {} };" },
    loader: { ".woff2": "dataurl" },
    alias: { "@": path.join(WEB, "src") },
    plugins: [stubPlugin],
  });
  const postcss = require("postcss");
  const tailwind = require("@tailwindcss/postcss");
  const globals = path.join(WEB, "src/app/globals.css");
  const css = `${readFileSync(globals, "utf8")}\n@source "${entryFile}";\n`;
  const out = await postcss([tailwind()]).process(css, { from: globals });
  writeFileSync(path.join(work, "app.css"), out.css);
  const page = (theme) =>
    `<!doctype html><html class="${theme === "dark" ? "dark" : ""}" data-theme="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="app.css"></head><body><div id="root"></div><script src="app.js"></script></body></html>`;
  writeFileSync(path.join(work, "index.html"), page("light"));
  writeFileSync(path.join(work, "index-dark.html"), page("dark"));

  const { chromium } = require("playwright");
  const exe = opt("--chromium") ?? process.env.LAX_SHOTS_CHROMIUM;
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const theme of ["light", "dark"]) {
    const file = theme === "dark" ? "index-dark.html" : "index.html";
    for (const [width, height] of [
      [1440, 900],
      [375, 1400],
    ]) {
      for (const mode of ["cards", "search", "filter", "chip"]) {
        const ctx = await browser.newContext({
          viewport: { width, height },
          deviceScaleFactor: 1,
          colorScheme: theme,
        });
        const p = await ctx.newPage();
        p.on("pageerror", (e) => console.error("page error:", e.message));
        await p.goto(`file://${path.join(work, file)}?mode=${mode}`);
        await p.evaluate(() => document.fonts.ready);
        if (mode === "filter") {
          await p
            .getByRole("button", { name: /Filter/ })
            .first()
            .click();
          await p.waitForTimeout(300);
        }
        await p.waitForTimeout(200);
        await p.screenshot({ path: path.join(outDir, `${mode}-${width}-${theme}.png`) });
        await ctx.close();
      }
    }
  }
  await browser.close();
} finally {
  rmSync(path.join(WEB, ".sales-search-shots-entry.tsx"), { force: true });
  rmSync(work, { recursive: true, force: true });
}
