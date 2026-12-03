#!/usr/bin/env node
import { appendFileSync } from "node:fs";

const TEST_SHOP_URL = "https://test-shop.lax.bid/health/ready";
const TEST_SHOP_ADMIN_URL = "https://test-shop-admin.lax.bid/health/ready";

/**
 * Readiness URL to component, per environment. Only components whose readiness route reports
 * `release` belong here (ws does not, so it is not listed).
 */
const URL_COMPONENT_BY_ENVIRONMENT = {
  test: {
    "https://test-api.lax.bid/health/ready": "api",
    "https://test.lax.bid/api/health/ready": "web",
    "https://test-auth.lax.bid/health/ready": "auth",
    [TEST_SHOP_URL]: "shop",
    [TEST_SHOP_ADMIN_URL]: "shop-admin",
    "https://test-account.lax.bid/health/ready": "account",
    "https://test-art.lax.bid/health/ready": "art",
  },
  prod: {
    "https://api.lax.bid/health/ready": "api",
    "https://lax.bid/api/health/ready": "web",
    "https://auth.lax.bid/health/ready": "auth",
    "https://account.lax.bid/health/ready": "account",
  },
};

const SHOP_STACK_COMPONENTS = ["shop", "shop-api", "shop-identity"];

function urlComponentFor(environment) {
  const map = URL_COMPONENT_BY_ENVIRONMENT[environment];
  if (!map) {
    throw new Error(`Unknown ENVIRONMENT "${environment}" (expected test or prod)`);
  }
  return map;
}

export function shopStackPinned(tagMap, targetSha) {
  return SHOP_STACK_COMPONENTS.some((component) => tagMap[component] === targetSha);
}

export function buildReadinessUrls({ tagMap, targetSha, environment = "test" }) {
  const urlComponent = urlComponentFor(environment);
  const urls = new Set();
  for (const [url, component] of Object.entries(urlComponent)) {
    if (tagMap[component] === targetSha) {
      urls.add(url);
    }
  }
  if (environment === "test") {
    if (shopStackPinned(tagMap, targetSha)) {
      urls.add(TEST_SHOP_URL);
    }
    if (tagMap["shop-admin"] === targetSha) {
      urls.add(TEST_SHOP_ADMIN_URL);
    }
  }
  return [...urls];
}

export function buildExpectedReleases({ tagMap, targetSha, readinessUrls, environment = "test" }) {
  const urlComponent = urlComponentFor(environment);
  const urls = readinessUrls ?? buildReadinessUrls({ tagMap, targetSha, environment });
  /** @type {Record<string, string>} */
  const expected = {};
  for (const url of urls) {
    const component = urlComponent[url];
    if (component && tagMap[component] === targetSha) {
      expected[url] = targetSha;
      continue;
    }
    if (environment === "test" && url === TEST_SHOP_URL && shopStackPinned(tagMap, targetSha)) {
      expected[url] = targetSha;
      continue;
    }
    if (
      environment === "test" &&
      url === TEST_SHOP_ADMIN_URL &&
      tagMap["shop-admin"] === targetSha
    ) {
      expected[url] = targetSha;
    }
  }
  return expected;
}

function main() {
  const targetSha = process.env.TARGET_SHA ?? "";
  const tagMap = JSON.parse(process.env.TAG_MAP ?? "{}");
  const environment = process.env.ENVIRONMENT || "test";
  const mode = process.env.MODE ?? "expected-releases";
  if (mode === "readiness-urls") {
    const urls = buildReadinessUrls({ tagMap, targetSha, environment });
    const json = JSON.stringify(urls);
    process.stdout.write(`${json}\n`);
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `urls=${json}\n`);
    }
    return;
  }
  const readinessUrls = process.env.READINESS_URLS
    ? JSON.parse(process.env.READINESS_URLS)
    : buildReadinessUrls({ tagMap, targetSha, environment });
  const expected = buildExpectedReleases({ tagMap, targetSha, readinessUrls, environment });
  const json = JSON.stringify(expected);
  process.stdout.write(`${json}\n`);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `json<<__EXPECTED_RELEASES__\n${json}\n__EXPECTED_RELEASES__\n`,
    );
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
