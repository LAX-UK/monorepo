import type { DestinationBinding } from "@auction/accounting-domain";
import type { ZohoProcessEnvironment } from "./protected-organisation.js";

/**
 * The production binding: the one place each writing mode's Books organisation is named, per
 * product: reviewed in code, not typed into a deployment's settings. A document aimed at `test_org` or `live` can only ever
 * reach the organisation named here for that mode and product (the sender checks every call), and
 * the organisation settings must agree with it when the process starts: an organisation named
 * here under `live` can never be configured as a `test` one, or the reverse
 * (`parseBooksDestinationBinding`). It is the binding of the production deployment; the test
 * deployment reads `BOOKS_TEST_DEPLOYMENT_ORGANISATIONS` instead (`booksOrganisationsFor`). An id
 * is `test_org` only in the test table and `live` only in this one, never in both.
 *
 * Empty until the test organisations are created and their ids confirmed: a mode or product not
 * named here has nowhere to go, so nothing is sent to Books in `test_org` or `live` (fail closed).
 */
export const BOOKS_ORGANISATIONS: DestinationBinding = Object.freeze({});

/**
 * The one Books organisation the test deployment (`APP_ENV=test`) posts every product into: the
 * empty Bid Books organisation. Both legal entities share it there, and only there.
 */
export const TEST_SHARED_ORGANISATION_ID = "20121345788";

/**
 * The test deployment's binding, read only when `APP_ENV=test` (`booksOrganisationsFor`). Naming
 * the id here sends nothing by itself: a document still needs the organisation's settings, its
 * connection and a `test_org` switch for the product.
 */
export const BOOKS_TEST_DEPLOYMENT_ORGANISATIONS: DestinationBinding = Object.freeze({
  test_org: Object.freeze({
    bid: TEST_SHARED_ORGANISATION_ID,
    shop: TEST_SHARED_ORGANISATION_ID,
    lax_art: TEST_SHARED_ORGANISATION_ID,
  }),
});

/**
 * The binding this process uses. The test table is read only when `appEnv` is exactly `test`;
 * production, development and an unset or unknown value get the production binding and never see
 * the test table.
 */
export function booksOrganisationsFor(
  appEnv: ZohoProcessEnvironment | string | undefined,
): DestinationBinding {
  return appEnv === "test" ? BOOKS_TEST_DEPLOYMENT_ORGANISATIONS : BOOKS_ORGANISATIONS;
}
