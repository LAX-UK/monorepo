import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { formatSummary, summarizePlan } from "./terraform-plan-summary.mjs";

const script = resolve(import.meta.dirname, "terraform-plan-summary.mjs");
const change = (...actions) => ({
  address: "module.secret_name.type.instance",
  type: "type",
  change: { actions, after: { token: "attribute-value" } },
});

test("counts each action kind", () => {
  const counts = summarizePlan({
    resource_changes: [
      change("create"),
      change("create"),
      change("update"),
      change("delete", "create"),
      change("create", "delete"),
      change("delete"),
      change("no-op"),
      change("read"),
    ],
  });
  assert.deepEqual(counts, { create: 2, update: 1, replace: 2, delete: 1, noop: 1 });
});

test("an empty or missing plan summarises to zeros", () => {
  const zero = { create: 0, update: 0, replace: 0, delete: 0, noop: 0 };
  assert.deepEqual(summarizePlan({}), zero);
  assert.deepEqual(summarizePlan(null), zero);
});

test("the formatted summary has the fixed neutral shape", () => {
  assert.equal(
    formatSummary({ create: 1, update: 2, replace: 3, delete: 4, noop: 5 }),
    "create 1, update 2, replace 3, delete 4, no-op 5",
  );
});

test("the command line prints counts only, never addresses or values", () => {
  const directory = mkdtempSync(join(tmpdir(), "terraform-plan-summary-"));
  try {
    const file = join(directory, "plan.json");
    writeFileSync(file, JSON.stringify({ resource_changes: [change("update"), change("no-op")] }));
    const result = spawnSync(process.execPath, [script, file], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "create 0, update 1, replace 0, delete 0, no-op 1");
    assert.doesNotMatch(result.stdout + result.stderr, /secret_name|attribute-value|instance/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("an unreadable plan fails without echoing its content", () => {
  const directory = mkdtempSync(join(tmpdir(), "terraform-plan-summary-"));
  try {
    const file = join(directory, "plan.json");
    writeFileSync(file, "not json attribute-value");
    const result = spawnSync(process.execPath, [script, file], { encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(result.stdout + result.stderr, /attribute-value/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
