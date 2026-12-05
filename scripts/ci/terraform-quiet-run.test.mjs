import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import test from "node:test";
import { safeSummaryLines, stripAnsi } from "./terraform-quiet-run.mjs";

const script = resolve(import.meta.dirname, "terraform-quiet-run.mjs");

function fixture({ terraformBody, awsExit = 0 }) {
  const directory = mkdtempSync(join(tmpdir(), "terraform-quiet-"));
  for (const [name, body] of [
    ["terraform", terraformBody],
    ["aws", `echo "$@" >> '${join(directory, "aws-calls.txt")}'\nexit ${awsExit}`],
  ]) {
    writeFileSync(join(directory, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(directory, name), 0o755);
  }
  return directory;
}

function runQuiet(directory, extraArgs = [], command = ["terraform", "plan"]) {
  return spawnSync(
    process.execPath,
    [
      script,
      "--label",
      "plan",
      "--output",
      join(directory, "console.log"),
      ...extraArgs,
      "--",
      ...command,
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${directory}${delimiter}${process.env.PATH ?? ""}`,
        GITHUB_RUN_ID: "9",
      },
    },
  );
}

test("keeps only fixed count lines from console output", () => {
  assert.deepEqual(
    safeSummaryLines(
      [
        "  # module.x.thing.y will be updated in-place",
        '      ~ token = "attribute-value"',
        "Plan: 1 to add, 2 to change, 0 to destroy.",
        "Apply complete! Resources: 1 added, 2 changed, 0 destroyed.",
      ].join("\n"),
    ),
    [
      "Plan: 1 to add, 2 to change, 0 to destroy.",
      "Apply complete! Resources: 1 added, 2 changed, 0 destroyed.",
    ],
  );
});

test("a successful run prints counts, not the resource diff, and keeps the full output in the file", () => {
  const directory = fixture({
    terraformBody:
      "echo '  # module.secret.thing will be created'; echo '  + token = \"attribute-value\"'; echo 'Plan: 1 to add, 0 to change, 0 to destroy.'",
  });
  try {
    const result = runQuiet(directory, ["--state-key", "persistent-test"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Plan: 1 to add, 0 to change, 0 to destroy\./);
    assert.match(result.stdout, /stored privately under key: persistent-test\/plans\//);
    assert.doesNotMatch(result.stdout + result.stderr, /module\.secret|attribute-value/);
    assert.match(readFileSync(join(directory, "console.log"), "utf8"), /attribute-value/);
    assert.match(readFileSync(join(directory, "aws-calls.txt"), "utf8"), /-console\.log/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a failed run prints a fixed message, never Terraform's error text, and keeps the exit code", () => {
  const directory = fixture({
    terraformBody: 'echo "Error: invalid value attribute-value for module.secret" >&2; exit 1',
  });
  try {
    const result = runQuiet(directory, ["--state-key", "persistent-test"]);
    assert.equal(result.status, 1);
    assert.match(
      result.stdout,
      /Terraform plan failed\. Diagnostic output is withheld from the public log and stored privately/,
    );
    assert.doesNotMatch(result.stdout + result.stderr, /attribute-value|module\.secret|Error:/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("exit code 2 is a success only when listed, and the real code is recorded", () => {
  const directory = fixture({
    terraformBody: "echo 'Plan: 1 to add, 0 to change, 0 to destroy.'; exit 2",
  });
  try {
    const accepted = runQuiet(directory, ["--ok-codes", "0,2"]);
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.match(accepted.stdout, /finished \(exit code 2\)/);
    const codeFile = join(directory, "code.txt");
    runQuiet(directory, ["--ok-codes", "0,2", "--exit-code-file", codeFile]);
    assert.equal(readFileSync(codeFile, "utf8").trim(), "2");
    const rejected = runQuiet(directory);
    assert.equal(rejected.status, 2);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a private-store failure fails a successful run unless best effort is requested", () => {
  const directory = fixture({ terraformBody: "echo ok", awsExit: 1 });
  try {
    assert.notEqual(runQuiet(directory, ["--state-key", "k"]).status, 0);
    const lenient = runQuiet(directory, ["--state-key", "k", "--best-effort-store"]);
    assert.equal(lenient.status, 0);
    assert.match(lenient.stdout, /::warning::/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a command that cannot start is reported without detail", () => {
  const directory = fixture({ terraformBody: "echo ok" });
  try {
    const result = runQuiet(directory, [], ["no-such-terraform-binary"]);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /Terraform plan failed/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("coloured count lines are still recognised", () => {
  assert.equal(stripAnsi("\u001b[1mPlan:\u001b[0m 1 to add"), "Plan: 1 to add");
});

test("coloured output does not defeat the count-line filter", () => {
  const directory = fixture({
    terraformBody: "printf '\\033[1mPlan: 1 to add, 0 to change, 0 to destroy.\\033[0m\\n'",
  });
  try {
    const result = runQuiet(directory);
    assert.match(result.stdout, /^Plan: 1 to add, 0 to change, 0 to destroy\.$/m);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
