import type { Database } from "@auction/db";
import { DEPARTMENTS } from "@auction/domain";
import type {
  IAdminDisputeCaseEnrichmentReader,
  IAdminDomainEventReader,
  IAdminFinanceIssueSnapshotReader,
  IAdminLegalEntityBrowseReader,
  IAdminLotBrowseReader,
  IAdminManualReviewPaymentEnrichmentReader,
  IAdminManualReviewPaymentReader,
  IAdminMarketingEventOutboxRepository,
  IAdminOnboardingIssuesReader,
  IAdminReviewTaskReader,
  IAdminReviewTaskRepository,
  IAdminSaleLiveProgressReader,
  IAdminSaleOperationsSnapshotReader,
  IAdminSaleReadinessReader,
  IAdminUserActivityReader,
  IAdminUserBidsReader,
  IAdminUserKycReader,
  IAdminUserReader,
  IAdminWorkItemsReader,
  IDisputeAllocationQueueReader,
  IFailedJobRepository,
  ILegalEntityDocumentAdminRepository,
  ILegalEntityLifecycleAdminRepository,
  IStaffRoster,
} from "@auction/persistence/interfaces";
import {
  DrizzleAdminDisputeCaseEnrichmentReader,
  DrizzleAdminDomainEventReader,
  DrizzleAdminFinanceIssueSnapshotReader,
  DrizzleAdminLegalEntityBrowseReader,
  DrizzleAdminLotBrowseReader,
  DrizzleAdminManualReviewPaymentEnrichmentReader,
  DrizzleAdminManualReviewPaymentReader,
  DrizzleAdminMarketingEventOutboxRepository,
  DrizzleAdminOnboardingIssuesReader,
  DrizzleAdminReviewTaskReader,
  DrizzleAdminReviewTaskRepository,
  DrizzleAdminSaleLiveProgressReader,
  DrizzleAdminSaleOperationsSnapshotReader,
  DrizzleAdminSaleReadinessReader,
  DrizzleAdminUserBidsReader,
  DrizzleAdminUserKycReader,
  DrizzleAdminUserReader,
  DrizzleAdminWorkItemsReader,
  DrizzleDisputeCaseRepository,
  DrizzleFailedJobRepository,
  DrizzleFailedJobReviewRepository,
  DrizzleIntegrationDeadLetterRepository,
  DrizzleLegalEntityDocumentAdminRepository,
  DrizzleLegalEntityLifecycleAdminRepository,
  DrizzleStaffRoster,
} from "@auction/persistence/repositories";
import { BID_ADMIN_COMPANIES } from "./bid-admin-scope.js";

export type AdminRepositories = {
  adminUserReader: IAdminUserReader;
  adminUserKycReader: IAdminUserKycReader;
  staffRoster: IStaffRoster;
  adminActivityReader: IAdminUserActivityReader;
  adminUserBidsReader: IAdminUserBidsReader;
  adminSaleOperationsSnapshotReader: IAdminSaleOperationsSnapshotReader;
  adminSaleReadinessReader: IAdminSaleReadinessReader;
  adminSaleLiveProgressReader: IAdminSaleLiveProgressReader;
  adminWorkItemsReader: IAdminWorkItemsReader;
  adminLotBrowseReader: IAdminLotBrowseReader;
  adminFinanceIssueSnapshotReader: IAdminFinanceIssueSnapshotReader;
  adminOnboardingIssuesReader: IAdminOnboardingIssuesReader;
  adminReviewTaskReader: IAdminReviewTaskReader;
  adminReviewTaskRepository: IAdminReviewTaskRepository;
  adminLegalEntityBrowseReader: IAdminLegalEntityBrowseReader;
  adminManualReviewPaymentReader: IAdminManualReviewPaymentReader;
  adminManualReviewPaymentEnrichmentReader: IAdminManualReviewPaymentEnrichmentReader;
  adminDomainEventReader: IAdminDomainEventReader;
  adminDisputeCaseEnrichmentReader: IAdminDisputeCaseEnrichmentReader;
  disputeAllocationQueueReader: IDisputeAllocationQueueReader;
  legalEntityLifecycleAdminRepository: ILegalEntityLifecycleAdminRepository;
  legalEntityDocumentAdminRepository: ILegalEntityDocumentAdminRepository;
  adminMarketingEventOutboxRepository: IAdminMarketingEventOutboxRepository;
  failedJobRepository: IFailedJobRepository;
  failedJobReviewRepository: DrizzleFailedJobReviewRepository;
  integrationDeadLetterRepository: DrizzleIntegrationDeadLetterRepository;
};

