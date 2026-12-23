import type { CrmRecordLinkRow, ICrmRecordLinkRepository } from "@auction/persistence/interfaces";
import { CRM_ENTITY } from "../crm-field-constants.js";
import { CrmGatewayError } from "../crm-gateway-error.js";
import type { CrmModule } from "../crm-gateway.js";
import type { CrmGateway } from "../crm-gateway.js";
import { formatProviderReference } from "../crm-sync-policy.js";
import type { CrmSyncResult } from "../crm-sync-result.js";
import { CRM_TOMBSTONE_MODULE, CRM_TOMBSTONE_RECORD_ID, isRealZohoLink } from "../crm-tombstone.js";
import { CRM_NOTE_PENDING_MODULE, readPendingNote } from "./crm-deal-sync-handler.js";

export type CrmSubjectLifecycleHandlerDeps = {
  gateway: CrmGateway;
  linkRepo: ICrmRecordLinkRepository;
};

export class CrmSubjectLifecycleHandler {
  constructor(private readonly deps: CrmSubjectLifecycleHandlerDeps) {}

  async handleDeletionRequested(subjectId: string): Promise<CrmSyncResult> {
    await this.deps.linkRepo.setDeletionRequested(CRM_ENTITY.subject, subjectId);
    return {
      outcome: "success",
      providerReference: `subject:${subjectId}:deletion_requested`,
    };
  }

  async handleDeletionCancelled(subjectId: string): Promise<CrmSyncResult> {
    await this.deps.linkRepo.clearDeletionRequested(CRM_ENTITY.subject, subjectId);
    return {
      outcome: "success",
      providerReference: `subject:${subjectId}:deletion_cancelled`,
    };
  }

  async mergeSubjects(
    canonicalSubjectId: string,
    retiredSubjectId: string,
  ): Promise<CrmSyncResult> {
    const merge = await this.deps.linkRepo.mergeSubjectLinks({
      canonicalSubjectId,
      retiredSubjectId,
      tombstoneModule: CRM_TOMBSTONE_MODULE,
      tombstoneRecordId: CRM_TOMBSTONE_RECORD_ID,
    });
    if (merge.duplicateZohoRecordId) {
      return {
        outcome: "success",
        providerReference: `merge:${retiredSubjectId}->${canonicalSubjectId}:duplicate_zoho:${merge.duplicateZohoModule}:${merge.duplicateZohoRecordId}`,
      };
    }
    return {
      outcome: "success",
      providerReference: `merge:${retiredSubjectId}->${canonicalSubjectId}`,
    };
  }

