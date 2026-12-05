import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import test from "node:test";

const script = resolve(import.meta.dirname, "verify-terraform-plan-safe.mjs");

function verify(resourceChanges, allowed = [], padding = "", report = undefined) {
  const directory = mkdtempSync(join(tmpdir(), "terraform-plan-safe-"));
  try {
    const terraform = join(directory, "terraform");
    writeFileSync(terraform, `#!/bin/sh\ncat '${join(directory, "plan.json")}'\n`);
    chmodSync(terraform, 0o755);
    writeFileSync(
      join(directory, "plan.json"),
      JSON.stringify({ resource_changes: resourceChanges, padding }),
    );
    return spawnSync(process.execPath, [script, "fixture.tfplan"], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${directory}${delimiter}${process.env.PATH ?? ""}`,
        TF_ALLOWED_DELETE_ADDRESSES: JSON.stringify(allowed),
        ...(report ? { TF_PLAN_SAFETY_REPORT: report } : {}),
      },
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("blocks an unapproved deletion", () => {
  const result = verify([{ address: "module.app.resource.old", change: { actions: ["delete"] } }]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /1 blocked deletion or replacement/);
  assert.doesNotMatch(result.stderr, /module\.app/);
});

test("writes blocked addresses only to the private report file", () => {
  const directory = mkdtempSync(join(tmpdir(), "terraform-plan-report-"));
  try {
    const report = join(directory, "report.txt");
    const result = verify(
      [{ address: "module.app.resource.old", change: { actions: ["delete"] } }],
      [],
      "",
      report,
    );
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(result.stderr, /module\.app/);
    assert.match(readFileSync(report, "utf8"), /module\.app\.resource\.old: delete/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("allows only an exact approved deletion", () => {
  const address = 'module.postgres_rbac.postgresql_default_privileges.app_tables["shop_app"]';
  const result = verify([{ address, change: { actions: ["delete"] } }], [address]);
  assert.equal(result.status, 0, result.stderr);
});

test("blocks replacement even when its address is approved for deletion", () => {
  const address = 'module.postgres_rbac.postgresql_default_privileges.app_tables["shop_app"]';
  const result = verify([{ address, change: { actions: ["delete", "create"] } }], [address]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /1 blocked deletion or replacement/);
  assert.doesNotMatch(result.stderr, /app_tables/);
});

test("accepts Terraform JSON plans larger than spawnSync's default buffer", () => {
  const result = verify([], [], "x".repeat(2 * 1024 * 1024));
  assert.equal(result.status, 0, result.stderr);
});
