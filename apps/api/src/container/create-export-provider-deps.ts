import type { Database } from "@auction/db";
import {
  DrizzleExportAdminUserReader,
  DrizzleExportDomainEventsQuery,
  DrizzleExportLegalEntityReader,
  DrizzleExportPayoutReader,
  ExportStaffStateReader,
} from "@auction/exports/infrastructure";
import type { IExportProviderDeps } from "@auction/exports/providers";
import { DrizzlePaymentRepository } from "@auction/persistence/repositories";
import { BID_ADMIN_COMPANIES } from "./bid-admin-scope.js";
import type { ContainerRepositories } from "./create-repositories.js";

export type CreateExportProviderDepsInput = Pick<
  ContainerRepositories,
  "lotRepo" | "saleRepo" | "itemSubmissionRepository" | "atgLinkReader" | "saleroomPausedReader"
>;

export function createExportProviderDeps(
  db: Database,
  repos: CreateExportProviderDepsInput,
  /** False where the ATG integration is switched off: nothing is polled there. */
  atgSyncEnabled: boolean,
): IExportProviderDeps {
  return {
    lotRepo: repos.lotRepo,
    saleRepo: repos.saleRepo,
    submissionRepo: repos.itemSubmissionRepository,
    adminUserReader: new DrizzleExportAdminUserReader(db),
    // The staff Payments list's own query, so an export holds exactly the rows the list shows.
    paymentRepo: new DrizzlePaymentRepository(db),
    domainEvents: new DrizzleExportDomainEventsQuery(db, BID_ADMIN_COMPANIES),
    payoutRepo: new DrizzleExportPayoutReader(db),
    legalEntityRepo: new DrizzleExportLegalEntityReader(db),
    staffState: new ExportStaffStateReader({
      saleRepo: repos.saleRepo,
      channelReader: repos.atgLinkReader,
      pausedRooms: repos.saleroomPausedReader,
      atgSyncEnabled,
    }),
  };
}
