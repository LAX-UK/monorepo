import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { findViolations } from "./verify-managed-db-access-usage.mjs";

const SCRIPT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "verify-managed-db-access-usage.mjs",
);
const USES = "./.github/actions/managed-db-access";
const workflow = (withBlock, on = { workflow_dispatch: null }) => ({
  path: "w.yml",
  doc: { on, jobs: { j: { steps: [{ uses: USES, with: withBlock }] } } },
});
const secrets = { "cluster-id": "${{ secrets.DB_CLUSTER }}", token: "${{ secrets.DB_TOKEN }}" };

test("accepts both inputs passed directly from secrets", () => {
  assert.deepEqual(findViolations([workflow(secrets)]), []);
  assert.deepEqual(
    findViolations([workflow({ "cluster-id": "${{secrets.A}}", token: "${{ secrets.B }}" })]),
    [],
  );
});

test("rejects vars, literals, step outputs, inputs and mixed expressions", () => {
  for (const value of [
    "${{ vars.CLUSTER }}",
    "abc-123",
    "${{ steps.x.outputs.id }}",
    "${{ inputs.cluster }}",
    "${{ secrets.A }}-suffix",
    "${{ secrets.A || vars.B }}",
  ]) {
    const violations = findViolations([workflow({ ...secrets, "cluster-id": value })]);
    assert.equal(violations.length, 1, value);
    assert.match(violations[0], /cluster-id/);
  }
});

test("rejects a token that is not a secret or is missing", () => {
  assert.equal(
    findViolations([workflow({ "cluster-id": secrets["cluster-id"], token: "x" })]).length,
    1,
  );
  assert.equal(findViolations([workflow({ "cluster-id": secrets["cluster-id"] })]).length, 1);
});

test("rejects use from a pull_request_target workflow in any trigger form", () => {
  for (const on of [
    { pull_request_target: {} },
    ["push", "pull_request_target"],
    "pull_request_target",
  ]) {
    const violations = findViolations([workflow(secrets, on)]);
    assert.equal(violations.length, 1);
    assert.match(violations[0], /pull_request_target/);
  }
});

test("rejects use from a workflow_run or pull_request workflow", () => {
  for (const name of ["workflow_run", "pull_request"]) {
    for (const on of [{ [name]: {} }, ["push", name], name]) {
      const violations = findViolations([workflow(secrets, on)]);
      assert.equal(violations.length, 1);
      assert.match(violations[0], new RegExp(name));
    }
  }
});

describe("reusable workflows", () => {
  const callee = {
    path: ".github/workflows/callee.yml",
    doc: {
      on: { workflow_call: {} },
      jobs: { j: { steps: [{ uses: USES, with: secrets }] } },
    },
  };
  const caller = (
    on,
    uses = "./.github/workflows/callee.yml",
    path = ".github/workflows/c.yml",
  ) => ({
    path,
    doc: { on, jobs: { call: { uses } } },
  });

  it("accepts trusted callers and a workflow with no caller", () => {
    assert.deepEqual(findViolations([callee]), []);
    assert.deepEqual(
      findViolations([callee, caller({ workflow_dispatch: null, schedule: [] })]),
      [],
    );
  });

  it("rejects a caller triggered by an untrusted event", () => {
    for (const name of ["pull_request_target", "workflow_run", "pull_request"]) {
      const violations = findViolations([callee, caller({ [name]: {} })]);
      assert.equal(violations.length, 1, name);
      assert.match(violations[0], /c\.yml/);
      assert.match(violations[0], new RegExp(name));
    }
  });

  it("finds callers through a differently spelled path", () => {
    const violations = findViolations([
      callee,
      caller({ pull_request: {} }, "./.github/workflows/../workflows/callee.yml"),
    ]);
    assert.equal(violations.length, 1);
  });

  it("follows callers of callers", () => {
    const middle = {
      path: ".github/workflows/middle.yml",
      doc: {
        on: { workflow_call: {} },
        jobs: { call: { uses: "./.github/workflows/callee.yml" } },
      },
    };
    const top = caller(
      { workflow_run: {} },
      "./.github/workflows/middle.yml",
      ".github/workflows/top.yml",
    );
    const violations = findViolations([callee, middle, top]);
    assert.equal(violations.length, 1);
    assert.match(violations[0], /top\.yml/);
  });

  it("does not loop on workflows that call each other", () => {
    const a = {
      path: ".github/workflows/a.yml",
      doc: { on: { workflow_call: {} }, jobs: { x: { uses: "./.github/workflows/callee.yml" } } },
    };
    const b = {
      path: ".github/workflows/b.yml",
      doc: { on: { workflow_call: {} }, jobs: { x: { uses: "./.github/workflows/a.yml" } } },
    };
    const looped = {
      ...callee,
      doc: {
        ...callee.doc,
        jobs: { ...callee.doc.jobs, y: { uses: "./.github/workflows/b.yml" } },
      },
    };
    assert.deepEqual(findViolations([looped, a, b]), []);
  });
});

describe("uses paths", () => {
  it("recognises the action through any spelling of its path", () => {
    for (const uses of [
      "./.github/actions/managed-db-access/",
      ".github/actions/managed-db-access",
      "./.github/actions/../actions/managed-db-access",
      "./.github/actions/managed-db-access@main",
      "owner/repo/.github/actions/managed-db-access@v1",
    ]) {
      const doc = { on: "push", jobs: { j: { steps: [{ uses, with: { token: "x" } }] } } };
      assert.equal(findViolations([{ path: "w.yml", doc }]).length > 0, true, uses);
    }
  });

  it("does not mistake a similarly named action for it", () => {
    const doc = {
      on: "pull_request",
      jobs: { j: { steps: [{ uses: "./.github/actions/managed-db-access-other" }] } },
    };
    assert.deepEqual(findViolations([{ path: "w.yml", doc }]), []);
  });
});

test("scans both action.yml and action.yaml in an action directory", () => {
  const root = mkdtempSync(join(tmpdir(), "usage-"));
  try {
    mkdirSync(join(root, ".github/workflows"), { recursive: true });
    mkdirSync(join(root, ".github/actions/wrapper"), { recursive: true });
    const wrapper = [
      "runs:",
      "  using: composite",
      "  steps:",
      "    - uses: ./.github/actions/managed-db-access",
      "      with:",
      "        cluster-id: x",
      "        token: x",
      "",
    ].join("\n");
    writeFileSync(join(root, ".github/actions/wrapper/action.yaml"), wrapper);
    const result = spawnSync("node", [SCRIPT], { encoding: "utf8", cwd: root });
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.match(result.stderr, /action\.yaml/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ignores workflows that do not use the action", () => {
  const doc = {
    on: { pull_request_target: {} },
    jobs: { j: { steps: [{ uses: "actions/checkout@v4" }] } },
  };
  assert.deepEqual(findViolations([{ path: "x.yml", doc }]), []);
});

test("checks composite actions that wrap it", () => {
  const doc = {
    runs: {
      steps: [
        { uses: USES, with: { "cluster-id": "${{ inputs.id }}", token: "${{ secrets.T }}" } },
      ],
    },
  };
  assert.equal(findViolations([{ path: "a/action.yml", doc }]).length, 1);
});

test("the repository passes the contract", () => {
  const result = spawnSync("node", [SCRIPT], {
    encoding: "utf8",
    cwd: process.cwd(),
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
