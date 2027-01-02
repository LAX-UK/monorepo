import type { Database } from "@auction/db";
import {
  DrizzleExportAdminUserReader,
  DrizzleExportDomainEventsQuery,
  DrizzleExportLegalEntityReader,
  DrizzleExportPayoutReader,
  ExportStaffStateReader,
} from "@auction/exports/infrastructure";
import type { IExportProviderDeps } from "@auction/exports/providers";
import { SurfaceLegalEntityAccessPolicy } from "@auction/finance-runtime";
import {
  DrizzleAtgLinkReader,
  DrizzleItemSubmissionRepository,
  DrizzleLotRepository,
  DrizzlePaymentRepository,
  DrizzleSaleRepository,
  DrizzleSaleroomPausedReader,
} from "@auction/persistence/repositories";

export function createExportProviderDeps(
  db: Database,
  /** False where the ATG integration is switched off: nothing is polled there. */
  atgSyncEnabled: boolean,
): IExportProviderDeps {
  const saleRepo = new DrizzleSaleRepository(db);
  return {
    lotRepo: new DrizzleLotRepository(db),
    saleRepo,
    submissionRepo: new DrizzleItemSubmissionRepository(db),
    adminUserReader: new DrizzleExportAdminUserReader(db),
    // The staff Payments list's own query, so an export holds exactly the rows the list shows.
    paymentRepo: new DrizzlePaymentRepository(db),
    // Exports are asked for in Bid admin, so the event export holds that company's events only.
    domainEvents: new DrizzleExportDomainEventsQuery(
      db,
      new SurfaceLegalEntityAccessPolicy().entitiesFor("bid_admin"),
    ),
    payoutRepo: new DrizzleExportPayoutReader(db),
    legalEntityRepo: new DrizzleExportLegalEntityReader(db),
    staffState: new ExportStaffStateReader({
      saleRepo,
      channelReader: new DrizzleAtgLinkReader(db),
      pausedRooms: new DrizzleSaleroomPausedReader(db),
      atgSyncEnabled,
    }),
  };
}
