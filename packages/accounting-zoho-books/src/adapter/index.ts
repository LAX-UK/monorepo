import type { CallBudget } from "../ports.js";
import type { AccountingPorts } from "./accounting-ports.js";
import { type ZohoApi, booksDestination } from "./api.js";
import { ZohoCreditNoteRefundGateway } from "./credit-note-refund.js";
import {
  ZohoBillGateway,
  ZohoBillPaymentGateway,
  ZohoContactGateway,
  ZohoCreditNoteGateway,
  ZohoExpenseGateway,
  ZohoInvoiceGateway,
  ZohoPaymentGateway,
  ZohoTransferGateway,
  ZohoVendorGateway,
} from "./gateways.js";
import { ZohoDocumentLookup } from "./lookup.js";
import type { ZohoOrgConfigs } from "./org-config.js";
import { ZohoDocumentPdfGateway } from "./pdf.js";
import type { ZohoProcessEnvironment } from "./protected-organisation.js";
import { ZohoReadBackLookup } from "./read-back.js";
import { ZohoPaymentRemainderGateway } from "./remainder.js";
import { zohoStatusReaders } from "./status.js";
import { DRY_RUN, WriteGate, type ZohoWriteMode } from "./write-gate.js";
import { DocumentWriter } from "./writer.js";

export * from "./org-config.js";
export {
  ART_LIVE_ORGANISATION_ID,
  type ZohoProcessEnvironment,
  type ZohoProtectionOptions,
  artOrganisationAllowed,
  assertArtOrganisationConnectable,
  assertNoArtOrganisationOutsideProduction,
  isArtOrganisation,
} from "./protected-organisation.js";
export type { AccountingPorts } from "./accounting-ports.js";
export { DRY_RUN_NUMBER, createZohoBooksDryRunAdapter, dryRunProviderId } from "./dry-run.js";
export { rehearsalPdf } from "./rehearsal-pdf.js";
export { ZohoDocumentStatusReader, zohoStatusReaders } from "./status.js";
export * from "./rejections.js";
export { penceToPounds, poundsToPence } from "./money-format.js";
export { booksLineVat } from "./mappers/common.js";
export { contactReferenceValue, type ContactType } from "./mappers/contact.js";
export { orgFor, type OrgChoice, type ZohoApi } from "./api.js";
export type { VendorPort } from "@auction/accounting-domain";
export { DRY_RUN, type ZohoWriteMode } from "./write-gate.js";
export { parseBooksDestinationBinding } from "./destination-binding.js";
export {
  BOOKS_ORGANISATIONS,
  BOOKS_TEST_DEPLOYMENT_ORGANISATIONS,
  TEST_SHARED_ORGANISATION_ID,
  booksOrganisationsFor,
} from "./organisations.js";
export { TEST_NAME_PREFIX, TEST_REFERENCE_PREFIX } from "./test-stamp.js";

/**
 * Builds the Books implementation of the accounting ports. Stateless: it holds the client and the
 * organisation settings, nothing per document, so any number of workers can use their own.
 * `orgs` must come from `parseOrgConfigs`, which checks it at start-up.
 *
 * The status check's readers each spend only a share of `budget` (`zohoStatusReaders`).
 *
 * `writes` defaults to dry-run: every create and update is refused with
 * `zoho_books_writes_disabled` before any request is sent. Writing needs an explicit `test_org` or
 * `live` mode and the Books organisation ids it may write to.
 */
export function createZohoBooksAdapter(deps: {
  readonly api: ZohoApi;
  readonly orgs: ZohoOrgConfigs;
  /**
   * The daily call budget `api` counts every call against: the same `CallBudget` the client was
   * built with. Required, so the status check's reads are always within a share of it.
   */
  readonly budget: CallBudget;
  readonly writes?: ZohoWriteMode;
  /** `APP_ENV` of the process; the write gate refuses the Art organisation outside production. */
  readonly appEnv?: ZohoProcessEnvironment | undefined;
}): AccountingPorts {
  const gate = new WriteGate(deps.writes ?? DRY_RUN, deps.orgs, { appEnv: deps.appEnv });
  const api = gate.guard(deps.api);
  const lookup = new ZohoDocumentLookup(api, deps.orgs, gate.stamps);
  const writer = new DocumentWriter(api, lookup, gate.stamps);
  const gateway = { orgs: deps.orgs, lookup, writer, gate };
  return {
    invoices: new ZohoInvoiceGateway(gateway),
    payments: new ZohoPaymentGateway(gateway),
    remainders: new ZohoPaymentRemainderGateway(gateway, api),
    creditNotes: new ZohoCreditNoteGateway(gateway),
    creditNoteRefunds: new ZohoCreditNoteRefundGateway(gateway, api),
    bills: new ZohoBillGateway(gateway),
    billPayments: new ZohoBillPaymentGateway(gateway),
    expenses: new ZohoExpenseGateway(gateway),
    transfers: new ZohoTransferGateway(gateway),
    contacts: new ZohoContactGateway(gateway, api),
    vendors: new ZohoVendorGateway(gateway, api),
    lookup: new ZohoReadBackLookup(lookup, deps.orgs, gate.stamps),
    pdfs: new ZohoDocumentPdfGateway(api, deps.orgs, deps.budget),
    statuses: zohoStatusReaders(api, deps.orgs, deps.budget, gate.stamps),
    destination: booksDestination(deps.orgs),
  };
}
