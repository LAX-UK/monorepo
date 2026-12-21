import type { Database } from "@auction/db";
import { bidUserProfile } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import type { IStaffDepartmentReader } from "../interfaces/staff-department.reader.js";

export class DrizzleStaffDepartmentReader implements IStaffDepartmentReader {
  constructor(private readonly db: Database) {}

  async getDepartment(userId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ department: bidUserProfile.staffDepartment })
      .from(bidUserProfile)
      .where(eq(bidUserProfile.userId, userId))
      .limit(1);
    return row?.department ?? null;
  }
}
