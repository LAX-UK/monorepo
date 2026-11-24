#!/usr/bin/env node
/**
 * Runs Lighthouse CI on the Bid homepage in each home state, on a mobile and a desktop profile,
 * against a stack that is already seeded and running (docs/design/bid-home-ux.md, H14).
 * One server serves every state: the seeded sales are moved into each state in turn
 * (state-plan.mjs) and the page is measured once it shows that state. Every state is measured
 * before the run fails, so one miss never hides another.
 *
 * Each measurement must also prove what it measured: the page is polled for its state for the
 * whole Lighthouse run (a change is a failure), and every picture in every report must come from
 * the local fixtures and load (fixtures.mjs). Medians and hosts go to .lighthouseci/home.
 *
 * Needs DATABASE_URL (a role that can update sale), REDIS_URL (the API's), WEB_REVALIDATE_SECRET (the same value the
 * running web app was started with), CHROME_PATH, and the fixture server running with its
 * certificate in NODE_EXTRA_CA_CERTS; PLAYWRIGHT_BASE_URL defaults to :3000.
 */
import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { dropApiCatalogueCacheAt } from "./api-cache.mjs";
import { HOME_STATES, PROFILES, assertionLevel, assertionsFor } from "./budget.mjs";
import { purgeHomeCache } from "./cache.mjs";
import { FIXTURE_HOSTNAME, FIXTURE_IMAGES, missingFixtures } from "./fixtures.mjs";
import { measureStates } from "./measure-states.mjs";
import { moveSalesTo } from "./move-sales.mjs";
import {
  foreignSources,
  imageProblems,
  imageRequestsInReport,
  imageRouteUrlsInHtml,
  imageSourcesInHtml,
  requestHostsInReport,
  sourceHost,
} from "./page-images.mjs";
import { driftFrom, waitForState, watchState } from "./wait-for-state.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const baseUrl = (process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const outRoot = join(repoRoot, ".lighthouseci", "home");
/** After the cache purge the page re-renders on the next request; this only covers a slow render. */
const STATE_WAIT_MS = 60_000;
const RUNS = 3;
const METRICS = ["largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift"];
const summary = [];

async function switchTo(state) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const moved = await moveSalesTo(client, state);
    console.log(`Moved ${moved} sale(s) into the ${state} state; purging the caches.`);
  } finally {
    await client.end();
  }
  const dropped = await dropApiCatalogueCacheAt(process.env.REDIS_URL);
  console.log(`Dropped ${dropped} cached list(s) in the API.`);
  await purgeHomeCache({ baseUrl, secret: process.env.WEB_REVALIDATE_SECRET });
  const html = await waitForState(state, { baseUrl, timeoutMs: STATE_WAIT_MS });
  await assertPicturesLoad(html);
  console.log(`The home page shows the ${state} state.`);
}

