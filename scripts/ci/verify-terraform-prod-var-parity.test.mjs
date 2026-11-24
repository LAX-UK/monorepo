import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { diffTfVars } from "./verify-terraform-prod-var-parity.mjs";

const read = (f) => readFileSync(new URL(`../../.github/workflows/${f}`, import.meta.url), "utf8");

test("repo plan and apply workflows pass the same TF vars", () => {
  const d = diffTfVars(read("terraform-plan-prod.yml"), read("terraform-apply-prod.yml"));
  assert.deepEqual(d, { missingInPlan: [], missingInApply: [], valueDrift: [] });
});

test("detects a var missing from plan", () => {
  const d = diffTfVars("      TF_VAR_a: 1\n", "      TF_VAR_a: 1\n      TF_VAR_b: 2\n");
  assert.deepEqual(d.missingInPlan, ["TF_VAR_b"]);
});

test("detects value drift and ignores image tags", () => {
  const d = diffTfVars(
    "      TF_VAR_a: 1\n      TF_VAR_x_image_tag: a\n",
    "      TF_VAR_a: 2\n      TF_VAR_x_image_tag: b\n",
  );
  assert.deepEqual(d.valueDrift, ["TF_VAR_a"]);
  assert.deepEqual(d.missingInPlan, []);
});
