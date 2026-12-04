#!/usr/bin/env node
/**
 * Contract for the managed-db-access action:
 * - `cluster-id` and `token` must be passed straight from the secrets context, so the
 *   runner masks them in the step header. Anything else (vars, literals, step outputs,
 *   inputs, env) would print the value in the public log.
 * - No workflow that uses the action may be triggered by `pull_request_target`,
 *   `workflow_run` or `pull_request`. For a reusable workflow (`workflow_call`) that uses the
 *   action, the same holds for every workflow that calls it, directly or through other callers.
 * - `uses:` paths are normalised before they are compared, and both `action.yml` and
 *   `action.yaml` are scanned.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path, { join } from "node:path";
import { pathToFileURL } from "node:url";
import yaml from "js-yaml";

const ACTION_PATH = ".github/actions/managed-db-access";
const SECRET_ONLY = /^\$\{\{\s*secrets\.[A-Za-z_][A-Za-z0-9_]*\s*\}\}$/;
const SECRET_INPUTS = ["cluster-id", "token"];

const UNTRUSTED_TRIGGERS = ["pull_request_target", "workflow_run", "pull_request"];

/** A `uses:` value as a normalised repository path: no `./`, `..`, `@ref`, or trailing slash. */
function normalizeUses(uses) {
  if (typeof uses !== "string") return "";
  const withoutRef = uses.trim().split("@")[0];
  return path.posix.normalize(withoutRef).replace(/\/+$/, "");
}

/** True when a normalised `uses` value points at `target` (local, or `owner/repo/<target>`). */
const pointsAt = (uses, target) => {
  const normalized = normalizeUses(uses);
  return normalized === target || normalized.endsWith(`/${target}`);
};

const usesAction = (step) => pointsAt(step?.uses, ACTION_PATH);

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

const untrustedTriggers = (doc) =>
  triggers(doc).filter((name) => UNTRUSTED_TRIGGERS.includes(name));

const callsWorkflow = (doc, workflowPath) =>
  Object.values(doc?.jobs ?? {}).some((job) => pointsAt(job?.uses, workflowPath));

/** Callers of a reusable workflow, directly or through other reusable workflows. */
function untrustedCallerViolations(docs, workflowPath, seen = new Set([workflowPath])) {
  const violations = [];
  for (const caller of docs) {
    const callerPath = normalizeUses(caller.path);
    if (seen.has(callerPath) || !callsWorkflow(caller.doc, workflowPath)) continue;
    seen.add(callerPath);
    for (const name of untrustedTriggers(caller.doc)) {
      violations.push(
        `${caller.path}: calls a workflow that uses the action and is triggered by ${name}`,
      );
    }
    if (triggers(caller.doc).includes("workflow_call")) {
      violations.push(...untrustedCallerViolations(docs, callerPath, seen));
    }
  }
  return violations;
}

/** `docs` is a list of { path, doc } for workflows and composite actions. */
export function findViolations(docs) {
  const violations = [];
  for (const { path: docPath, doc } of docs) {
    const adopting = stepsOf(doc).filter(usesAction);
    if (adopting.length === 0) continue;
    for (const name of untrustedTriggers(doc)) {
      violations.push(`${docPath}: uses the action from a ${name} workflow`);
    }
    if (triggers(doc).includes("workflow_call")) {
      violations.push(...untrustedCallerViolations(docs, normalizeUses(docPath)));
    }
    for (const step of adopting) {
      for (const name of SECRET_INPUTS) {
        const value = step.with?.[name];
        if (typeof value !== "string" || !SECRET_ONLY.test(value.trim())) {
          violations.push(`${docPath}: ${name} must be passed directly from the secrets context`);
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
    const filePath = join(workflows, file);
    docs.push({ path: filePath, doc: yaml.load(readFileSync(filePath, "utf8")) });
  }
  for (const dir of readdirSync(".github/actions")) {
    for (const name of ["action.yml", "action.yaml"]) {
      const filePath = join(".github/actions", dir, name);
      if (existsSync(filePath)) {
        docs.push({ path: filePath, doc: yaml.load(readFileSync(filePath, "utf8")) });
      }
    }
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
