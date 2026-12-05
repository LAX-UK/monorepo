#!/usr/bin/env node
// Runs a Terraform command without echoing its console output to the public run log.
// Full output goes to a private file and, when requested, to private storage. The log gets only
// the exit status and Terraform's fixed-format count lines. Error text is never printed because
// Terraform diagnostics can quote configuration and attribute values.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { storePrivately } from "./terraform-private-store.mjs";

const SAFE_LINES = [
  /^Plan: \d+ to add, \d+ to change, \d+ to destroy\.$/,
  /^Apply complete! Resources: \d+ added, \d+ changed, \d+ destroyed\.$/,
  /^Destroy complete! Resources: \d+ destroyed\.$/,
  /^No changes\. Your infrastructure matches the configuration\.$/,
];

// Fallback for output coloured despite -no-color, so the count lines still match.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching the ESC byte is the point.
export const stripAnsi = (text) => text.replace(/\u001b\[[0-9;]*m/g, "");

export function safeSummaryLines(output) {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => SAFE_LINES.some((pattern) => pattern.test(line)));
}

export function describeFailure(label, key) {
  return `Terraform ${label} failed. Diagnostic output is withheld from the public log${
    key ? ` and stored privately under key: ${key}` : ""
  }.`;
}

export function run({
  command,
  label,
  outputFile,
  stateKey,
  storeLabel = "console",
  bestEffortStore = false,
  okCodes = [0],
  exitCodeFile,
  env = process.env,
}) {
  const [program, ...args] = command;
  const result = spawnSync(program, args, {
    encoding: "utf8",
    env,
    maxBuffer: 512 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const started = result.error === undefined;
  const code = started ? (result.status ?? 1) : 1;
  const output = started
    ? stripAnsi(`${result.stdout ?? ""}${result.stderr ?? ""}`)
    : "Terraform could not be started.\n";
  writeFileSync(outputFile, output);

  const notes = [];
  let storeFailed = false;
  let key;
  if (stateKey) {
    try {
      key = storePrivately({
        stateKey,
        file: outputFile,
        label: storeLabel,
        extension: "log",
        env,
      });
      notes.push(`Console output stored privately under key: ${key}`);
    } catch (error) {
      storeFailed = true;
      const message = error instanceof Error ? error.message : "Private store failed";
      notes.push(bestEffortStore ? `::warning::${message}` : message);
    }
  }

  const succeeded = okCodes.includes(code);
  const headline = succeeded
    ? [`Terraform ${label} finished (exit code ${code}).`, ...safeSummaryLines(output)]
    : [describeFailure(label, key)];
  // An accepted code (for example 2 from -detailed-exitcode) is a success for the caller; the
  // real code is recorded in the exit-code file for callers that need to tell them apart.
  if (exitCodeFile) writeFileSync(exitCodeFile, `${code}\n`);
  const exitCode = succeeded ? (storeFailed && !bestEffortStore ? 1 : 0) : code;
  return { messages: [...headline, ...notes], exitCode };
}

function parseArgs(argv) {
  const separator = argv.indexOf("--");
  if (separator === -1 || separator === argv.length - 1) {
    throw new Error(
      "Usage: terraform-quiet-run.mjs --label <name> --output <file> [--state-key <key>] [--store-label <text>] [--ok-codes 0,2] [--exit-code-file <file>] [--best-effort-store] -- <command...>",
    );
  }
  const options = { command: argv.slice(separator + 1) };
  for (let index = 0; index < separator; index += 1) {
    const name = argv[index];
    if (name === "--best-effort-store") {
      options.bestEffortStore = true;
      continue;
    }
    index += 1;
    const value = argv[index];
    if (value === undefined || index >= separator) throw new Error(`Missing value for ${name}`);
    if (name === "--label") options.label = value;
    else if (name === "--output") options.outputFile = value;
    else if (name === "--state-key") options.stateKey = value;
    else if (name === "--store-label") options.storeLabel = value;
    else if (name === "--exit-code-file") options.exitCodeFile = value;
    else if (name === "--ok-codes") options.okCodes = value.split(",").map(Number);
    else throw new Error(`Unknown option ${name}`);
  }
  if (!options.label || !options.outputFile) throw new Error("--label and --output are required");
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let outcome;
  try {
    outcome = run(parseArgs(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Terraform run failed");
    process.exit(1);
  }
  for (const message of outcome.messages) console.log(message);
  process.exit(outcome.exitCode);
}
