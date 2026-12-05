#!/usr/bin/env node
/**
 * Pin every image-based component of the live App Platform spec to one built SHA.
 *
 * The component list comes from the live spec, so a component added to the app is pinned
 * without editing a list here. Prints the tag map as one line of JSON. Fails closed on a bad
 * SHA and on a spec with no registry images. Registry presence is checked separately by
 * verify-prebuilt-images-for-deploy.mjs.
 */
import { pathToFileURL } from "node:url";
import { readAppSpec } from "./assert-app-platform-spec.mjs";

const SHA = /^[0-9a-f]{40}$/;
const KINDS = ["services", "workers", "jobs"];

/**
 * @param {object} spec live app spec
 * @returns {{ name: string, repository: string }[]} components that run a DOCR image
 */
export function listRegistryImageComponents(spec) {
  const components = [];
  for (const kind of KINDS) {
    for (const entry of spec?.[kind] ?? []) {
      const image = entry?.image;
      if (!entry?.name || !image || image.registry_type !== "DOCR") continue;
      components.push({ name: entry.name, repository: image.repository?.trim() ?? "" });
    }
  }
  return components;
}

/** @returns {Record<string, string>} component name to sha, for every DOCR image component */
export function buildProdTagMap(spec, sha) {
  if (!SHA.test(sha ?? "")) {
    throw new Error(`--sha must be a 40-char commit SHA (got "${sha ?? ""}")`);
  }
  const components = listRegistryImageComponents(spec);
  if (components.length === 0) {
    throw new Error("Live app spec has no DOCR image components to pin");
  }
  return Object.fromEntries(components.map(({ name }) => [name, sha]));
}

function parseArgs(argv) {
  let appId = "";
  let sha = "";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--app-id") appId = argv[++i] ?? "";
    if (argv[i] === "--sha") sha = argv[++i] ?? "";
  }
  if (!appId) throw new Error("--app-id is required");
  return { appId, sha };
}

function main() {
  const { appId, sha } = parseArgs(process.argv.slice(2));
  const spec = readAppSpec(appId);
  const tagMap = buildProdTagMap(spec, sha);
  process.stdout.write(`${JSON.stringify(tagMap)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
