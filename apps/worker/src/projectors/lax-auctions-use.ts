import {
  userIdentityDeletedPayloadSchemaV1,
  userIdentityMergedPayloadSchemaV1,
} from "@auction/identity-contracts";
import type { ILaxAuctionsUseRepository } from "@auction/persistence/interfaces";
import { userLaxAuctionsJoinedPayloadSchemaV1 } from "@auction/types";
import type { DomainEventProjectorRow } from "../interfaces/domain-event-projector.reader.js";
import type { ILaxAuctionsMergeAccountReader } from "../interfaces/lax-auctions-merge-account.reader.js";
import type { ProjectorRunContext } from "./lib/projector.types.js";

export const LAX_AUCTIONS_USE_PROJECTOR = "lax_auctions_use";

export const LAX_AUCTIONS_USE_EVENT_TYPES = [
  "user.lax_auctions_joined",
  "user.identity_merged",
  "user.identity_deleted",
] as const;

/**
 * The projector cannot apply an event yet because something it reads has not caught up. It is
 * not a failure: the batch stops here and the event is tried again on the next run, without
 * counting toward skipping it as a poison event.
 */
export class LaxAuctionsUseNotReady extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "LaxAuctionsUseNotReady";
  }
}

export type LaxAuctionsUseProjectorPorts = {
  use: ILaxAuctionsUseRepository;
  accounts: ILaxAuctionsMergeAccountReader;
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
  row: Pick<DomainEventProjectorRow, "id" | "eventType" | "payload">,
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
      const { subjectId: survivingSubjectId, retiredSubjectId } = payload;
      await ports.use.foldMerged({
        survivingSubjectId,
        retiredSubjectId,
        // Asked only once the retired record is known to exist and both rows are locked.
        resolveCreatedAt: async () => {
          const found = await ports.accounts.read([survivingSubjectId, retiredSubjectId], row.id);
          const surviving = found.createdAt.get(survivingSubjectId);
          const retired = found.createdAt.get(retiredSubjectId);
          if (surviving && retired) return { surviving, retired };
          // "Joined" follows the account created first, so the fold needs both times and
          // nothing is guessed. If the directory has not applied this event yet the times may
          // simply not be there yet: retry. If it has, an account was erased and the times are
          // gone for good, so the retired record is dropped.
          if (!found.directoryReachedEvent) {
            throw new LaxAuctionsUseNotReady(
              "lax_auctions_use_merge_waiting_for_identity_directory",
            );
          }
          return null;
        },
      });
      return;
    }
    case "user.identity_deleted": {
      const payload = userIdentityDeletedPayloadSchemaV1.parse(row.payload);
      await ports.use.deleteForSubject(payload.subjectId);
      return;
    }
  }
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
        applyLaxAuctionsUseEvent({ ...laxAuctionsUseIn(tx), recordingFrom }, row),
      );
      maxId = row.id;
    } catch (err) {
      if (err instanceof LaxAuctionsUseNotReady) {
        log.debug({ eventId: row.id, reason: err.message }, "lax_auctions_use_waiting");
        break;
      }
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
