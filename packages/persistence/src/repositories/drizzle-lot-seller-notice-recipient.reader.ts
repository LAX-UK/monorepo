import type { Database } from "@auction/db";
import { legalEntityMember } from "@auction/db/schema";
import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import type { ILotSellerNoticeRecipientReader } from "../interfaces/lot-seller-notice-recipient.reader.js";

export class DrizzleLotSellerNoticeRecipientReader implements ILotSellerNoticeRecipientReader {
  constructor(private readonly db: Database) {}

  async listSellerNoticeUserIds(legalEntityId: string, tx?: Database): Promise<string[]> {
    const rows = await (tx ?? this.db)
      .selectDistinct({ userId: legalEntityMember.userId })
      .from(legalEntityMember)
      .where(
        and(
          eq(legalEntityMember.legalEntityId, legalEntityId),
          isNull(legalEntityMember.removedAt),
          isNotNull(legalEntityMember.acceptedAt),
          or(
            inArray(legalEntityMember.role, ["owner", "admin", "consignor"]),
            eq(legalEntityMember.isPrimaryAdmin, true),
          ),
        ),
      );
    return rows.map((r) => r.userId);
  }
}
