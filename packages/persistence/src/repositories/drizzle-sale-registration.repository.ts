import type { Database } from "@auction/db";
import {
  bidIdentityDirectory,
  bidUserProfile,
  legalEntity,
  legalEntityMember,
  saleRegistration,
} from "@auction/db/schema";
import type { LegalEntityMemberRole } from "@auction/types";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { DbTransaction } from "../interfaces/artist-delete.repository.js";
import type { ISalePaddleAllocator } from "../interfaces/sale-paddle-allocator.js";
import type {
  ISaleRegistrationRepository,
  InsertSaleRegistrationInput,
  RegistrationApprovedHook,
} from "../interfaces/sale-registration.repository.js";
import {
  type SaleRegistrationDbRow,
  mapSaleRegistrationRow,
} from "../lib/sale-registration-request.mapper.js";
import { createSalePaddleAllocator } from "./drizzle-sale-paddle.ledger.js";

export class DrizzleSaleRegistrationRepository implements ISaleRegistrationRepository {
  constructor(
    private readonly db: Database,
    private readonly paddles: ISalePaddleAllocator<DbTransaction> = createSalePaddleAllocator(),
  ) {}

  async listBySaleAndUser(saleId: string, userId: string) {
    const rows = await this.db
      .select()
      .from(saleRegistration)
      .where(and(eq(saleRegistration.saleId, saleId), eq(saleRegistration.userId, userId)))
      .orderBy(desc(saleRegistration.requestedAt));
    return rows.map((r) => mapSaleRegistrationRow(r));
  }

  async findBySaleUserEntity(saleId: string, userId: string, buyerLegalEntityId: string) {
    const [row] = await this.db
      .select()
      .from(saleRegistration)
      .where(
        and(
          eq(saleRegistration.saleId, saleId),
          eq(saleRegistration.userId, userId),
          eq(saleRegistration.buyerLegalEntityId, buyerLegalEntityId),
        ),
      )
      .limit(1);
    return row ? mapSaleRegistrationRow(row) : null;
  }

  async findByIdAndSale(registrationId: string, saleId: string) {
    const [row] = await this.db
      .select()
      .from(saleRegistration)
      .where(and(eq(saleRegistration.id, registrationId), eq(saleRegistration.saleId, saleId)))
      .limit(1);
    return row ? mapSaleRegistrationRow(row) : null;
  }

  async insert(input: InsertSaleRegistrationInput) {
    const [inserted] = await this.db
      .insert(saleRegistration)
      .values({
        saleId: input.saleId,
        userId: input.userId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        status: "pending",
        bidLimit: input.bidLimit,
      })
      .returning();
    return inserted ? mapSaleRegistrationRow(inserted) : null;
  }

  async reactivateToPending(id: string, bidLimit: string | null) {
    // Only a rejected or withdrawn registration is reopened, and an approval made automatically for
    // a bidder who needed none (it decided nothing about them). A repeated request that finds it
    // pending, or approved by a person, leaves it as it is and gets the current row back.
    const [updated] = await this.db
      .update(saleRegistration)
      .set({
        status: "pending",
        requestedAt: new Date(),
        bidLimit,
        decidedAt: null,
        decidedByUserId: null,
        rejectionReason: null,
        // An automatic row becomes the bidder's own request, and the arrival it never recorded
        // is cleared; a desk row stays a desk row.
        origin: sql`case when ${saleRegistration.origin} = 'automatic' then 'requested' else ${saleRegistration.origin} end`,
        checkedInAt: sql`case when ${saleRegistration.origin} = 'automatic' then null else ${saleRegistration.checkedInAt} end`,
      })
      .where(
        and(
          eq(saleRegistration.id, id),
          or(
            inArray(saleRegistration.status, ["rejected", "withdrawn"]),
            and(eq(saleRegistration.status, "approved"), eq(saleRegistration.origin, "automatic")),
          ),
        ),
      )
      .returning();
    if (updated) return mapSaleRegistrationRow(updated);
    const [current] = await this.db
      .select()
      .from(saleRegistration)
      .where(eq(saleRegistration.id, id))
      .limit(1);
    return current ? mapSaleRegistrationRow(current) : null;
  }

  async approveWithPaddle(
    registrationId: string,
    decidedByUserId: string,
    onApproved?: RegistrationApprovedHook,
  ) {
    return this.db.transaction(async (tx) => {
      const [target] = await tx
        .select({ saleId: saleRegistration.saleId })
        .from(saleRegistration)
        .where(eq(saleRegistration.id, registrationId))
        .limit(1);
      if (!target) return null;
      // The sale lock comes first, as in every paddle write, so approvals and check-ins never deadlock.
      await this.paddles.lockSale(tx, target.saleId);
      const [updated] = await tx
        .update(saleRegistration)
        .set({
          status: "approved",
          decidedAt: new Date(),
          decidedByUserId,
          rejectionReason: null,
        })
        .where(and(eq(saleRegistration.id, registrationId), eq(saleRegistration.status, "pending")))
        .returning();
      // Someone decided first: nothing is written and no paddle is taken.
      if (!updated) return null;
      const paddle = await this.paddles.allocate(tx, {
        saleId: updated.saleId,
        registrationId,
      });
      const approved = {
        registration: mapSaleRegistrationRow({ ...updated, paddleNumber: paddle.paddleNumber }),
        paddle,
      };
      if (onApproved) await onApproved(tx, approved);
      return approved;
    });
  }

