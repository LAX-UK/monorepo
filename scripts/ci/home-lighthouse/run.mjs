#!/usr/bin/env node
/**
 * Runs Lighthouse CI on the Bid homepage in each home state, on a mobile and a desktop profile,
 * against a stack that is already seeded and running (docs/design/bid-home-ux.md, H14).
 * One server serves every state: the seeded sales are moved into each state in turn
 * (state-plan.mjs) and the page is measured once it shows that state. Every state is measured
 * before the run fails, so one miss never hides another.
 *
 * Needs DATABASE_URL (a role that can update sale and lot), WEB_REVALIDATE_SECRET (the same value
 * the running web app was started with) and CHROME_PATH; PLAYWRIGHT_BASE_URL defaults to :3000.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { HOME_STATES, PROFILES, assertionLevel, assertionsFor } from "./budget.mjs";
import { purgeHomeCache } from "./cache.mjs";
import { missingFixtures } from "./fixtures.mjs";
import { measureStates } from "./measure-states.mjs";
import { moveSalesTo } from "./move-sales.mjs";
import { waitForState } from "./wait-for-state.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const baseUrl = (process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const outRoot = join(repoRoot, ".lighthouseci", "home");
/** After the cache purge the page re-renders on the next request; this only covers a slow render. */
const STATE_WAIT_MS = 60_000;
const RUNS = 3;

async function switchTo(state) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const moved = await moveSalesTo(client, state);
    console.log(`Moved ${moved} sale(s) into the ${state} state; purging the cache.`);
  } finally {
    await client.end();
  }
  await purgeHomeCache({ baseUrl, secret: process.env.WEB_REVALIDATE_SECRET });
  await waitForState(state, { baseUrl, timeoutMs: STATE_WAIT_MS });
  console.log(`The home page shows the ${state} state.`);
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

const missing = missingFixtures();
if (missing.length > 0) {
  console.error(`Missing fixture pictures in apps/web/public: ${missing.join(", ")}`);
  process.exit(1);
}

const states = process.argv.slice(2).length > 0 ? process.argv.slice(2) : HOME_STATES;
const failures = await measureStates({ states, profiles: PROFILES, switchTo, measure });

if (failures.length > 0) {
  console.error(`\nThe home page gate failed:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\nEvery state is inside the speed budget.");