/** Every picture the page names is a fixture, and each image-route URL on it answers 200. */
async function assertPicturesLoad(html) {
  const sources = imageSourcesInHtml(html);
  const foreign = foreignSources(sources);
  if (foreign.length > 0) {
    throw new Error(`the page names pictures outside the fixtures: ${foreign.join(", ")}`);
  }
  const routes = imageRouteUrlsInHtml(html);
  if (routes.length === 0) throw new Error("the page names no picture");
  for (const route of routes) {
    const res = await fetch(`${baseUrl}${route}`);
    const type = res.headers.get("content-type") ?? "";
    await res.arrayBuffer();
    if (res.status !== 200 || !type.startsWith("image/")) {
      throw new Error(`picture ${route} answered HTTP ${res.status} (${type})`);
    }
  }
  console.log(
    `${routes.length} picture URL(s) on the page answer 200, from ${[...new Set(sources.map(sourceHost))].join(", ")}.`,
  );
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

function lhciAutorun(configPath) {
  return new Promise((resolve) => {
    const child = spawn("pnpm", ["exec", "lhci", "autorun", `--config=${configPath}`], {
      cwd: repoRoot,
      stdio: "inherit",
    });
    child.on("close", (code) => resolve(code === 0));
    child.on("error", () => resolve(false));
  });
}

/** The Lighthouse reports lhci wrote for one pair, read through its manifest. */
function readReports(dir) {
  const manifest = join(dir, "manifest.json");
  if (!existsSync(manifest)) return [];
  return JSON.parse(readFileSync(manifest, "utf8")).map((entry) =>
    JSON.parse(readFileSync(entry.jsonPath, "utf8")),
  );
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function measure(state, profile) {
  const dir = join(outRoot, `${state}-${profile}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const reportsDir = join(dir, "reports");
  const configPath = join(dir, "lighthouserc.json");
  writeFileSync(configPath, JSON.stringify(lhciConfig(state, profile, reportsDir)));
  const label = `${state}/${profile}${assertionLevel(state, profile) === "warn" ? " (report-only)" : ""}`;
  console.log(`\n=== Lighthouse: ${label} ===`);

  const watcher = watchState({ baseUrl });
  const withinBudget = await lhciAutorun(configPath);
  const readings = await watcher.stop();

  const problems = [];
  if (!withinBudget) problems.push("over the speed budget");
  const drift = driftFrom(state, readings);
  if (drift.length > 0) {
    const seen = [...new Set(drift.map((reading) => reading.state))].join(", ");
    problems.push(`state changed during measurement (saw ${seen} at ${drift[0].at})`);
  }
  const reports = readReports(reportsDir);
  problems.push(...imageProblems(reports));

  const imageRequests = reports.flatMap(imageRequestsInReport);
  const row = {
    state,
    profile,
    level: assertionLevel(state, profile),
    runs: reports.length,
    ...Object.fromEntries(
      METRICS.map((id) => [
        id,
        median(reports.map((lhr) => lhr.audits[id]?.numericValue ?? Number.NaN)),
      ]),
    ),
    stateReadings: readings.length,
    statesSeen: [...new Set(readings.map((reading) => reading.state))],
    imageHosts: [...new Set(imageRequests.map((request) => request.host))],
    imageRequests: imageRequests.length,
    imageStatuses: [...new Set(imageRequests.map((request) => request.statusCode))],
    requestHosts: reports.map(requestHostsInReport),
    problems,
  };
  summary.push(row);
  writeFileSync(join(dir, "summary.json"), `${JSON.stringify(row, null, 2)}\n`);
  console.log(
    `${label}: ${readings.length} state reading(s), all ${row.statesSeen.join(", ")}; ` +
      `${row.imageRequests} picture request(s) from ${row.imageHosts.join(", ") || "nowhere"}, HTTP ${row.imageStatuses.join(", ")}`,
  );
  return problems;
}

/** The fixture host must be this machine, and the fixture server must answer for every picture. */
async function assertFixtureServer() {
  const { address } = await lookup(FIXTURE_HOSTNAME);
  if (address !== "127.0.0.1") {
    throw new Error(`${FIXTURE_HOSTNAME} resolves to ${address}, not 127.0.0.1 (hosts entry)`);
  }
  for (const url of FIXTURE_IMAGES) {
    const res = await fetch(url);
    await res.arrayBuffer();
    if (res.status !== 200) throw new Error(`${url} answered HTTP ${res.status}`);
  }
  console.log(`The ${FIXTURE_IMAGES.length} fixture pictures are served from this machine.`);
}

function printSummary() {
  const fmt = (row) =>
    `| ${row.state} | ${row.profile}${row.level === "warn" ? " (report-only)" : ""} | ` +
    `${Math.round(row["largest-contentful-paint"])} | ${Math.round(row["total-blocking-time"])} | ` +
    `${row["cumulative-layout-shift"].toFixed(3)} | ${row.statesSeen.join(", ")} (${row.stateReadings}) | ` +
    `${row.imageHosts.join(", ")} (${row.imageRequests}, HTTP ${row.imageStatuses.join("/")}) |`;
  const table = [
    "| State | Profile | LCP ms | TBT ms | CLS | States seen (readings) | Picture hosts (requests) |",
    "|---|---|---|---|---|---|---|",
    ...summary.map(fmt),
  ].join("\n");
  writeFileSync(join(outRoot, "summary.md"), `${table}\n`);
  writeFileSync(join(outRoot, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`\nMedians of ${RUNS} runs:\n${table}`);
}

const missing = missingFixtures();
if (missing.length > 0) {
  console.error(`Missing fixture pictures in apps/web/public: ${missing.join(", ")}`);
  process.exit(1);
}
try {
  await assertFixtureServer();
} catch (err) {
  console.error(`The fixture pictures are not served locally: ${err.message}`);
  process.exit(1);
}

mkdirSync(outRoot, { recursive: true });
const states = process.argv.slice(2).length > 0 ? process.argv.slice(2) : HOME_STATES;
const failures = await measureStates({ states, profiles: PROFILES, switchTo, measure });
printSummary();

if (failures.length > 0) {
  console.error(`\nThe home page gate failed:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\nEvery state held while it was measured, and every pair is inside the speed budget.");
