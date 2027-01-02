import type { Database } from "@auction/db";
import { absenteeBid, bid, bidIdentityDirectory, domainEvent, lot } from "@auction/db/schema";
import type { IEmailService } from "@auction/email";
import { writeBidUserProfile } from "@auction/persistence/bid-user-profile-sync";
import type { IAdminUserSuspender } from "@auction/persistence/interfaces";
import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { signOutSuspended } from "../../services/admin/suspension-sign-out.js";
import type { ISessionTerminator } from "../../services/interfaces/session-terminator.js";

const SUSPENDED_EVENT = "bid.user_suspended";
const UNSUSPENDED_EVENT = "bid.user_unsuspended";
const PROXY_CANCELLED_EVENT = "bid.proxy_cancelled";
const SUSPENSION_REASON = "account_suspended";

/**
 * Suspension and its audit trail share one transaction: each account's profile and its
 * `domain_events` row (actor, reason) commit together or not at all. The notification emails are
 * queued afterwards, so a mail failure never undoes a suspension that is already recorded.
 *
 * The same transaction also withdraws the account's standing instructions: proxy maximums on
 * active lots are cleared (one `bid.proxy_cancelled` event per lot) and scheduled absentee bids
 * are voided, so nothing keeps competing on behalf of a suspended account. Bids already placed
 * stay on the record; close-time winner selection excludes suspended bidders.
 *
 * Once committed, each person is signed out everywhere, and the number of sign-ins ended is added
 * to their audit event. Unsuspending restores no sign-in.
 */
export class DrizzleAdminUserSuspender implements IAdminUserSuspender {
  constructor(
    private readonly db: Database,
    private readonly sessions: ISessionTerminator,
    private readonly hooks?: {
      emailService?: IEmailService;
      accountSuspendedSupportEmail?: string;
    },
  ) {}

  async suspendMany(input: {
    userIds: string[];
    reason: string;
    actorUserId: string;
    bulk: boolean;
  }): Promise<void> {
    const userIds = [...new Set(input.userIds)];
    if (userIds.length === 0) return;

    const recipients = this.hooks?.emailService
      ? await this.db
          .select({
            subjectId: bidIdentityDirectory.subjectId,
            email: bidIdentityDirectory.email,
            name: bidIdentityDirectory.name,
          })
          .from(bidIdentityDirectory)
          .where(inArray(bidIdentityDirectory.subjectId, userIds))
      : [];

    const suspendedAt = new Date();
    const events = await this.db.transaction(async (tx) => {
      for (const userId of userIds) {
        await writeBidUserProfile(tx, userId, { suspendedAt, suspendedReason: input.reason });
      }
      await this.withdrawStandingInstructions(tx, userIds, suspendedAt);
      return tx
        .insert(domainEvent)
        .values(
          userIds.map((userId) => ({
            aggregateType: "user",
            aggregateId: userId,
            eventType: SUSPENDED_EVENT,
            producer: "apps/api",
            payload: { reason: input.reason, bulk: input.bulk },
            actorUserId: input.actorUserId,
            schemaVersion: 1,
          })),
        )
        .returning({ id: domainEvent.id, userId: domainEvent.aggregateId });
    });

    await this.recordSessionsEnded(events, await signOutSuspended(this.sessions, userIds));

    const emailService = this.hooks?.emailService;
    if (!emailService) return;
    for (const person of recipients) {
      if (!person.email) continue;
      try {
        await emailService.enqueue({
          template: "account-suspended",
          to: person.email,
          userId: person.subjectId,
          category: "auth",
          vars: {
            userName: person.name,
            supportContactEmail: this.hooks?.accountSuspendedSupportEmail ?? "support@lax.bid",
          },
        });
      } catch {
        // The suspension and its audit entry are committed; a queueing failure must not undo them.
      }
    }
  }

  private async recordSessionsEnded(
    events: readonly { id: number; userId: string }[],
    ended: ReadonlyMap<string, number>,
  ): Promise<void> {
    for (const event of events) {
      const sessionsEnded = ended.get(event.userId);
      if (sessionsEnded === undefined) continue;
      try {
        await this.db
          .update(domainEvent)
          .set({
            payload: sql`${domainEvent.payload} || jsonb_build_object('sessionsEnded', ${sessionsEnded}::int)`,
          })
          .where(eq(domainEvent.id, event.id));
      } catch (error) {
        // The person is suspended and signed out; only the count is missing from the entry.
        console.error("suspension_sessions_ended_not_recorded", { userId: event.userId, error });
      }
    }
  }

  private async withdrawStandingInstructions(
    tx: Pick<Database, "update" | "select" | "insert">,
    userIds: string[],
    at: Date,
  ): Promise<void> {
    const activeLots = tx.select({ id: lot.id }).from(lot).where(eq(lot.status, "active"));
    const cleared = await tx
      .update(bid)
      .set({ maxAutoBidAmount: null, isAutoBid: false, autoBidStepAmount: null })
      .where(
        and(
          inArray(bid.bidderId, userIds),
          inArray(bid.lotId, activeLots),
          or(isNotNull(bid.maxAutoBidAmount), eq(bid.isAutoBid, true)),
        ),
      )
      .returning({
        lotId: bid.lotId,
        bidderId: bid.bidderId,
        buyerLegalEntityId: bid.buyerLegalEntityId,
      });
    const perLot = new Map<string, (typeof cleared)[number]>();
    for (const row of cleared) perLot.set(`${row.lotId}:${row.bidderId}`, row);
    if (perLot.size > 0) {
      await tx.insert(domainEvent).values(
        [...perLot.values()].map((row) => ({
          aggregateType: "lot",
          aggregateId: row.lotId,
          eventType: PROXY_CANCELLED_EVENT,
          producer: "apps/api",
          payload: {
            lotId: row.lotId,
            bidderUserId: row.bidderId,
            buyerLegalEntityId: row.buyerLegalEntityId,
            reason: SUSPENSION_REASON,
          },
          actorUserId: null,
          schemaVersion: 1,
        })),
      );
    }
    await tx
      .update(absenteeBid)
      .set({ status: "voided", cancelledAt: at, cancellationReason: SUSPENSION_REASON })
      .where(and(inArray(absenteeBid.userId, userIds), eq(absenteeBid.status, "scheduled")));
  }

  async unsuspendMany(input: {
    userIds: string[];
    actorUserId: string;
    bulk: boolean;
  }): Promise<void> {
    const userIds = [...new Set(input.userIds)];
    if (userIds.length === 0) return;
    await this.db.transaction(async (tx) => {
      for (const userId of userIds) {
        await writeBidUserProfile(tx, userId, { suspendedAt: null, suspendedReason: null });
      }
      await tx.insert(domainEvent).values(
        userIds.map((userId) => ({
          aggregateType: "user",
          aggregateId: userId,
          eventType: UNSUSPENDED_EVENT,
          producer: "apps/api",
          payload: { bulk: input.bulk },
          actorUserId: input.actorUserId,
          schemaVersion: 1,
        })),
      );
    });
  }
}
