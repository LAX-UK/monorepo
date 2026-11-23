import type { Database } from "@auction/db";
import { bidHomeSetting } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import type { IBidHomeSettings } from "../interfaces/sale-cover.repository.js";

const SELLING_IMAGE_KEY = "selling_image";

/** Staff choices for the LAX Bid home page that belong to no sale, one row per setting. */
export class DrizzleBidHomeSettings implements IBidHomeSettings {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async sellingImageKey(): Promise<string | null> {
    const [row] = await this.db
      .select({ value: bidHomeSetting.value })
      .from(bidHomeSetting)
      .where(eq(bidHomeSetting.key, SELLING_IMAGE_KEY))
      .limit(1);
    return row?.value ?? null;
  }

  async setSellingImageKey(key: string | null, actorUserId: string): Promise<void> {
    if (key === null) {
      await this.db.delete(bidHomeSetting).where(eq(bidHomeSetting.key, SELLING_IMAGE_KEY));
      return;
    }
    const at = this.now();
    await this.db
      .insert(bidHomeSetting)
      .values({ key: SELLING_IMAGE_KEY, value: key, updatedAt: at, updatedBy: actorUserId })
      .onConflictDoUpdate({
        target: bidHomeSetting.key,
        set: { value: key, updatedAt: at, updatedBy: actorUserId },
      });
  }
}
