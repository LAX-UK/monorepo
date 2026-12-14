#!/usr/bin/env node
/**
 * Hydrate Terraform image tag variables from the live App Platform spec (fail closed on rolling tags).
 */
import { readAppSpec } from "./assert-app-platform-spec.mjs";
import { readComponentImageTags } from "./resolve-affected-deploy-components.mjs";
import { resolveAppImageTag } from "./resolve-app-image-tag.mjs";

const SHA = /^[0-9a-f]{40}$/;

/** Monorepo components that App deploy test pins independently of each other. */
export const MONOREPO_APP_COMPONENTS = ["web", "api", "ws", "worker", "migrate"];

/**
 * Without an explicit app_image_tag every component keeps its own live SHA, so a selective
 * deploy that left them on different commits stays untouched. An explicit app_image_tag pins
 * all of them to that one SHA (empty per-component values inherit it in Terraform).
 */
function perComponentLiveTags(live, inputAppImageTag) {
  const tags = {};
  for (const component of MONOREPO_APP_COMPONENTS) {
    const liveTag = live[component] ?? "";
    tags[`${component}_image_tag`] = !inputAppImageTag && SHA.test(liveTag) ? liveTag : "";
  }
  return tags;
}

function parseArgs(argv) {
  let appId = "";
  let format = "github-env";
  let inputAppImageTag = "";
  let inputShopAdminImageTag = "";
  let inputAccountImageTag = "";
  let inputShopImageTag = "";
  let inputShopIdentityImageTag = "";
  let inputShopApiImageTag = "";
  let inputArtImageTag = "";
  let allowAbsentShopComponents = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--app-id") appId = argv[++i] ?? "";
    if (argv[i] === "--format") format = argv[++i] ?? "github-env";
    if (argv[i] === "--input-app-image-tag") inputAppImageTag = argv[++i] ?? "";
    if (argv[i] === "--input-shop-admin-image-tag") inputShopAdminImageTag = argv[++i] ?? "";
    if (argv[i] === "--input-account-image-tag") inputAccountImageTag = argv[++i] ?? "";
    if (argv[i] === "--input-shop-image-tag") inputShopImageTag = argv[++i] ?? "";
    if (argv[i] === "--input-shop-identity-image-tag") inputShopIdentityImageTag = argv[++i] ?? "";
    if (argv[i] === "--input-shop-api-image-tag") inputShopApiImageTag = argv[++i] ?? "";
    if (argv[i] === "--input-art-image-tag") inputArtImageTag = argv[++i] ?? "";
    if (argv[i] === "--allow-absent-shop-components") allowAbsentShopComponents = true;
  }
  if (!appId) throw new Error("--app-id is required");
  if (format !== "github-env" && format !== "json") {
    throw new Error("--format must be github-env or json");
  }
  return {
    appId,
    format,
    inputAppImageTag: inputAppImageTag.trim(),
    inputShopAdminImageTag: inputShopAdminImageTag.trim(),
    inputAccountImageTag: inputAccountImageTag.trim(),
    inputShopImageTag: inputShopImageTag.trim(),
    inputShopIdentityImageTag: inputShopIdentityImageTag.trim(),
    inputShopApiImageTag: inputShopApiImageTag.trim(),
    inputArtImageTag: inputArtImageTag.trim(),
    allowAbsentShopComponents,
  };
}

function requireSha(
  label,
  tag,
  hint = "Pin immutable tags via app-deploy-test before Terraform apply.",
) {
  if (!SHA.test(tag ?? "")) {
    throw new Error(
      `Live ${label} image tag must be a 40-character git SHA (got "${tag || "(missing)"}"). ${hint}`,
    );
  }
  return tag;
}

function inputOrLive(label, input, live, hint) {
  return SHA.test(input) ? input : requireSha(label, live, hint);
}

/** Art may be absent from the live spec until the first infra + image deploy. */
function optionalInputOrLive(input, live) {
  if (SHA.test(input)) return input;
  if (SHA.test(live ?? "")) return live;
  return "";
}

