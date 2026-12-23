import type { IAdminKpiTrendService } from "../interfaces/admin-kpi-trend.js";
import type { ICreatedAtDailyCountRepository } from "../interfaces/created-at-daily-count.js";
import { AdminKpiTrendEngine } from "./admin-kpi-trend.engine.js";

export type { AdminKpiTrendBundle } from "../interfaces/admin-kpi-trend.js";

/** Counts new lots per UTC day (delegates to lot repository). */
export class AdminLotsKpiTrendService implements IAdminKpiTrendService {
  private readonly engine: AdminKpiTrendEngine;

  constructor(lotRepository: ICreatedAtDailyCountRepository) {
    this.engine = new AdminKpiTrendEngine((rangeStart) =>
      lotRepository.countCreatedAtByDay(rangeStart),
    );
  }

  getTrend(...args: Parameters<IAdminKpiTrendService["getTrend"]>) {
    return this.engine.getTrend(...args);
  }
}