  async eraseSubject(subjectId: string): Promise<CrmSyncResult> {
    const link = await this.deps.linkRepo.findByEntity(CRM_ENTITY.subject, subjectId);
    const notesAndTasks = await this.deleteNotesAndTasksForSubject(subjectId);
    if (notesAndTasks) return notesAndTasks;
    // Purchases still waiting for a Contact exist only in the ledger: drop them and their fields.
    await this.deps.linkRepo.eraseHeldDealsBySubject(subjectId);
    await this.eraseRefundStatesForSubject(subjectId);
    const cascade = await this.cascadeDeleteDealsForSubject(subjectId, link);
    if (cascade) return cascade;

    if (!link || link.erasedAt || !isRealZohoLink(link.zohoModule, link.zohoRecordId)) {
      await this.deps.linkRepo.tombstone({
        entityType: CRM_ENTITY.subject,
        entityId: subjectId,
        tombstoneModule: CRM_TOMBSTONE_MODULE,
        tombstoneRecordId: CRM_TOMBSTONE_RECORD_ID,
      });
      return { outcome: "skipped", reason: "subject_already_erased" };
    }

    const personModule = link.zohoModule as "Leads" | "Contacts" | "Deals";
    const deletePerson = await this.deps.gateway.deleteRecord({
      module: personModule,
      recordId: link.zohoRecordId,
    });
    if (deletePerson.status === "error") {
      return {
        outcome: "retry",
        error: new CrmGatewayError({
          code: deletePerson.code ?? "person_delete_failed",
          message: "person_delete_failed",
          status: 503,
          retryable: true,
        }),
      };
    }

    if (!link.recyclePurgedAt) {
      try {
        await this.deps.gateway.purgeFromRecycleBin(link.zohoRecordId);
        await this.deps.linkRepo.markRecyclePurged(CRM_ENTITY.subject, subjectId);
      } catch (err) {
        return {
          outcome: "retry",
          error: new CrmGatewayError({
            code: "recycle_bin_purge_failed",
            message: err instanceof Error ? err.message : "recycle_bin_purge_failed",
            status: 503,
            retryable: true,
          }),
        };
      }
    }

    await this.tombstoneSharingSubjects(link.zohoModule, link.zohoRecordId, subjectId);
    await this.deps.linkRepo.tombstone({
      entityType: CRM_ENTITY.subject,
      entityId: subjectId,
      tombstoneModule: CRM_TOMBSTONE_MODULE,
      tombstoneRecordId: CRM_TOMBSTONE_RECORD_ID,
    });

    return {
      outcome: "success",
      providerReference: formatProviderReference({
        module: link.zohoModule,
        recordId: link.zohoRecordId,
        action: "delete",
      }),
    };
  }

  /**
   * The ledger's record of what the worker wrote to the subject's deals' refund fields. The deals
   * themselves are deleted below; the rows are marked erased so no later refund event writes to
   * them. Found by the deal they belong to and by subject, so a merged subject's are found too.
   */
  private async eraseRefundStatesForSubject(subjectId: string): Promise<void> {
    const entityIds = new Set<string>();
    for (const deal of await this.deps.linkRepo.listActiveDealLinksBySubject(subjectId)) {
      entityIds.add(deal.entityId);
    }
    for (const row of await this.deps.linkRepo.listActiveLinksBySubject(subjectId, [
      CRM_ENTITY.dealRefundState,
    ])) {
      entityIds.add(row.entityId);
    }
    for (const entityId of entityIds) {
      const row = await this.deps.linkRepo.findByEntity(CRM_ENTITY.dealRefundState, entityId);
      if (!row || row.erasedAt) continue;
      await this.deps.linkRepo.tombstone({
        entityType: CRM_ENTITY.dealRefundState,
        entityId,
        tombstoneModule: CRM_TOMBSTONE_MODULE,
        tombstoneRecordId: CRM_TOMBSTONE_RECORD_ID,
      });
    }
  }

  /**
   * A person's account, guest checkout and the enquiries they sent share one lead when they share
   * an email address. That lead is gone, so each of those subjects is marked erased and none can
   * write to a deleted record or recreate it from a replayed event.
   */
  private async tombstoneSharingSubjects(
    zohoModule: string,
    zohoRecordId: string,
    erasedSubjectId: string,
  ): Promise<void> {
    const sharing = await this.deps.linkRepo.listActiveSubjectLinksByZohoRecord(
      zohoModule,
      zohoRecordId,
    );
    for (const other of sharing) {
      if (other.entityId === erasedSubjectId) continue;
      await this.deps.linkRepo.tombstone({
        entityType: CRM_ENTITY.subject,
        entityId: other.entityId,
        tombstoneModule: CRM_TOMBSTONE_MODULE,
        tombstoneRecordId: CRM_TOMBSTONE_RECORD_ID,
      });
    }
  }

