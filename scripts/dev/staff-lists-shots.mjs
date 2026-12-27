#!/usr/bin/env node
/**
 * Screenshots of the Bid admin Sales and Lots lists, drawn with the real list components, their
 * view models and the app's own tokens, from sample data: a list with a row for every state, an
 * empty tab, the route's loading skeleton and the list when it could not load, in light and dark
 * at 1440 and 375.
 *
 * Usage: node scripts/dev/staff-lists-shots.mjs --out <dir> [--chromium <path>]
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
const work = mkdtempSync(path.join(tmpdir(), "staff-lists-shots-"));

const stubs = {
  "@/components/exports/export-button": `import { createElement } from "react";
export const ExportButton = ({ className }) => createElement("button", { type: "button", className }, "Export");`,
  "@/components/admin/sales/use-sale-actions":
    "export const useSaleActions = () => ({ actionsFor: () => [], dialogs: null });",
  "@/components/admin/sales/use-sale-atg-actions":
    "export const useSaleAtgActions = () => ({ actionsFor: () => [], dialogs: null });",
  "@/components/admin/lots/use-lot-actions":
    "export const useLotActions = () => ({ actionsFor: () => [], dialogs: null });",
  "@/components/admin/lots/use-feature-on-home": `import { createElement } from "react";
export const useFeatureOnHome = () => ({ itemFor: () => null, badgeFor: (t) => t.featuredRank ? "Featured #" + t.featuredRank : null });
export const FeaturedOnHomeBadge = ({ text }) => createElement("span", null, text);`,
  "@/lib/admin/saved-views-port": `export const createSavedViewsPort = () => ({
  load: async () => [], create: async () => { throw new Error("no"); }, rename: async () => { throw new Error("no"); },
  reorder: async () => {}, remove: async () => {} });`,
  "@/components/admin/staff/staff-bulk-operations":
    "export const StaffBulkOperations = () => null;",
  "@/lib/admin/bulk-ops/sales": "export const getSaleBulkOperations = () => [];",
  "@/lib/admin/bulk-ops/lots": "export const getLotBulkOperations = () => [];",
  "server-only": "",
  "@/lib/data/http/admin-lots-summary.server": `export const EMPTY_ADMIN_LOTS_LIST_SUMMARY = { liveCount: 0, draftCount: 0, endingSoonCount: 0, needsAttentionCount: 0,
  endedCount: 0, publishedCount: 0, totalHammerValue: "0", lensCounts: {} };`,
  "next/link": `import { createElement } from "react";
export default function Link({ href, children, prefetch, scroll, replace, ...rest }) { return createElement("a", { href, ...rest }, children); }`,
  "next/navigation": `export const useRouter = () => ({ push() {}, replace() {}, refresh() {} });
export const usePathname = () => "/admin/sales";
export const useSearchParams = () => new URLSearchParams();`,
};
const stubPlugin = {
  name: "stubs",
  setup(build) {
    build.onResolve({ filter: /.*/ }, (args) =>
      stubs[args.path] ? { path: args.path, namespace: "stub" } : undefined,
    );
    build.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
      contents: stubs[args.path],
      loader: "jsx",
      resolveDir: WEB,
    }));
  },
};

