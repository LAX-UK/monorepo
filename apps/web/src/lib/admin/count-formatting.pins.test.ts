/**
 * Pins the exact strings the staff list view models print for counts, before and after they moved
 * from a local `Intl.NumberFormat("en-GB")` to the staff kit's `formatStaffNumber`. The reference
 * is the old formatter itself, so a count never changes how it reads (grouping, no compact "k").
 */
import { describe, expect, it } from "vitest";
import {
  lotCountLabel as artistLotCountLabel,
  artistsMetrics,
  artistsRangeSummary,
} from "./artists/artists-staff-list.vm";
import {
  assignmentsLabel,
  categoriesMetrics,
  categoriesRangeSummary,
} from "./categories/categories-staff-list.vm";
import { amlMetrics, amlRangeSummary } from "./compliance/aml-staff-list.vm";
import { sofMetrics, sofRangeSummary } from "./compliance/sof-staff-list.vm";
import {
  conditionReportsMetrics,
  conditionReportsRangeSummary,
} from "./condition-reports/condition-reports-staff-list.vm";
import { dataRequestsMetrics } from "./data-requests/data-requests.vm";
import { accountingRangeSummary } from "./finance/accounting-queue.vm";
import { disputesRangeSummary } from "./finance/disputes-staff-list.vm";
import { manualReviewMetrics, paymentsRangeSummary } from "./finance/payments-staff-list.vm";
import { payoutsMetrics, payoutsRangeSummary } from "./finance/payouts-staff-list.vm";
import { lotsMetrics, lotsRangeSummary } from "./lots/lots-staff-list.vm";
import { onboardingMetrics, onboardingRangeSummary } from "./onboarding-issues-staff-list.vm";
import {
  legalEntitiesMetrics,
  legalEntitiesRangeSummary,
} from "./people/legal-entities-staff-list.vm";
import { lotCountLabel as saleLotCountLabel } from "./sales/sale-state-line";
import { salesMetrics, salesRangeSummary } from "./sales/sales-staff-list.vm";
import {
  submissionsMetrics,
  submissionsRangeSummary,
} from "./submissions/submissions-staff-list.vm";
import { capacityLabel, venuesRangeSummary } from "./venues/venues-staff-list.vm";

const REF = new Intl.NumberFormat("en-GB");
const n = (v: number) => REF.format(v);
// 0, 1, a thousand boundary, and the sizes the kit's compact `formatCount` would shorten.
const VALUES = [0, 1, 2, 999, 1000, 12345, 99999, 100000, 1234567, 123456789];

const values = (metrics: readonly { value?: unknown }[]) => metrics.map((m) => m.value);

