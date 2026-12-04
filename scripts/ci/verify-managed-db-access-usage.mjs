#!/usr/bin/env node
/**
 * Contract for the managed-db-access action:
 * - `cluster-id` and `token` must be passed straight from the secrets context, so the
 *   runner masks them in the step header. Anything else (vars, literals, step outputs,
 *   inputs, env) would print the value in the public log.
 * - No workflow that uses the action may be triggered by `pull_request_target`.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import yaml from "js-yaml";

const ACTION_PATH = ".github/actions/managed-db-access";
const SECRET_ONLY = /^\$\{\{\s*secrets\.[A-Za-z_][A-Za-z0-9_]*\s*\}\}$/;
const SECRET_INPUTS = ["cluster-id", "token"];

const usesAction = (step) => typeof step?.uses === "string" && step.uses.includes(ACTION_PATH);

function triggers(doc) {
  const on = doc?.on ?? doc?.[true];
  if (typeof on === "string") return [on];
  if (Array.isArray(on)) return on;
  return on && typeof on === "object" ? Object.keys(on) : [];
}

function stepsOf(doc) {
  const jobSteps = Object.values(doc?.jobs ?? {}).flatMap((job) => job?.steps ?? []);
  const compositeSteps = doc?.runs?.steps ?? [];
  return [...jobSteps, ...compositeSteps];
}

/** `docs` is a list of { path, doc } for workflows and composite actions. */
export function findViolations(docs) {
  const violations = [];
  for (const { path, doc } of docs) {
    const adopting = stepsOf(doc).filter(usesAction);
    if (adopting.length === 0) continue;
    if (triggers(doc).includes("pull_request_target")) {
      violations.push(`${path}: uses the action from a pull_request_target workflow`);
    }
    for (const step of adopting) {
      for (const name of SECRET_INPUTS) {
        const value = step.with?.[name];
        if (typeof value !== "string" || !SECRET_ONLY.test(value.trim())) {
          violations.push(`${path}: ${name} must be passed directly from the secrets context`);
        }
      }
    }
  }
  return violations;
}

function loadRepoDocs() {
  const docs = [];
  const workflows = ".github/workflows";
  for (const file of readdirSync(workflows).filter((name) => /\.ya?ml$/.test(name))) {
    const path = join(workflows, file);
    docs.push({ path, doc: yaml.load(readFileSync(path, "utf8")) });
  }
  for (const dir of readdirSync(".github/actions")) {
    const path = join(".github/actions", dir, "action.yml");
    if (existsSync(path)) docs.push({ path, doc: yaml.load(readFileSync(path, "utf8")) });
  }
  return docs;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const violations = findViolations(loadRepoDocs());
  if (violations.length) {
    for (const line of violations) console.error(`::error::${line}`);
    process.exit(1);
  }
  console.log("managed-db-access usage: ok");
}