export function createAdminRepositories(
  db: Database,
  adminActivityReader: IAdminUserActivityReader,
): AdminRepositories {
  const adminUserReader = new DrizzleAdminUserReader(db);
  const adminUserKycReader = new DrizzleAdminUserKycReader(db);
  const staffRoster = new DrizzleStaffRoster(db);
  const adminUserBidsReader = new DrizzleAdminUserBidsReader(db);
  const adminSaleOperationsSnapshotReader = new DrizzleAdminSaleOperationsSnapshotReader(db);
  const adminSaleLiveProgressReader = new DrizzleAdminSaleLiveProgressReader(db);
  const adminSaleReadinessReader = new DrizzleAdminSaleReadinessReader(
    db,
    () => new Date(),
    DEPARTMENTS.map((d) => d.slug),
  );
  const adminWorkItemsReader = new DrizzleAdminWorkItemsReader(db);
  const adminLotBrowseReader = new DrizzleAdminLotBrowseReader(db);
  const adminFinanceIssueSnapshotReader = new DrizzleAdminFinanceIssueSnapshotReader(db);
  const adminOnboardingIssuesReader = new DrizzleAdminOnboardingIssuesReader(db);
  const adminReviewTaskReader = new DrizzleAdminReviewTaskReader(db);
  const adminReviewTaskRepository = new DrizzleAdminReviewTaskRepository(db);
  const adminLegalEntityBrowseReader = new DrizzleAdminLegalEntityBrowseReader(db);
  const adminManualReviewPaymentReader = new DrizzleAdminManualReviewPaymentReader(db);
  const adminManualReviewPaymentEnrichmentReader =
    new DrizzleAdminManualReviewPaymentEnrichmentReader(db);
  const adminDomainEventReader = new DrizzleAdminDomainEventReader(db, BID_ADMIN_COMPANIES);
  const adminDisputeCaseEnrichmentReader = new DrizzleAdminDisputeCaseEnrichmentReader(db);
  const disputeAllocationQueueReader = new DrizzleDisputeCaseRepository(db);
  const legalEntityLifecycleAdminRepository = new DrizzleLegalEntityLifecycleAdminRepository(db);
  const legalEntityDocumentAdminRepository = new DrizzleLegalEntityDocumentAdminRepository(db);
  const adminMarketingEventOutboxRepository = new DrizzleAdminMarketingEventOutboxRepository(db);
  const failedJobRepository = new DrizzleFailedJobRepository(db);
  const failedJobReviewRepository = new DrizzleFailedJobReviewRepository(db);
  const integrationDeadLetterRepository = new DrizzleIntegrationDeadLetterRepository(db);

  return {
    adminUserReader,
    adminUserKycReader,
    staffRoster,
    adminActivityReader,
    adminUserBidsReader,
    adminSaleOperationsSnapshotReader,
    adminSaleReadinessReader,
    adminSaleLiveProgressReader,
    adminWorkItemsReader,
    adminLotBrowseReader,
    adminFinanceIssueSnapshotReader,
    adminOnboardingIssuesReader,
    adminReviewTaskReader,
    adminReviewTaskRepository,
    adminLegalEntityBrowseReader,
    adminManualReviewPaymentReader,
    adminManualReviewPaymentEnrichmentReader,
    adminDomainEventReader,
    adminDisputeCaseEnrichmentReader,
    disputeAllocationQueueReader,
    legalEntityLifecycleAdminRepository,
    legalEntityDocumentAdminRepository,
    adminMarketingEventOutboxRepository,
    failedJobRepository,
    failedJobReviewRepository,
    integrationDeadLetterRepository,
  };
}
