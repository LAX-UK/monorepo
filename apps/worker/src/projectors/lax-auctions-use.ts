import { bidIdentityDirectory } from "@auction/db/schema";
import {
  userIdentityDeletedPayloadSchemaV1,
  userIdentityMergedPayloadSchemaV1,
} from "@auction/identity-contracts";
import type { ILaxAuctionsUseRepository } from "@auction/persistence/interfaces";
import { userLaxAuctionsJoinedPayloadSchemaV1 } from "@auction/types";
import { inArray } from "drizzle-orm";
import type { DomainEventProjectorRow } from "../interfaces/domain-event-projector.reader.js";
import type { ProjectorDbConnection } from "../interfaces/worker-db.types.js";
import type { ProjectorRunContext } from "./lib/projector.types.js";

export const LAX_AUCTIONS_USE_PROJECTOR = "lax_auctions_use";

export const LAX_AUCTIONS_USE_EVENT_TYPES = [
  "user.lax_auctions_joined",
  "user.identity_merged",
  "user.identity_deleted",
] as const;

/** When each account was created, as Bid's identity directory keeps it. */
export type AccountCreatedAtReader = (
  subjectIds: readonly string[],
) => Promise<ReadonlyMap<string, Date>>;

export type LaxAuctionsUseProjectorPorts = {
  use: ILaxAuctionsUseRepository;
  accountCreatedAt: AccountCreatedAtReader;
  /** When recording starts; null while it has not been switched on. */
  recordingFrom: Date | null;
};

/**
 * Applies one event. Every branch is safe to replay: joined sets a time only when none is set, a
 * merge does nothing once the retired record is gone, and a delete removes a row that may already
 * be gone.
 */
export async function applyLaxAuctionsUseEvent(
  ports: LaxAuctionsUseProjectorPorts,
  row: Pick<DomainEventProjectorRow, "eventType" | "payload">,
): Promise<void> {
  switch (row.eventType) {
    case "user.lax_auctions_joined": {
      const payload = userLaxAuctionsJoinedPayloadSchemaV1.parse(row.payload);
      const joinedAt = new Date(payload.joinedAt);
      // Only accounts created once recording has started count as joined, so a start date set
      // after launch never rewrites history. Before it is set nothing is recorded.
      if (!ports.recordingFrom || joinedAt.getTime() < ports.recordingFrom.getTime()) return;
      await ports.use.recordJoined(payload.subjectId, joinedAt);
      return;
    }
    case "user.identity_merged": {
      const payload = userIdentityMergedPayloadSchemaV1.parse(row.payload);
      if (payload.subjectId === payload.retiredSubjectId) {
        throw new Error("identity_merge_subjects_must_differ");
      }
      const created = await ports.accountCreatedAt([payload.subjectId, payload.retiredSubjectId]);
      const survivingCreatedAt = created.get(payload.subjectId);
      const retiredCreatedAt = created.get(payload.retiredSubjectId);
      if (!survivingCreatedAt || !retiredCreatedAt) {
        // "Joined" follows the account created first, so the fold cannot be done without both
        // times. The directory projector runs first, so this clears on a later run; the failure
        // is recorded meanwhile. Nothing is guessed.
        throw new Error("lax_auctions_use_merge_account_created_at_missing");
      }
      await ports.use.foldMerged(
        { subjectId: payload.subjectId, accountCreatedAt: survivingCreatedAt },
        { subjectId: payload.retiredSubjectId, accountCreatedAt: retiredCreatedAt },
      );
      return;
    }
    case "user.identity_deleted": {
      const payload = userIdentityDeletedPayloadSchemaV1.parse(row.payload);
      await ports.use.deleteForSubject(payload.subjectId);
      return;
    }
  }
}

function readAccountCreatedAt(tx: ProjectorDbConnection): AccountCreatedAtReader {
  return async (subjectIds) => {
    const rows = await tx
      .select({
        subjectId: bidIdentityDirectory.subjectId,
        identityCreatedAt: bidIdentityDirectory.identityCreatedAt,
      })
      .from(bidIdentityDirectory)
      .where(inArray(bidIdentityDirectory.subjectId, [...subjectIds]));
    return new Map(rows.map((row) => [row.subjectId, row.identityCreatedAt]));
  };
}

function recordingFromOf(ctx: ProjectorRunContext): Date | null {
  const value = ctx.env?.LAX_AUCTIONS_RECORDING_FROM;
  return value ? new Date(value) : null;
}

/** Keeps Bid's record of LAX Auctions use in step with Identity's joined, merge and erase events. */
export async function processLaxAuctionsUse(ctx: ProjectorRunContext): Promise<void> {
  const laxAuctionsUseIn = ctx.laxAuctionsUseIn;
  if (!laxAuctionsUseIn) throw new Error("lax_auctions_use_missing_repository");
  const { domainEventReader, projectorStateRepo, projectorFailureRecorder, log } = ctx;
  await projectorStateRepo.ensureCursor(LAX_AUCTIONS_USE_PROJECTOR);
  const cursor = await projectorStateRepo.getCursor(LAX_AUCTIONS_USE_PROJECTOR);
  const rows = await domainEventReader.listAfterCursor(cursor, {
    eventTypes: [...LAX_AUCTIONS_USE_EVENT_TYPES],
    limit: 50,
  });
  if (rows.length === 0) return;

  const recordingFrom = recordingFromOf(ctx);
  let maxId = cursor;
  for (const row of rows) {
    try {
      await ctx.transactionRunner.runInTransaction((tx) =>
        applyLaxAuctionsUseEvent(
          {
            use: laxAuctionsUseIn(tx),
            accountCreatedAt: readAccountCreatedAt(tx),
            recordingFrom,
          },
          row,
        ),
      );
      maxId = row.id;
    } catch (err) {
      const failure = await projectorFailureRecorder.record({
        log,
        projectorName: LAX_AUCTIONS_USE_PROJECTOR,
        eventId: row.id,
        err,
      });
      if (failure.action === "skip") {
        maxId = row.id;
        continue;
      }
      break;
    }
  }

  if (maxId > cursor) {
    await projectorStateRepo.advanceCursor(LAX_AUCTIONS_USE_PROJECTOR, maxId);
  }
}
