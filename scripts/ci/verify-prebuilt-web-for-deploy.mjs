#!/usr/bin/env node
/**
 * Fail closed before App Platform pin when DOCR does not have the expected web image.
 *
 * By default the rolling tag must also resolve to the same digest as the SHA tag.
 * `--sha-only` skips that rolling-tag comparison, for plan previews that run before
 * the rolling tag is moved.
 */
import { pathToFileURL } from "node:url";
import { digestForTag, listTags, waitForShaTag, waitForTagDigest } from "./registry-tag-poll.mjs";

export function parseArgs(argv) {
  let environment;
  let sha;
  let shaOnly = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--environment") {
      environment = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg === "--sha") {
      sha = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg === "--sha-only") {
      shaOnly = true;
    }
  }
  if (!environment || !/^(test|prod)$/.test(environment)) {
    throw new Error("--environment must be test or prod");
  }
  if (!sha || !/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error("--sha must be a 40-char commit SHA");
  }
  return { environment, sha, shaOnly };
}

async function main() {
  const { environment, sha, shaOnly } = parseArgs(process.argv.slice(2));
  const repository = `lax-${environment}-web`;
  let tags = listTags(repository);
  let shaDigest = digestForTag(tags, sha);
  if (!shaDigest) {
    shaDigest = await waitForShaTag(repository, sha, { maxAttempts: 12, initialDelayMs: 5_000 });
    tags = listTags(repository);
  }
  if (shaOnly) {
    console.log(`${repository}:${sha} exists (${shaDigest})`);
    return;
  }
  const rollingDigest = digestForTag(tags, environment);
  if (rollingDigest !== shaDigest) {
    await waitForTagDigest(repository, environment, shaDigest, {
      maxAttempts: 6,
      initialDelayMs: 2_000,
    });
  }
  console.log(`${repository}:${sha} and :${environment} resolve to ${shaDigest}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
