import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { findViolations } from "./verify-managed-db-access-usage.mjs";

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
  const result = spawnSync("node", ["scripts/ci/verify-managed-db-access-usage.mjs"], {
    encoding: "utf8",
    cwd: process.cwd(),
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
