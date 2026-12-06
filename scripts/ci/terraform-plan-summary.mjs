#!/usr/bin/env node
// Turns `terraform show -json <plan>` into a neutral summary that is safe for public logs:
// counts per action only, never resource addresses, types, attribute values or diffs.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function summarizePlan(plan) {
  const counts = { create: 0, update: 0, replace: 0, delete: 0, noop: 0 };
  for (const change of plan?.resource_changes ?? []) {
    const actions = change?.change?.actions ?? [];
    if (actions.includes("create") && actions.includes("delete")) counts.replace += 1;
    else if (actions.includes("create")) counts.create += 1;
    else if (actions.includes("update")) counts.update += 1;
    else if (actions.includes("delete")) counts.delete += 1;
    else if (actions.includes("no-op")) counts.noop += 1;
  }
  return counts;
}

export function formatSummary(counts) {
  return `create ${counts.create}, update ${counts.update}, replace ${counts.replace}, delete ${counts.delete}, no-op ${counts.noop}`;
}

function main(argv) {
  const planJsonPath = argv[0];
  if (!planJsonPath) {
    throw new Error("Usage: node scripts/ci/terraform-plan-summary.mjs <plan.json>");
  }
  let plan;
  try {
    plan = JSON.parse(readFileSync(planJsonPath, "utf8"));
  } catch {
    throw new Error("Could not read the Terraform JSON plan");
  }
  console.log(formatSummary(summarizePlan(plan)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Plan summary failed");
    process.exit(1);
  }
}