  /**
   * The purchase notes and "please convert" tasks the platform created for the subject. A note
   * left pending (its send was cut off) is looked up on its deal by title, as it may be in Zoho.
   */
  private async deleteNotesAndTasksForSubject(subjectId: string): Promise<CrmSyncResult | null> {
    const rows = await this.deps.linkRepo.listActiveLinksBySubject(subjectId, [
      CRM_ENTITY.note,
      CRM_ENTITY.task,
    ]);
    for (const row of rows) {
      for (const record of await this.zohoRecordsOf(row)) {
        const deleted = await this.deps.gateway.deleteRecord(record);
        if (deleted.status === "error") {
          return {
            outcome: "retry",
            error: new CrmGatewayError({
              code: deleted.code ?? "record_delete_failed",
              message: `${row.entityType}_delete_failed:${record.recordId}`,
              status: 503,
              retryable: true,
            }),
          };
        }
        try {
          await this.deps.gateway.purgeFromRecycleBin(record.recordId);
        } catch (err) {
          return {
            outcome: "retry",
            error: new CrmGatewayError({
              code: "recycle_bin_purge_failed",
              message: err instanceof Error ? err.message : "recycle_purge_failed",
              status: 503,
              retryable: true,
            }),
          };
        }
      }
      await this.deps.linkRepo.tombstone({
        entityType: row.entityType,
        entityId: row.entityId,
        tombstoneModule: CRM_TOMBSTONE_MODULE,
        tombstoneRecordId: CRM_TOMBSTONE_RECORD_ID,
      });
    }
    return null;
  }

  private async zohoRecordsOf(
    row: CrmRecordLinkRow,
  ): Promise<{ module: CrmModule; recordId: string }[]> {
    if (isRealZohoLink(row.zohoModule, row.zohoRecordId)) {
      return [{ module: row.zohoModule as CrmModule, recordId: row.zohoRecordId }];
    }
    const pending =
      row.zohoModule === CRM_NOTE_PENDING_MODULE ? readPendingNote(row.heldPayload) : null;
    if (!pending) return [];
    const noteIds = await this.deps.gateway.findNoteIds({
      parentModule: "Deals",
      parentId: pending.dealRecordId,
      title: pending.title,
    });
    return noteIds.map((recordId) => ({ module: "Notes" as const, recordId }));
  }

  private async cascadeDeleteDealsForSubject(
    subjectId: string,
    subjectLink: Awaited<ReturnType<ICrmRecordLinkRepository["findByEntity"]>>,
  ): Promise<CrmSyncResult | null> {
    const dealIds = new Set<string>();
    for (const dealLink of await this.deps.linkRepo.listActiveDealLinksBySubject(subjectId)) {
      if (isRealZohoLink(dealLink.zohoModule, dealLink.zohoRecordId)) {
        dealIds.add(dealLink.zohoRecordId);
      }
    }
    const contactId =
      subjectLink &&
      !subjectLink.erasedAt &&
      subjectLink.zohoModule === "Contacts" &&
      isRealZohoLink(subjectLink.zohoModule, subjectLink.zohoRecordId)
        ? subjectLink.zohoRecordId
        : null;
    if (contactId) {
      for (const dealId of await this.deps.gateway.findDealIdsByContact(contactId)) {
        dealIds.add(dealId);
      }
    }
    for (const dealId of dealIds) {
      const deleteDeal = await this.deps.gateway.deleteRecord({
        module: "Deals",
        recordId: dealId,
      });
      if (deleteDeal.status === "error") {
        return {
          outcome: "retry",
          error: new CrmGatewayError({
            code: deleteDeal.code ?? "deal_delete_failed",
            message: `deal_delete_failed:${dealId}`,
            status: 503,
            retryable: true,
          }),
        };
      }
      try {
        await this.deps.gateway.purgeFromRecycleBin(dealId);
      } catch (err) {
        return {
          outcome: "retry",
          error: new CrmGatewayError({
            code: "recycle_bin_purge_failed",
            message: err instanceof Error ? err.message : "deal_recycle_purge_failed",
            status: 503,
            retryable: true,
          }),
        };
      }
      await this.deps.linkRepo.tombstoneDealByZohoRecordId(dealId);
    }
    return null;
  }
}
