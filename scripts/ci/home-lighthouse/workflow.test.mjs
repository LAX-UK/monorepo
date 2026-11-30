import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ci = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../../../.github/workflows/ci.yml"),
  "utf8",
);

/** The text of one top-level job, up to the next job. */
function job(name) {
  const start = ci.indexOf(`\n  ${name}:\n`);
  assert.notEqual(start, -1, `job ${name} exists`);
  const next = ci.slice(start + 1).search(/\n {2}[a-z][\w-]*:\n/);
  return next === -1 ? ci.slice(start) : ci.slice(start, start + 1 + next);
}

test("the paths filter covers every input that changes what is measured", () => {
  const filter = job("home-lighthouse-paths");
  for (const glob of [
    "apps/web/**",
    "apps/api/**",
    "packages/domain/**",
    "packages/validators/**",
    "packages/types/**",
    "packages/db/**",
    "scripts/ci/start-e2e-web.mjs",
    "scripts/ci/home-lighthouse/**",
  ]) {
    assert.ok(filter.includes(`"${glob}"`), `${glob} is in the filter`);
  }
});

test("the job gives the web app a purge secret and waits with a pinned wait-on", () => {
  const body = job("home-lighthouse");
  assert.match(body, /\n {6}WEB_REVALIDATE_SECRET: \S+/);
  assert.match(body, /wait-on@\d+\.\d+\.\d+ /);
  assert.doesNotMatch(body, /wait-on http/);
});

test("ci-result waits for the filter job as well as the gate", () => {
  const needs = job("ci-result").split("if: always()")[0];
  assert.match(needs, /- home-lighthouse-paths\n/);
  assert.match(needs, /- home-lighthouse\n/);
});

test("the CI script unit tests run every home Lighthouse test, with the domain built first", () => {
  assert.match(ci, /scripts\/ci\/home-lighthouse\/\*\.test\.mjs/);
  assert.ok(
    ci.indexOf("pnpm --filter @auction/domain... build") <
      ci.indexOf("scripts/ci/home-lighthouse/*.test.mjs"),
  );
});

test("the job freezes the planned states: no lifecycle sweep in the API and no worker", () => {
  const body = job("home-lighthouse");
  assert.match(body, /\n {6}LIFECYCLE_EXECUTION_OWNER: worker\n/);
  assert.doesNotMatch(body, /CRON_INTERNAL_SECRET/);
  assert.doesNotMatch(body, /@auction\/worker/);
});

test("the pictures are fixtures, served locally, before the stack starts", () => {
  const body = job("home-lighthouse");
  const point = body.indexOf("node scripts/ci/home-lighthouse/use-fixture-images.mjs");
  const serve = body.indexOf("node scripts/ci/home-lighthouse/fixture-server.mjs");
  const start = body.indexOf("name: Start stack");
  assert.ok(point !== -1 && serve !== -1 && start !== -1);
  assert.ok(
    point < start && serve < start,
    "pictures are set and served before any read is cached",
  );
  assert.match(body, /echo "127\.0\.0\.1 test\.lax\.bid" \| sudo tee -a \/etc\/hosts/);
  assert.match(
    body,
    /NODE_EXTRA_CA_CERTS="\$FIXTURE_CERT_DIR\/cert\.pem" node scripts\/ci\/start-e2e-web\.mjs/,
  );
  assert.match(
    body,
    /NODE_EXTRA_CA_CERTS="\$FIXTURE_CERT_DIR\/cert\.pem" \\\n\s+node scripts\/ci\/home-lighthouse\/run\.mjs/,
  );
});
