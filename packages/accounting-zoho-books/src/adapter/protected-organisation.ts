import type { LegalEntity } from "@auction/accounting-domain";
import { ZohoBooksConfigError } from "../config.js";

/**
 * The Books organisation of London Art Exchange Ltd. It holds the live Square sales, so it must
 * never receive test data. The id is not a secret; it is named here so every place that could
 * reach it can refuse it by id, whatever a deployment's settings declare.
 */
export const ART_LIVE_ORGANISATION_ID = "20111816759";

/** Ids are compared in canonical form: leading zeros do not make a different organisation. */
function canonicalOrganisationId(id: string): string {
  return id.replace(/^0+(?=[0-9])/, "");
}

/** Whether `id` names the Art organisation, however many leading zeros it is written with. */
export function isArtOrganisation(id: unknown): boolean {
  return typeof id === "string" && canonicalOrganisationId(id.trim()) === ART_LIVE_ORGANISATION_ID;
}

/** The entity that owns the Art organisation; no other entity may hold its id on any environment. */
export const ART_LIVE_ORGANISATION_ENTITY = "london_art_exchange";

/** The `APP_ENV` of the process. An unset value is `development`, which counts as not production. */
export type ZohoProcessEnvironment = "production" | "test" | "development";

/** What the protected-organisation checks need to know about the running process. */
export interface ZohoProtectionOptions {
  /** `APP_ENV` of this process; left out it is `development`, so the id is refused. */
  readonly appEnv?: ZohoProcessEnvironment | undefined;
}

/** Anything that is not exactly `production` (including an unknown or missing value) is not production. */
export function isProductionProcess(appEnv: string | undefined): boolean {
  return appEnv === "production";
}

/**
 * Whether the Art organisation may be used: only in a production process, by the `live` write
 * mode, for an organisation configured as `live`. Every other combination refuses it.
 */
export function artOrganisationAllowed(input: {
  readonly appEnv: string | undefined;
  readonly mode: string | undefined;
  readonly environment: "test" | "live" | undefined;
}): boolean {
  return isProductionProcess(input.appEnv) && input.mode === "live" && input.environment === "live";
}

/** The sentence every refusal carries, naming the id (which is not secret) and the rule. */
export function protectedOrganisationMessage(where: string): string {
  return `Books organisation ${ART_LIVE_ORGANISATION_ID} (London Art Exchange, live sales) must never be used outside APP_ENV=production with the live write mode; found in ${where}`;
}

const ART_ID_IN_TEXT = new RegExp(`(?<![0-9])0*${ART_LIVE_ORGANISATION_ID}(?![0-9])`);

/**
 * Start-up check on the raw Books settings text (for example `ZOHO_BOOKS_ORG_CONFIG`): outside
 * production the Art organisation id may not appear anywhere in it, under any entity, any declared
 * `environment` or any key. The text is only searched, never parsed, echoed or logged, so no
 * secret can reach the message. Production is checked by the parsers, which also require `live`.
 */
export function assertNoArtOrganisationOutsideProduction(
  appEnv: string | undefined,
  settingName: string,
  rawSettings: string | undefined,
): void {
  if (isProductionProcess(appEnv) || !rawSettings) return;
  if (ART_ID_IN_TEXT.test(rawSettings)) {
    throw new ZohoBooksConfigError(
      "protected_organization",
      protectedOrganisationMessage(settingName),
    );
  }
}

/**
 * For the connect flow, before it stores any token: throws `protected_organization` when
 * `organisationId` is the Art organisation and either `appEnv` is not `production` or `entity` is
 * not London Art Exchange (the Art organisation belongs to no other entity, on any environment).
 * Any other id passes; the `live` rule is checked by the parsers.
 */
export function assertArtOrganisationConnectable(
  appEnv: string | undefined,
  organisationId: string,
  entity: LegalEntity,
): void {
  if (!isArtOrganisation(organisationId)) return;
  if (!isProductionProcess(appEnv) || entity !== ART_LIVE_ORGANISATION_ENTITY) {
    throw new ZohoBooksConfigError(
      "protected_organization",
      protectedOrganisationMessage("a connection request"),
    );
  }
}