function componentNames(spec) {
  const names = new Set();
  for (const kind of ["services", "workers", "jobs"]) {
    for (const entry of spec?.[kind] ?? []) {
      if (entry?.name) names.add(entry.name);
    }
  }
  return names;
}

/**
 * Like inputOrLive, but a component missing from the live spec resolves to "" when the caller
 * allows it. A component that is present still needs a SHA, so a rolling tag fails closed.
 */
function shaOrAbsent(label, input, live, { present, allowAbsent }) {
  if (allowAbsent && !present && !SHA.test(input)) return "";
  return inputOrLive(label, input, live);
}

/** Prefer explicit CLI/workflow pin over job-level TF_VAR_* before falling back to live App spec. */
export function coalesceImageSha(...candidates) {
  for (const candidate of candidates) {
    const trimmed = (candidate ?? "").trim();
    if (SHA.test(trimmed)) return trimmed;
  }
  return "";
}

export function resolveLiveTerraformImageTags(
  spec,
  {
    inputAppImageTag = "",
    inputShopAdminImageTag = "",
    inputAccountImageTag = "",
    inputShopImageTag = "",
    inputShopIdentityImageTag = "",
    inputShopApiImageTag = "",
    inputArtImageTag = "",
    allowAbsentShopComponents = false,
  } = {},
) {
  const live = readComponentImageTags(spec);
  const names = componentNames(spec);
  const shopSide = (name, input) =>
    shaOrAbsent(name, input, live[name], {
      present: names.has(name),
      allowAbsent: allowAbsentShopComponents,
    });
  const appImageTag = resolveAppImageTag({
    inputTag: inputAppImageTag,
    liveTag: live.web ?? "",
  });
  return {
    app_image_tag: appImageTag,
    ...perComponentLiveTags(live, inputAppImageTag),
    shop_identity_image_tag: shopSide("shop-identity", inputShopIdentityImageTag),
    shop_image_tag: shopSide("shop", inputShopImageTag),
    shop_api_image_tag: shopSide("shop-api", inputShopApiImageTag),
    shop_admin_image_tag: shopSide("shop-admin", inputShopAdminImageTag),
    account_image_tag: inputOrLive(
      "account",
      inputAccountImageTag,
      live.account,
      "Before the account component exists, pass account_sha (a SHA app-deploy-test built lax-test-account for).",
    ),
    art_image_tag: optionalInputOrLive(inputArtImageTag, live.art),
  };
}

function main() {
  const parsed = parseArgs(process.argv.slice(2));
  const spec = readAppSpec(parsed.appId);
  const tags = resolveLiveTerraformImageTags(spec, {
    inputAppImageTag: coalesceImageSha(parsed.inputAppImageTag, process.env.TF_VAR_app_image_tag),
    inputShopAdminImageTag: coalesceImageSha(
      parsed.inputShopAdminImageTag,
      process.env.TF_VAR_shop_admin_image_tag,
    ),
    inputAccountImageTag: coalesceImageSha(
      parsed.inputAccountImageTag,
      process.env.TF_VAR_account_image_tag,
    ),
    inputShopImageTag: coalesceImageSha(
      parsed.inputShopImageTag,
      process.env.TF_VAR_shop_image_tag,
    ),
    inputShopIdentityImageTag: coalesceImageSha(
      parsed.inputShopIdentityImageTag,
      process.env.TF_VAR_shop_identity_image_tag,
    ),
    inputShopApiImageTag: coalesceImageSha(
      parsed.inputShopApiImageTag,
      process.env.TF_VAR_shop_api_image_tag,
    ),
    inputArtImageTag: coalesceImageSha(parsed.inputArtImageTag, process.env.TF_VAR_art_image_tag),
    allowAbsentShopComponents: parsed.allowAbsentShopComponents,
  });
  const { format } = parsed;
  if (format === "json") {
    process.stdout.write(`${JSON.stringify(tags, null, 2)}\n`);
    return;
  }
  for (const [key, value] of Object.entries(tags)) {
    const envKey = `TF_VAR_${key}`;
    process.stdout.write(`${envKey}=${value}\n`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