const entry = `
import { createRoot } from "react-dom/client";
import { ListPageSkeleton, StaffTooltipProvider } from "@auction/staff-ui";
import { SalesStaffList } from "@/components/admin/sales/sales-staff-list";
import { LotsStaffList } from "@/components/admin/lots/lots-staff-list";
import { salesAttention, salesMetrics, salesViews, toSalesStaffRows } from "@/lib/admin/sales/sales-staff-list.vm";
import { lotsAttention, lotsMetrics, lotsViews } from "@/lib/admin/lots/lots-staff-list.vm";
import { lotLensItems } from "@/lib/admin/catalog/lots-lenses";
import { applyLotsLensBadges } from "@/lib/admin/apply-lots-lens-badges";
import { staffStatus } from "@/lib/admin/staff-kit-status";
import { ZERO_SALES_SUMMARY } from "@/lib/admin/sales/sales-summary.fixture";
import { EMPTY_ADMIN_LOTS_LIST_SUMMARY } from "@/lib/data/http/admin-lots-summary.server";

const params = new URLSearchParams(location.search);
const screen = params.get("screen");
const mode = params.get("mode");
const NOW = new Date("2026-12-12T10:00:00.000Z");
const ago = (m) => new Date(NOW.getTime() - m * 60000).toISOString();
const iso = (s) => new Date(s).toISOString();

// ---- Sales: a row for every state -------------------------------------------------------
const atg = (patch = {}) => ({ status: "draft", startTime: "2026-12-10T18:00:00Z", endTime: "2026-12-13T19:00:00Z",
  atgSyncEnabled: true, sellingPlatform: "atg", atgRemoteStatus: "published", atgLotCount: 120, atgEndedLotCount: 0,
  atgPublishedAt: ago(5000), atgLastPolledAt: ago(2), ...patch });
const lax = (patch = {}) => ({ status: "active", startTime: "2026-12-11T10:00:00Z", endTime: "2026-12-14T18:00:00Z",
  atgSyncEnabled: true, ...patch });
const saleRow = (id, title, department, state, o = {}) => ({
  saleId: id, title, status: state.status, lotCount: o.lots ?? 48, coverImageUrl: null, deliveryMode: o.delivery ?? "online",
  typeLabel: "", startTimeIso: iso(state.startTime), startTimeLabel: "", endTimeIso: iso(state.endTime), endTimeLabel: "",
  sparklineValues: [], canDelete: false, createdAtIso: "2026-11-01T09:00:00Z", categoryId: department,
  staff: { state, atgAuctionType: o.type ?? null }, ...(o.test ? { isTest: true } : {}),
});
const DEPT = { art: "Fine art", watches: "Watches", jewel: "Jewellery", cars: "Cars" };
const saleRows = toSalesStaffRows([
  saleRow("s1", "Jewellery, Silver and Objects of Vertu", "jewel", lax({ status: "draft", startTime: "2027-01-12T18:00:00Z", endTime: "2027-01-15T18:00:00Z" }), { lots: 0 }),
  saleRow("s2", "Watches and Wristwatches", "watches", lax({ status: "scheduled", startTime: "2026-12-17T19:00:00Z", endTime: "2026-12-18T19:00:00Z" })),
  saleRow("s3", "Classic Cars", "cars", lax({ status: "active", roomPaused: true, startTime: "2026-12-12T09:00:00Z", endTime: "2026-12-12T18:00:00Z" }), { delivery: "hybrid", lots: 32 }),
  saleRow("s4", "Modern and Contemporary Prints", "art", atg()),
  saleRow("s5", "Fine Watches", "watches", atg({ atgRemoteStatus: "published", atgRemotePublished: false, atgRemoteCheckedAt: ago(30) })),
  saleRow("s6", "Fine Jewellery", "jewel", atg({ atgLastPolledAt: ago(300) , atgPublishedAt: ago(5000) })),
  saleRow("s7", "Signed Editions", "art", atg({ atgBiddingClosed: true, atgEndedLotCount: 60, startTime: "2026-12-05T10:00:00Z", endTime: "2026-12-09T19:00:00Z" })),
  saleRow("s8", "Modern British Paintings", "art", atg({ status: "ended", atgRemoteStatus: "closed", atgClosedAt: ago(4000), atgSoldLotCount: 84, startTime: "2026-12-01T10:00:00Z", endTime: "2026-12-09T19:00:00Z" })),
  saleRow("s9", "Motoring Memorabilia", "cars", lax({ status: "cancelled", startTime: "2026-12-07T18:00:00Z", endTime: "2026-12-08T18:00:00Z" }), { lots: 30 }),
  saleRow("s10", "Spring Prints (test)", "art", lax({ status: "scheduled", startTime: "2027-03-02T10:00:00Z", endTime: "2027-03-03T10:00:00Z" }), { test: true, lots: 3 }),
  saleRow("s11", "Estate Silver Autumn Sale of Rare and Important Objects from Several Private Collections", "art", lax({ status: "ended", startTime: "2026-11-02T10:00:00Z", endTime: "2026-11-05T10:00:00Z" }), { lots: 210 }),
], { now: NOW, departmentOf: (id) => DEPT[id] });
const salesSummary = { ...ZERO_SALES_SUMMARY, activeCount: 3, atgActiveCount: 2, upcomingCount: 2, draftCount: 1, draftNeedsSetupCount: 1,
  draftSetup: { noLotsCount: 1, noVenueCount: 0, saleId: "s1" }, completedCount: 2, totalHammerValue: "79574", atgHammerValue: "18400",
  lensCounts: { all: 11, drafts: 1, upcoming: 2, live: 5, ended: 2, cancelled: 1 } };
const salesTabs = [["all","All"],["drafts","Drafts"],["upcoming","Upcoming"],["live","Live"],["ended","Ended"],["cancelled","Cancelled"]];
const atgRead = { status: "ok", attention: { ready_to_close: { count: 1, saleIds: ["s7"] }, not_confirmed: { count: 1, saleIds: ["s6"] },
  changed_on_atg: { count: 1, saleIds: ["s5"] }, no_lots_sent: { count: 0, saleIds: [] } } };
function Sales() {
  const failed = mode === "error";
  const empty = mode === "empty";
  const summary = failed ? null : salesSummary;
  const views = salesViews(salesTabs.map(([id, label]) => ({ id, label, href: "#" + id, ...(failed ? {} : { badge: empty ? 0 : salesSummary.lensCounts[id] }) })));
  return <SalesStaffList rows={failed || empty ? [] : saleRows} search={{}} views={views} activeLens={empty ? "live" : "all"}
    attention={empty || failed ? [] : salesAttention({}, summary, atgRead, true)} metrics={salesMetrics({}, summary)}
    filterChips={[]} pageSize={50} pagination={null} canManageSales exportFilters={{}} loadFailed={failed} filtered={false}
    nextSaleStartsAt={empty ? "2026-12-17T19:00:00Z" : null} />;
}

// ---- Lots ----------------------------------------------------------------------------------
const lot = (id, title, o) => ({ id, title, lotNumber: o.n ?? null, thumbnailUrl: null, artist: o.artist ?? "Ada Lovelace", saleId: "s1",
  saleTitle: "Winter Prints", saleHref: "/admin/sales/s1", saleStatus: "active", featuredRank: null, saleFeaturedCount: 0,
  context: null, line: [ ...(o.n != null ? [{ text: "Lot " + o.n, tone: "default" }] : []), { text: o.artist ?? "Ada Lovelace", tone: "default" }, ...(o.atg ? [{ text: "On ATG", tone: "muted" }] : []) ],
  statusCode: o.code, status: staffStatus("lot", o.code, { lot: { hasWinner: !!o.sold } }), auctionType: "Timed",
  estimate: o.estimate ?? "£400–£600", hammer: o.hammer ?? null, startingFrom: o.from ?? null, endsAt: o.ends ?? "2026-12-18T19:00:00Z",
  addedAt: "2026-11-20T09:00:00Z", href: "/admin/lots/" + id, editHref: "/admin/lots/" + id + "/edit", photos: o.photos ?? 3,
  inDraftSale: false, canDelete: false, hasWinner: !!o.sold, withdrawalRequestedAt: o.requested ?? null, ...(o.atg ? { onAtg: true } : {}) });
const lotRows = [
  lot("l1", "Pair of Silver Candlesticks", { n: 12, code: "draft", photos: 0 }),
  lot("l2", "Harbour at Dusk, oil on canvas", { n: 4, code: "scheduled", from: "From £500.00", artist: "Grace Hopper" }),
  lot("l3", "Art Deco Cocktail Watch", { n: 31, code: "active", hammer: null, ends: "2026-12-12T18:00:00Z" }),
  lot("l4", "Limited Edition Print, signed and numbered by the artist, framed", { n: 8, code: "active", atg: true, requested: "2026-12-11T10:00:00Z" }),
  lot("l5", "Bronze Figure of a Hare", { n: 19, code: "ended", sold: true, hammer: "£1,200.00", ends: "2026-12-09T19:00:00Z" }),
  lot("l6", "Mahogany Writing Slope", { n: 22, code: "ended", hammer: null, ends: "2026-12-09T19:00:00Z" }),
  lot("l7", "Victorian Garnet Brooch", { n: 40, code: "cancelled", artist: "Ada Lovelace", ends: "2026-12-09T19:00:00Z" }),
];
const lotCounts = { all: 47, draft: 6, upcoming: 12, live: 21, ended: 7, withdrawn: 1, ending: 4, attention: 3 };
function Lots() {
  const failed = mode === "error";
  const empty = mode === "empty";
  const lenses = lotLensItems({}, 0, empty ? "withdrawn" : "all");
  const withBadges = applyLotsLensBadges(lenses, failed ? null : empty ? { ...lotCounts, upcoming: 0, withdrawn: 0 } : lotCounts);
  const summary = { ...EMPTY_ADMIN_LOTS_LIST_SUMMARY, liveCount: 21, draftCount: 6, endingSoonCount: 4, needsAttentionCount: 3, totalHammerValue: "1604812", lensCounts: lotCounts };
  return <LotsStaffList rows={failed || empty ? [] : lotRows} search={empty ? { lens: "withdrawn" } : {}} views={lotsViews(withBadges)}
    activeLens={empty ? "withdrawn" : "all"} attention={empty || failed ? [] : lotsAttention({}, { withdrawalsPending: 1, draftsMissingPhotos: 3 })}
    metrics={lotsMetrics(summary)} metricsPeriod="All lots" filterChips={[]} filterOptions={{ sales: [], artists: [], categories: [] }}
    pageSize={50} pagination={null} canManageCatalog canManageAuction canDecideWithdrawals exportFilters={{}}
    listError={failed ? "We couldn't load the lots." : null} filtered={false} />;
}

function App() {
  if (mode === "loading") {
    return screen === "lots"
      ? <ListPageSkeleton title="Lots" description="Publish, schedule and triage catalogue lots. Open a lot to see it beside the list." columns={["Lot", "Sale", "Status", "Estimate", "Hammer", "Ends"]} />
      : <ListPageSkeleton title="Sales" columns={["Sale", "Status", "Format", "Lots", "Opens"]} metrics={4} />;
  }
  return screen === "lots" ? <Lots /> : <Sales />;
}
createRoot(document.getElementById("root")).render(
  <StaffTooltipProvider><div className="bg-staff-canvas p-4 md:p-6"><App /></div></StaffTooltipProvider>);
`;
const entryFile = path.join(WEB, ".staff-lists-shots-entry.tsx");
try {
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
    for (const width of [1440, 375]) {
      for (const screen of ["sales", "lots"]) {
        for (const mode of ["list", "empty", "loading", "error"]) {
          const ctx = await browser.newContext({
            viewport: { width, height: 900 },
            deviceScaleFactor: 1,
            colorScheme: theme,
          });
          const p = await ctx.newPage();
          p.on("pageerror", (e) => console.error("page error:", e.message));
          await p.goto(`file://${path.join(work, file)}?screen=${screen}&mode=${mode}`);
          await p.evaluate(() => document.fonts.ready);
          await p.waitForTimeout(250);
          const overflow = await p.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          if (overflow > 0)
            console.error(`horizontal overflow ${overflow}px: ${screen} ${mode} ${width} ${theme}`);
          await p.screenshot({
            path: path.join(outDir, `${screen}-${mode}-${width}-${theme}.png`),
            fullPage: true,
          });
          await ctx.close();
        }
      }
    }
  }
  await browser.close();
} finally {
  rmSync(entryFile, { force: true });
  rmSync(work, { recursive: true, force: true });
}