describe("count formatting stays as it was", () => {
  it("prints grouped full numbers, never compact", () => {
    expect(n(1234567)).toBe("1,234,567");
    expect(n(100000)).toBe("100,000");
  });

  it.each(VALUES)("range summaries for %i", (total) => {
    const offset = 50;
    const shown = 50;
    const range = `${n(offset + 1)}–${n(offset + shown)}`;
    const tail = (noun: string) => `${range} of ${n(total)} ${noun}`;
    expect(amlRangeSummary(offset, shown, total)).toBe(
      tail(total === 1 ? "screening" : "screenings"),
    );
    expect(sofRangeSummary(offset, shown, total)).toContain(`${range} of ${n(total)} `);
    expect(artistsRangeSummary(offset, shown, total)).toBe(
      tail(total === 1 ? "artist" : "artists"),
    );
    expect(categoriesRangeSummary(offset, shown, total)).toBe(
      tail(total === 1 ? "category" : "categories"),
    );
    expect(conditionReportsRangeSummary(offset, shown, total)).toBe(
      tail(total === 1 ? "request" : "requests"),
    );
    expect(accountingRangeSummary(offset, shown, total)).toContain(`${range} of ${n(total)} `);
    expect(disputesRangeSummary(offset, shown, total)).toContain(`${range} of ${n(total)} `);
    expect(paymentsRangeSummary(offset, shown, total)).toBe(
      tail(total === 1 ? "payment" : "payments"),
    );
    expect(payoutsRangeSummary(offset, shown, total)).toBe(
      tail(total === 1 ? "payout" : "payouts"),
    );
    expect(lotsRangeSummary(offset, shown, total)).toBe(tail(total === 1 ? "lot" : "lots"));
    expect(onboardingRangeSummary(offset, shown, total)).toBe(tail(total === 1 ? "item" : "items"));
    expect(legalEntitiesRangeSummary(offset, shown, total)).toBe(
      tail(total === 1 ? "legal entity" : "legal entities"),
    );
    expect(salesRangeSummary(offset, shown, total)).toBe(tail(total === 1 ? "sale" : "sales"));
    expect(submissionsRangeSummary(offset, shown, total)).toBe(
      tail(total === 1 ? "submission" : "submissions"),
    );
    expect(venuesRangeSummary(offset, shown, total)).toBe(tail(total === 1 ? "venue" : "venues"));
  });

  it.each(VALUES)("labels for %i", (v) => {
    expect(artistLotCountLabel(v)).toBe(
      v === 0 ? "No lots yet" : `${n(v)} ${v === 1 ? "lot" : "lots"}`,
    );
    expect(saleLotCountLabel(v)).toBe(
      v === 0 ? "No lots yet" : `${n(v)} ${v === 1 ? "lot" : "lots"}`,
    );
    expect(assignmentsLabel(v)).toBe(
      v === 0 ? "Not used yet" : `${n(v)} ${v === 1 ? "assignment" : "assignments"}`,
    );
    expect(capacityLabel(v)).toBe(`${n(v)} ${v === 1 ? "person" : "people"}`);
  });

  it.each(VALUES)("headline metrics for %i", (v) => {
    const expected = n(v);
    expect(
      values(amlMetrics({ awaitingTriage: v, triaged: v, escalated: v, total: v } as never)),
    ).toEqual([expected, expected, expected, expected]);
    expect(
      values(sofMetrics("pending", { awaitingTriage: v, triaged: v, total: v } as never)),
    ).toEqual([expected, expected, expected]);
    expect(values(sofMetrics("rejected", { total: v } as never))).toEqual([expected]);
    expect(
      values(artistsMetrics({ total: v, pendingReview: v, makerSellers: v, featured: v } as never)),
    ).toEqual([expected, expected, expected, expected]);
    expect(
      values(
        categoriesMetrics({
          activeCount: v,
          archivedCount: v,
          usageTotals: { lots: v, sales: 1, submissions: 2 },
          mostUsedCategory: null,
        } as never),
      ),
    ).toEqual([expected, expected, n(v + 3)]);
    expect(
      values(conditionReportsMetrics({ open: v, fulfilled: v, declined: v, total: v } as never)),
    ).toEqual([expected, expected, expected]);
    expect(values(manualReviewMetrics({ total: v, financeHolds: v, complianceHolds: v }))).toEqual([
      expected,
      expected,
      expected,
    ]);
    expect(
      values(
        payoutsMetrics({
          scheduled: v,
          inTransit: v,
          failed: v,
          clawbackPending: 0,
          totalNet: "1234567.89",
        } as never),
      ),
    ).toEqual([expected, expected, "£1,234,567.89", expected]);
    expect(
      values(
        legalEntitiesMetrics({
          total: v,
          byStatus: { approved: v, under_review: v, connect_pending: 0 },
          stripeDueCount: v,
        } as never),
      ),
    ).toEqual([expected, expected, expected, expected]);
    expect(
      values(
        submissionsMetrics({
          awaitingReview: v,
          qualityGaps: v,
          reviewedToday: v,
          avgQueueAgeDays: v,
        } as never),
      ),
    ).toEqual([expected, expected, expected, `${expected} ${v === 1 ? "day" : "days"}`]);
    expect(
      values(
        lotsMetrics({
          liveCount: v,
          endingSoonCount: v,
          draftCount: v,
          totalHammerValue: "1234567.89",
        } as never),
      ),
    ).toEqual([expected, expected, expected, "£1,234,567.89"]);
  });

  it("onboarding, sales and data request headline numbers", () => {
    expect(
      values(
        salesMetrics(
          {} as never,
          {
            activeCount: 1234567,
            upcomingCount: 100000,
            draftCount: 0,
            atgHammerValue: "0",
            hammerValue: "0",
          } as never,
        ),
      ).slice(0, 3),
    ).toEqual(["1,234,567", "100,000", "0"]);
    expect(
      values(
        dataRequestsMetrics({
          open: 1234567,
          dueSoon: 100000,
          overdue: 0,
          answeredLast12Months: { answered: 200000, onTime: 99999 },
        } as never),
      ).slice(0, 4),
    ).toEqual(["1,234,567", "100,000", "0", "99,999 of 200,000"]);
    expect(onboardingMetrics).toBeTypeOf("function");
  });
});
