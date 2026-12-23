import type { Database } from "@auction/db";
import { sql } from "drizzle-orm";
import {
  HOME_QUEUE_AGE_KEYS,
  type HomeQueueAge,
  type HomeQueueAgeKey,
  type HomeQueueAges,
  type IAdminHomeQueueAgesReader,
} from "../interfaces/admin-home-queue-ages.reader.js";
import { num, rowsOf } from "./home-sql.js";

const asDate = (v: unknown): Date | null => {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v : new Date(String(v));
};

/**
 * One statement, one row per queue: the oldest item and, where items carry a legal or agreed due
 * time, the next one and how many are past it. Each branch reads an indexed status.
 */
export class DrizzleAdminHomeQueueAgesReader implements IAdminHomeQueueAgesReader {
  constructor(private readonly db: Database) {}

  async readQueueAges(now: Date): Promise<HomeQueueAges> {
    const rows = rowsOf(
      await this.db.execute(sql`
        SELECT 'manual_review' AS key, min(created_at) AS oldest, NULL::timestamptz AS due, 0 AS past
        FROM payment WHERE status = 'requires_manual_review'
        UNION ALL
        SELECT 'telephone_bookings', min(created_at), NULL::timestamptz, 0
        FROM telephone_bid_booking WHERE status = 'requested'
        UNION ALL
        SELECT 'condition_reports', min(created_at), NULL::timestamptz, 0
        FROM condition_report_request WHERE status IN ('pending', 'in_progress')
        UNION ALL
        SELECT 'submissions', min(created_at), NULL::timestamptz, 0
        FROM item_submission WHERE status = 'under_review' AND deleted_at IS NULL
        UNION ALL
        SELECT 'failed_payouts', min(created_at), NULL::timestamptz, 0
        FROM payout WHERE status = 'failed'
        UNION ALL
        SELECT 'disputes', min(created_at), min(due_by),
               count(*) FILTER (WHERE due_by < ${now})
        FROM dispute_case WHERE closed_at IS NULL AND evidence_submitted = false
      `),
    );
    const keys = new Set<string>(HOME_QUEUE_AGE_KEYS);
    const ages: HomeQueueAges = {};
    for (const r of rows) {
      const key = String(r.key);
      if (!keys.has(key)) continue;
      const age: HomeQueueAge = {
        oldestAt: asDate(r.oldest),
        dueAt: asDate(r.due),
        pastDeadline: num(r.past),
      };
      ages[key as HomeQueueAgeKey] = age;
    }
    return ages;
  }
}
