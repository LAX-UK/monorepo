#!/usr/bin/env node
/**
 * Runs Lighthouse CI on the Bid homepage in each home state, on a mobile and a desktop profile,
 * against a stack that is already seeded and running (docs/design/bid-home-ux.md, H14).
 * One server serves every state: the seeded sales are moved into each state in turn
 * (state-plan.mjs) and the page is measured once it shows that state. Every state is measured
 * before the run fails, so one miss never hides another.
 *
 * Needs DATABASE_URL (owner role) and CHROME_PATH; PLAYWRIGHT_BASE_URL defaults to :3000.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { HOME_STATES, PROFILES, assertionLevel, assertionsFor } from "./budget.mjs";
import { planHomeState } from "./state-plan.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const baseUrl = (process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const outRoot = join(repoRoot, ".lighthouseci", "home");
/** The home page's cached sale reads last 60s; a new state shows once they are refreshed. */
const STATE_WAIT_MS = 180_000;
const STATE_POLL_MS = 5_000;
const RUNS = 3;

async function moveSalesTo(state) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("begin");
    // The sale's own status triggers guard real transitions; this only rewrites seed data.
    await client.query("set local session_replication_role = replica");
    const { rows } = await client.query(
      `select id from sale where is_test = false and status in ('active', 'scheduled', 'ended')
       order by id`,
    );
    const plan = planHomeState(
      state,
      rows.map((row) => row.id),
      new Date(),
    );
    for (const sale of plan) {
      await client.query(
        "update sale set status = $2, start_time = $3, end_time = $4 where id = $1",
        [sale.id, sale.status, sale.startTime, sale.endTime],
      );
    }
    await client.query("commit");
    return plan.length;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    await client.end();
  }
}

async function waitForState(state) {
  const deadline = Date.now() + STATE_WAIT_MS;
  while (Date.now() < deadline) {
    const res = await fetch(`${baseUrl}/`).catch(() => null);
    const html = res?.ok ? await res.text() : "";
    if (html.includes(`data-home-state="${state}"`)) return;
    await sleep(STATE_POLL_MS);
  }
  throw new Error(`The home page did not reach the ${state} state within ${STATE_WAIT_MS / 1000}s`);
}

function lhciConfig(state, profile, outputDir) {
  return {
    ci: {
      collect: {
        url: [`${baseUrl}/`],
        numberOfRuns: RUNS,
        settings: {
          onlyCategories: ["performance"],
          chromeFlags: "--no-sandbox --headless=new",
          ...(profile === "desktop" ? { preset: "desktop" } : {}),
        },
      },
      assert: { assertions: assertionsFor(state, profile) },
      upload: { target: "filesystem", outputDir },
    },
  };
}

function measure(state, profile) {
  const dir = join(outRoot, `${state}-${profile}`);
  mkdirSync(dir, { recursive: true });
  const configPath = join(dir, "lighthouserc.json");
  writeFileSync(configPath, JSON.stringify(lhciConfig(state, profile, join(dir, "reports"))));
  const label = `${state}/${profile}${assertionLevel(state, profile) === "warn" ? " (report-only)" : ""}`;
  console.log(`\n=== Lighthouse: ${label} ===`);
  const result = spawnSync("pnpm", ["exec", "lhci", "autorun", `--config=${configPath}`], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  return result.status === 0;
}

const states = process.argv.slice(2).length > 0 ? process.argv.slice(2) : HOME_STATES;
const failures = [];
for (const state of states) {
  const moved = await moveSalesTo(state);
  console.log(`Moved ${moved} sale(s) into the ${state} state; waiting for the page.`);
  await waitForState(state);
  for (const profile of PROFILES) {
    if (!measure(state, profile)) failures.push(`${state}/${profile}`);
  }
}

if (failures.length > 0) {
  console.error(`\nOver the speed budget: ${failures.join(", ")}`);
  process.exit(1);
}
console.log("\nEvery state is inside the speed budget.");
