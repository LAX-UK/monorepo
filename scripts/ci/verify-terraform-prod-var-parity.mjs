#!/usr/bin/env node
// Fails when terraform-plan-prod.yml and terraform-apply-prod.yml pass different TF_VAR_* sets,
// so a prod plan always shows what apply will do. Vars come from YAML env: blocks (name and value
// compared) and from run-time $GITHUB_ENV exports (name only, the value is computed in shell).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const RUNTIME_VALUE = "<runtime>";

export function tfVars(text) {
  const out = new Map();
  for (const m of text.matchAll(/^\s*(TF_VAR_[A-Za-z0-9_]+):\s*(.*)$/gm))
    out.set(m[1], m[2].trim());
  for (const m of text.matchAll(/(TF_VAR_[A-Za-z0-9_]+)=.*>>\s*"?\$GITHUB_ENV/g)) {
    if (!out.has(m[1])) out.set(m[1], RUNTIME_VALUE);
  }
  return out;
}

export function diffTfVars(plan, apply) {
  const p = tfVars(plan);
  const a = tfVars(apply);
  const missingInPlan = [...a.keys()].filter((k) => !p.has(k));
  const missingInApply = [...p.keys()].filter((k) => !a.has(k));
  const valueDrift = [...p.keys()].filter((k) => a.has(k) && p.get(k) !== a.get(k));
  return { missingInPlan, missingInApply, valueDrift };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (f) =>
    readFileSync(new URL(`../../.github/workflows/${f}`, import.meta.url), "utf8");
  const d = diffTfVars(read("terraform-plan-prod.yml"), read("terraform-apply-prod.yml"));
  const bad = Object.entries(d).filter(([, v]) => v.length);
  if (bad.length) {
    for (const [k, v] of bad) console.error(`${k}: ${v.join(", ")}`);
    process.exit(1);
  }
  console.log("terraform prod plan/apply TF_VAR parity OK");
}