  async setRejected(registrationId: string, decidedByUserId: string, reason: string | null) {
    const [updated] = await this.db
      .update(saleRegistration)
      .set({
        status: "rejected",
        decidedAt: new Date(),
        decidedByUserId,
        rejectionReason: reason,
      })
      .where(and(eq(saleRegistration.id, registrationId), eq(saleRegistration.status, "pending")))
      .returning();
    return updated ? mapSaleRegistrationRow(updated) : null;
  }

  async updateBidLimit(registrationId: string, bidLimit: string | null, decidedByUserId: string) {
    // The row is locked while it is read, so the limit it held is the one this change replaces.
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ status: saleRegistration.status, bidLimit: saleRegistration.bidLimit })
        .from(saleRegistration)
        .where(eq(saleRegistration.id, registrationId))
        .for("update")
        .limit(1);
      if (!current || current.status !== "approved") return null;
      const [updated] = await tx
        .update(saleRegistration)
        .set({ bidLimit, decidedAt: new Date(), decidedByUserId })
        .where(eq(saleRegistration.id, registrationId))
        .returning();
      return updated
        ? { row: mapSaleRegistrationRow(updated), previousBidLimit: current.bidLimit }
        : null;
    });
  }

  async listForAdmin(input: {
    saleId: string;
    status?: "pending" | "approved" | "rejected" | "withdrawn" | undefined;
  }) {
    const conditions = [eq(saleRegistration.saleId, input.saleId)];
    if (input.status) {
      conditions.push(eq(saleRegistration.status, input.status));
    }
    const regs = await this.db
      .select({
        id: saleRegistration.id,
        saleId: saleRegistration.saleId,
        userId: saleRegistration.userId,
        buyerLegalEntityId: saleRegistration.buyerLegalEntityId,
        status: saleRegistration.status,
        requestedAt: saleRegistration.requestedAt,
        decidedAt: saleRegistration.decidedAt,
        decidedByUserId: saleRegistration.decidedByUserId,
        bidLimit: saleRegistration.bidLimit,
        paddleNumber: saleRegistration.paddleNumber,
        checkedInAt: saleRegistration.checkedInAt,
        laxNotes: saleRegistration.laxNotes,
        rejectionReason: saleRegistration.rejectionReason,
        origin: saleRegistration.origin,
        userEmail: bidIdentityDirectory.email,
        userName: bidIdentityDirectory.name,
        kycStatus: bidUserProfile.kycStatus,
        buyerLegalEntityDisplayName: legalEntity.displayName,
        memberRole: legalEntityMember.role,
      })
      .from(saleRegistration)
      .leftJoin(bidIdentityDirectory, eq(bidIdentityDirectory.subjectId, saleRegistration.userId))
      .leftJoin(bidUserProfile, eq(bidUserProfile.userId, saleRegistration.userId))
      .leftJoin(legalEntity, eq(legalEntity.id, saleRegistration.buyerLegalEntityId))
      .leftJoin(
        legalEntityMember,
        and(
          eq(legalEntityMember.legalEntityId, saleRegistration.buyerLegalEntityId),
          eq(legalEntityMember.userId, saleRegistration.userId),
          isNull(legalEntityMember.removedAt),
        ),
      )
      .where(and(...conditions))
      .orderBy(desc(saleRegistration.requestedAt));

    return regs.map((r) => ({
      ...mapSaleRegistrationRow({
        id: r.id,
        saleId: r.saleId,
        userId: r.userId,
        buyerLegalEntityId: r.buyerLegalEntityId,
        status: r.status,
        requestedAt: r.requestedAt,
        decidedAt: r.decidedAt,
        decidedByUserId: r.decidedByUserId,
        bidLimit: r.bidLimit,
        laxNotes: r.laxNotes,
        rejectionReason: r.rejectionReason,
        paddleNumber: r.paddleNumber,
        checkedInAt: r.checkedInAt,
        origin: r.origin,
      } as SaleRegistrationDbRow),
      userEmail: r.userEmail,
      userName: r.userName,
      kycStatus: r.kycStatus,
      buyerLegalEntityDisplayName: r.buyerLegalEntityDisplayName,
      memberRole: (r.memberRole ?? null) as LegalEntityMemberRole | null,
    }));
  }
}
