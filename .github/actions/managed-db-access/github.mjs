import { appendFileSync } from "node:fs";

// Minimal runner commands; this action has no dependencies.
export const input = (name) => (process.env[`INPUT_${name.toUpperCase()}`] ?? "").trim();
export const state = (name) => process.env[`STATE_${name}`] ?? "";
export const mask = (value) => {
  if (value) process.stdout.write(`::add-mask::${value}\n`);
};
export const info = (message) => process.stdout.write(`${message}\n`);
export const fail = (message) => {
  process.stdout.write(`::error::${message}\n`);
  process.exitCode = 1;
};
export function saveState(name, value) {
  appendFileSync(process.env.GITHUB_STATE, `${name}=${value}\n`);
}

/** Strict boolean input: only "true" or "false" (empty means the fallback). */
export function booleanInput(name, fallback) {
  const raw = input(name).toLowerCase();
  if (raw === "") return fallback;
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new Error("invalid input");
}

/** Set an environment variable for the later steps of the job. The value must be a single line. */
export function exportEnv(name, value) {
  if (/[\r\n]/.test(value)) throw new Error("invalid value");
  appendFileSync(process.env.GITHUB_ENV, `${name}=${value}\n`);
}

export function numberInput(name, fallback, { min, max }) {
  const raw = input(name);
  if (raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error("invalid input");
  return value;
}
