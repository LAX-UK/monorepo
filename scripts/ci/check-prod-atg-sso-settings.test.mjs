import assert from "node:assert/strict";
import test from "node:test";
import { missingAtgSsoSettings } from "./check-prod-atg-sso-settings.mjs";

const full = {
  TF_VAR_atg_sso_enabled: "true",
  TF_VAR_atg_sso_secret_encoding: "hex",
  TF_VAR_atg_sso_shared_secret: "x",
  TF_VAR_atg_sso_issuer: "issuer",
  TF_VAR_atg_sso_tenant_id: "tenant",
  TF_VAR_atg_sso_identity_url: "https://identity.example",
  TF_VAR_atg_sso_return_hosts: "auctions.example",
};

test("nothing missing when every setting is present", () => {
  assert.deepEqual(missingAtgSsoSettings(full), []);
});

test("an empty environment names the two settings every run needs", () => {
  assert.deepEqual(missingAtgSsoSettings({}), ["ATG_SSO_ENABLED", "ATG_SSO_SECRET_ENCODING"]);
});

test("sign-in on needs the secret and the platform settings", () => {
  const env = {
    TF_VAR_atg_sso_enabled: "true",
    TF_VAR_atg_sso_secret_encoding: "hex",
  };
  assert.deepEqual(missingAtgSsoSettings(env), [
    "ATG_SSO_SHARED_SECRET",
    "ATG_SSO_ISSUER",
    "ATG_SSO_TENANT_ID",
    "ATG_SSO_IDENTITY_URL",
    "ATG_SSO_RETURN_HOSTS",
  ]);
});

test("sign-in set off explicitly needs only the switch and the encoding", () => {
  assert.deepEqual(
    missingAtgSsoSettings({
      TF_VAR_atg_sso_enabled: "false",
      TF_VAR_atg_sso_secret_encoding: "utf8",
    }),
    [],
  );
});

test("whitespace counts as missing", () => {
  assert.deepEqual(missingAtgSsoSettings({ ...full, TF_VAR_atg_sso_issuer: "  " }), [
    "ATG_SSO_ISSUER",
  ]);
});
