#!/usr/bin/env node
// Stores Terraform output in the private state bucket. The repository is public, so full plan
// and console text belongs here, never in public run logs or downloadable artifacts.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const ENDPOINT = "https://lon1.digitaloceanspaces.com";

export function privateObjectName(
  env = process.env,
  label = "",
  extension = "txt",
  now = new Date(),
) {
  const timestamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");
  const suffix = label ? `-${label}` : "";
  return `${timestamp}-${env.GITHUB_RUN_ID ?? "local"}-${env.GITHUB_RUN_ATTEMPT ?? "1"}${suffix}.${extension}`;
}

export function privateObjectKey(stateKey, name) {
  return `${stateKey}/plans/${name}`;
}

/** Uploads `file` and returns the key (without the bucket) it was stored under. */
export function storePrivately({
  stateKey,
  file,
  label = "",
  extension = "txt",
  env = process.env,
  now,
}) {
  const key = privateObjectKey(stateKey, privateObjectName(env, label, extension, now));
  const bucket = env.STATE_BUCKET_NAME || "lax-tf-state";
  const result = spawnSync(
    "aws",
    ["--endpoint-url", ENDPOINT, "s3", "cp", file, `s3://${bucket}/${key}`],
    {
      encoding: "utf8",
      env,
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  if (result.status !== 0) {
    // aws errors name the bucket and key only, never Terraform content.
    throw new Error(
      `Could not store ${label || "plan"} output privately: ${result.stderr?.trim() ?? "aws failed"}`,
    );
  }
  return key;
}

function parseArgs(argv) {
  const options = { label: "", extension: "txt" };
  for (let index = 0; index < argv.length; index += 2) {
    const name = argv[index];
    const value = argv[index + 1];
    if (value === undefined) throw new Error(`Missing value for ${name}`);
    if (name === "--state-key") options.stateKey = value;
    else if (name === "--file") options.file = value;
    else if (name === "--label") options.label = value;
    else if (name === "--ext") options.extension = value;
    else throw new Error(`Unknown option ${name}`);
  }
  if (!options.stateKey || !options.file) {
    throw new Error(
      "Usage: node scripts/ci/terraform-private-store.mjs --state-key <key> --file <path> [--label <text>] [--ext <ext>]",
    );
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const key = storePrivately(parseArgs(process.argv.slice(2)));
    console.log(`Stored privately under key: ${key}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Private store failed");
    process.exit(1);
  }
}
