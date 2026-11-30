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

test("detects value drift", () => {
  const d = diffTfVars("      TF_VAR_a: 1\n", "      TF_VAR_a: 2\n");
  assert.deepEqual(d.valueDrift, ["TF_VAR_a"]);
  assert.deepEqual(d.missingInPlan, []);
});

test("does not exempt image-tag vars", () => {
  const d = diffTfVars("      TF_VAR_a: 1\n", "      TF_VAR_a: 1\n      TF_VAR_x_image_tag: b\n");
  assert.deepEqual(d.missingInPlan, ["TF_VAR_x_image_tag"]);
});

test("detects a run-time $GITHUB_ENV export missing from plan", () => {
  const d = diffTfVars(
    "      TF_VAR_a: 1\n",
    '      TF_VAR_a: 1\n          echo "TF_VAR_b=on" >> "$GITHUB_ENV"\n',
  );
  assert.deepEqual(d.missingInPlan, ["TF_VAR_b"]);
});

test("run-time exports present in both are not drift", () => {
  const w = '          echo "TF_VAR_b=${X}" >> "$GITHUB_ENV"\n';
  const d = diffTfVars(w, w.replace("${X}", "${Y}"));
  assert.deepEqual(d, { missingInPlan: [], missingInApply: [], valueDrift: [] });
});

test("matches upper-case TF_VAR names", () => {
  const d = diffTfVars("", "      TF_VAR_Mixed: 1\n");
  assert.deepEqual(d.missingInPlan, ["TF_VAR_Mixed"]);
});
