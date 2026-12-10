import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { dropApiCatalogueCacheAt } from "../home-lighthouse/api-cache.mjs";
import { purgeHomeCache } from "../home-lighthouse/cache.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const require = createRequire(join(repoRoot, "apps/web/package.json"));
const { chromium } = require("@playwright/test");

const base = "http://localhost:3000";
const out = "/tmp/atg-shots";
mkdirSync(out, { recursive: true });
const DAY = 86_400_000;
const HOUR = 3_600_000;

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const { rows: sales } = await client.query(
  "select id from sale where is_test = false and deleted_at is null order by id",
);
if (sales.length < 3) throw new Error(`need 3 seeded sales, found ${sales.length}`);
const [leadId, atgId, nextId, ...rest] = sales.map((r) => r.id);
const { rows: lots } = await client.query(
  "select id from lot where sale_id = $1 and status not in ('draft','cancelled','voided') order by lot_number limit 8",
  [atgId],
);
if (lots.length < 2) throw new Error(`ATG sale has ${lots.length} lots`);
console.log("lead", leadId, "atg", atgId, "lots", lots.length);

// start/end offsets in ms, remote status and lot outcome per phase
const PHASES = {
  before: { start: 3 * DAY, end: 10 * DAY, remote: "published", lot: null },
  live: { start: -1 * DAY, end: 2 * DAY, remote: "published", lot: null },
  alsolive: { start: -1 * DAY, end: 10 * DAY, remote: "published", lot: null },
  closing: { start: -8 * DAY, end: -2 * HOUR, remote: "published", lot: null },
  finished: { start: -8 * DAY, end: -2 * HOUR, remote: "published", lot: "ended" },
  ended: { start: -9 * DAY, end: -2 * DAY, remote: "closed", lot: "ended" },
};

async function setPhase(name) {
  const p = PHASES[name];
  const now = Date.now();
  await client.query("begin");
  const upd = (id, status, s, e) =>
    client.query("update sale set status=$2, start_time=$3, end_time=$4 where id=$1", [
      id,
      status,
      new Date(now + s),
      new Date(now + e),
    ]);
  await upd(leadId, "active", -2 * DAY, name === "alsolive" ? 3 * DAY : 5 * DAY);
  await upd(atgId, "draft", p.start, p.end);
  await upd(nextId, "scheduled", 5 * DAY, 12 * DAY);
  for (const id of rest) await upd(id, "ended", -40 * DAY, -30 * DAY);
  await client.query(
    `insert into atg_auction_link (sale_id, atg_auction_id, remote_status, distribution, white_label_url, saleroom_url, published_at, closed_at)
     values ($1, 'atg-demo', $2, 'public_marketplace', 'https://auctions.lax.bid/auctions/demo', $3, now(), $4)
     on conflict (sale_id) do update set remote_status = excluded.remote_status, distribution = 'public_marketplace',
       white_label_url = excluded.white_label_url, saleroom_url = excluded.saleroom_url, closed_at = excluded.closed_at`,
    [
      atgId,
      p.remote,
      p.remote === "closed" ? "https://www.the-saleroom.com/demo" : null,
      p.remote === "closed" ? new Date(now + p.end) : null,
    ],
  );
  // Lots of an ATG-run sale are drafts on lax bid; that is what tags them as run on ATG.
  await client.query("update lot set status = 'draft' where sale_id = $1", [atgId]);
  await client.query("delete from atg_lot_link where sale_id = $1", [atgId]);
  let i = 0;
  for (const lot of lots) {
    const sold = p.lot === "ended" ? i % 2 === 0 : null;
    const status = p.lot === "ended" ? (sold ? "4" : "2") : "1";
    await client.query(
      `insert into atg_lot_link (lot_id, sale_id, atg_lot_id, number_of_bids, sold, hammer_price, status)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [lot.id, atgId, `atg-lot-${i}`, 3, sold, sold ? "4200.00" : null, status],
    );
    i += 1;
  }
  await client.query("commit");
  await dropApiCatalogueCacheAt(process.env.REDIS_URL);
  await purgeHomeCache({ baseUrl: base, secret: process.env.WEB_REVALIDATE_SECRET });
  await new Promise((r) => setTimeout(r, 3000));
  if (name === "live" || name === "alsolive") {
    for (let i = 0; i < 30; i += 1) {
      const html = await (await fetch(`${base}/`)).text();
      if (html.includes("Spring Contemporary Evening Sale")) {
        console.log(name, "home shows the ATG sale after", i, "tries");
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    console.log(name, "home never showed the ATG sale");
  }
}

const browser = await chromium.launch();
const VIEWS = [
  { name: "1440", width: 1440, height: 1000 },
  { name: "375", width: 375, height: 812 },
];
const THEMES = ["light", "dark"];

async function shoot(page, file, opts = {}) {
  try {
    await page.screenshot({ path: `${out}/${file}.png`, ...opts });
  } catch (err) {
    console.log("shot failed", file, String(err).slice(0, 200));
  }
}

for (const phase of Object.keys(PHASES)) {
  await setPhase(phase);
  for (const view of VIEWS) {
    for (const theme of THEMES) {
      const ctx = await browser.newContext({
        viewport: { width: view.width, height: view.height },
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      await ctx.addInitScript((t) => {
        try {
          localStorage.setItem("theme", t);
        } catch {}
      }, theme);
      const page = await ctx.newPage();
      const tag = `${phase}-${view.name}-${theme}`;
      const go = async (path) => {
        let res = await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
        for (let i = 0; i < 4; i += 1) {
          const text = await page.locator("body").innerText();
          if (!/temporarily unavailable/i.test(text)) break;
          console.log(tag, path, "unavailable, retry", i);
          await page.waitForTimeout(8000);
          res = await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
        }
        console.log(tag, path, res?.status());
        await page.waitForTimeout(500);
      };
      await go(`/sales/atg/${atgId}`);
      await shoot(page, `sale-${tag}`);
      const how = page.getByRole("button", { name: /How bidding on .* works/ }).first();
      if (await how.count()) {
        await how.click();
        await page.waitForTimeout(800);
        await shoot(page, `sale-popover-${tag}`);
      } else console.log("no explainer link", tag);
      await go("/sales");
      await shoot(page, `calendar-${tag}`, { fullPage: true });
      await go(`/lot/atg/${lots[0].id}`);
      await shoot(page, `lot-${tag}`);
      const lotHow = page.getByRole("button", { name: /How bidding on .* works/ }).first();
      if (await lotHow.count()) {
        await lotHow.click();
        await page.waitForTimeout(800);
        await shoot(page, `lot-popover-${tag}`);
      }
      await go("/");
      await shoot(page, `home-${tag}`, { fullPage: true });
      await ctx.close();
    }
  }
}
await browser.close();
await client.end();
