#!/usr/bin/env node
// Stops a production plan or apply that would change white-label sign-in by accident.
// The live auth service already runs with the ATG_SSO_* settings, and an App Platform spec
// is replaced whole on apply, so a run without them would switch sign-in off or change how
// the shared secret is read. Reads the TF_VAR_atg_sso_* values the job already holds and
// prints setting names only, never values.
import { fileURLToPath } from "node:url";

const ALWAYS = [
  ["ATG_SSO_ENABLED", "TF_VAR_atg_sso_enabled"],
  ["ATG_SSO_SECRET_ENCODING", "TF_VAR_atg_sso_secret_encoding"],
];

const WHEN_ENABLED = [
  ["ATG_SSO_SHARED_SECRET", "TF_VAR_atg_sso_shared_secret"],
  ["ATG_SSO_ISSUER", "TF_VAR_atg_sso_issuer"],
  ["ATG_SSO_TENANT_ID", "TF_VAR_atg_sso_tenant_id"],
  ["ATG_SSO_IDENTITY_URL", "TF_VAR_atg_sso_identity_url"],
  ["ATG_SSO_RETURN_HOSTS", "TF_VAR_atg_sso_return_hosts"],
];

/** Names of the GitHub `prod` settings that are missing, in a fixed order. */
export function missingAtgSsoSettings(env) {
  const empty = ([, key]) => !(env[key] ?? "").trim();
  const missing = ALWAYS.filter(empty);
  if ((env.TF_VAR_atg_sso_enabled ?? "").trim() === "true")
    missing.push(...WHEN_ENABLED.filter(empty));
  return missing.map(([name]) => name);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const missing = missingAtgSsoSettings(process.env);
  if (missing.length) {
    console.error(
      `::error::Set these in the GitHub prod environment before a production plan or apply: ${missing.join(", ")}. ` +
        "Use the values the live auth service runs with today.",
    );
    process.exit(1);
  }
  console.log("white-label sign-in settings present");
}
