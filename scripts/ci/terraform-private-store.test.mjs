import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import test from "node:test";
import { privateObjectKey, privateObjectName } from "./terraform-private-store.mjs";

const script = resolve(import.meta.dirname, "terraform-private-store.mjs");

test("object names carry the UTC timestamp, run id and attempt", () => {
  const env = { GITHUB_RUN_ID: "123", GITHUB_RUN_ATTEMPT: "2" };
  const now = new Date("2026-12-05T10:11:12.345Z");
  assert.equal(privateObjectName(env, "", "txt", now), "20261205T101112Z-123-2.txt");
  assert.equal(privateObjectName(env, "json", "json", now), "20261205T101112Z-123-2-json.json");
  assert.equal(privateObjectKey("ephemeral-test", "x.txt"), "ephemeral-test/plans/x.txt");
});

function withFakeAws(exitCode, body) {
  const directory = mkdtempSync(join(tmpdir(), "terraform-store-"));
  const calls = join(directory, "calls.txt");
  const aws = join(directory, "aws");
  writeFileSync(aws, `#!/bin/sh\necho "$@" >> '${calls}'\n${body}\nexit ${exitCode}\n`);
  chmodSync(aws, 0o755);
  writeFileSync(join(directory, "plan.txt"), "plan");
  return { directory, calls, file: join(directory, "plan.txt") };
}

function store(fake, extraEnv = {}) {
  return spawnSync(
    process.execPath,
    [
      script,
      "--state-key",
      "persistent-test",
      "--file",
      fake.file,
      "--label",
      "json",
      "--ext",
      "json",
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${fake.directory}${delimiter}${process.env.PATH ?? ""}`,
        GITHUB_RUN_ID: "77",
        GITHUB_RUN_ATTEMPT: "1",
        ...extraEnv,
      },
    },
  );
}

test("uploads to the private state bucket and prints the key only", () => {
  const fake = withFakeAws(0, "");
  try {
    const result = store(fake);
    assert.equal(result.status, 0, result.stderr);
    const call = readFileSync(fake.calls, "utf8");
    assert.match(
      call,
      /--endpoint-url https:\/\/lon1\.digitaloceanspaces\.com s3 cp .*plan\.txt s3:\/\/lax-tf-state\/persistent-test\/plans\/\d{8}T\d{6}Z-77-1-json\.json/,
    );
    assert.match(
      result.stdout,
      /Stored privately under key: persistent-test\/plans\/\d{8}T\d{6}Z-77-1-json\.json/,
    );
    assert.doesNotMatch(result.stdout, /lax-tf-state/);
  } finally {
    rmSync(fake.directory, { recursive: true, force: true });
  }
});

test("honours STATE_BUCKET_NAME", () => {
  const fake = withFakeAws(0, "");
  try {
    store(fake, { STATE_BUCKET_NAME: "other-bucket" });
    assert.match(readFileSync(fake.calls, "utf8"), /s3:\/\/other-bucket\//);
  } finally {
    rmSync(fake.directory, { recursive: true, force: true });
  }
});

test("fails when the upload fails", () => {
  const fake = withFakeAws(1, "echo upload denied >&2");
  try {
    const result = store(fake);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Could not store json output privately/);
  } finally {
    rmSync(fake.directory, { recursive: true, force: true });
  }
});
