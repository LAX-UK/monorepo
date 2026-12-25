import {
  type DestinationBinding,
  type Product,
  WRITING_MODES,
  legalEntityFor,
  parseDestinationBinding,
} from "@auction/accounting-domain";
import { ZohoBooksConfigError } from "../config.js";
import type { ZohoOrgConfigs } from "./org-config.js";
import { TEST_SHARED_ORGANISATION_ID } from "./organisations.js";
import {
  ART_LIVE_ORGANISATION_ENTITY,
  type ZohoProtectionOptions,
  isArtOrganisation,
  isProductionProcess,
  protectedOrganisationMessage,
} from "./protected-organisation.js";
import { WRITE_MODE_ENVIRONMENT } from "./write-gate.js";

/**
 * Check the organisations each writing mode is bound to (`BOOKS_ORGANISATIONS`, the one source of
 * those ids) against this process's organisation settings when it starts, and return them as the
 * sender's binding. The settings may hold only some of them (a test deployment configures the test
 * organisations), but an organisation they do hold that is named for a mode must be configured
 * for that product's legal entity and as that mode's environment (`test_org` → `test`, `live` →
 * `live`). So the live organisation, named once under `live`, can never be configured as a test
 * one and receive rehearsal sends, whatever the settings declare. Throws on anything else.
 *
 * The one exception is a test process (`protection.appEnv` is `test`): there `test_org` may name
 * only `TEST_SHARED_ORGANISATION_ID` (any other id: `destination_binding_not_test_org`), and a
 * Shop or Art binding to it is accepted although the Bid entity is configured for it too. The
 * organisation must still be configured as a test one.
 */
export function parseBooksDestinationBinding(
  organisations: unknown,
  orgs: ZohoOrgConfigs,
  protection: ZohoProtectionOptions = {},
): DestinationBinding {
  const parsed = parseDestinationBinding(organisations);
  if (!parsed.ok) throw new ZohoBooksConfigError("destination_binding_invalid");
  for (const mode of WRITING_MODES) {
    const bound = Object.entries(parsed.value[mode] ?? {}) as [Product, string][];
    if (
      bound.some(
        ([product, id]) =>
          isArtOrganisation(id) &&
          (!(mode === "live" && isProductionProcess(protection.appEnv)) ||
            legalEntityFor(product) !== ART_LIVE_ORGANISATION_ENTITY),
      )
    ) {
      throw new ZohoBooksConfigError(
        "destination_binding_protected_org",
        protectedOrganisationMessage(`the ${mode} destination binding`),
      );
    }
  }
  const onTest = protection.appEnv === "test";
  if (
    onTest &&
    Object.values(parsed.value.test_org ?? {}).some((id) => id !== TEST_SHARED_ORGANISATION_ID)
  ) {
    throw new ZohoBooksConfigError("destination_binding_not_test_org");
  }
  const configured = Object.entries(orgs).flatMap(([entity, org]) =>
    org ? [{ entity, org }] : [],
  );
  for (const mode of WRITING_MODES) {
    const bound = Object.entries(parsed.value[mode] ?? {}) as [Product, string][];
    for (const [product, id] of bound) {
      const holders = configured.filter(({ org }) => org.organizationId === id);
      // Not configured here: that mode cannot reach it in this process, so nothing to check.
      if (holders.length === 0) continue;
      const sharedOnTest = onTest && mode === "test_org" && id === TEST_SHARED_ORGANISATION_ID;
      if (!sharedOnTest && !holders.some(({ entity }) => entity === legalEntityFor(product))) {
        throw new ZohoBooksConfigError("destination_binding_wrong_entity");
      }
      if (holders.some(({ org }) => org.environment !== WRITE_MODE_ENVIRONMENT[mode])) {
        throw new ZohoBooksConfigError("destination_binding_wrong_environment");
      }
    }
  }
  return parsed.value;
}
