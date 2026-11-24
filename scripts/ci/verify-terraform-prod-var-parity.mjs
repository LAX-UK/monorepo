#!/usr/bin/env node
// Fails when terraform-plan-prod.yml and terraform-apply-prod.yml pass different TF_VAR_* sets,
// so a prod plan always shows what apply will do. Image-tag vars are exempt (apply-only inputs).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const EXEMPT = /^TF_VAR_.*_image_tag$/;

export function tfVars(text) {
  const out = new Map();
  for (const m of text.matchAll(/^\s*(TF_VAR_[a-z0-9_]+):\s*(.*)$/gm)) out.set(m[1], m[2].trim());
  return out;
}

export function diffTfVars(plan, apply) {
  const p = tfVars(plan);
  const a = tfVars(apply);
  const missingInPlan = [...a.keys()].filter((k) => !p.has(k) && !EXEMPT.test(k));
  const missingInApply = [...p.keys()].filter((k) => !a.has(k) && !EXEMPT.test(k));
  const valueDrift = [...p.keys()].filter(
    (k) => a.has(k) && !EXEMPT.test(k) && p.get(k) !== a.get(k),
  );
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
