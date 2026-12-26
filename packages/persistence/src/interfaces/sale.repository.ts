import type { CreateSaleInput, Sale, SaleStatus } from "@auction/types";
import type { ListSalesFilter } from "./filters.js";

export interface ISaleRepository {
  findById(id: string): Promise<Sale | null>;
  /** Locks the sale row (FOR NO KEY UPDATE) until the surrounding transaction ends. */
  findByIdForUpdate(id: string): Promise<Sale | null>;
  /** Batch fetch by ids — returns only the rows that exist (order not guaranteed). */
  findByIds(ids: string[]): Promise<Sale[]>;
  create(input: CreateSaleInput): Promise<Sale>;
  list(filter: ListSalesFilter): Promise<Sale[]>;
  countMatching(filter: Omit<ListSalesFilter, "limit" | "offset" | "sort">): Promise<number>;
  /** Sales that may need status sync after lot transitions. */
  findWithStatuses(statuses: SaleStatus[]): Promise<Sale[]>;
  /**
   * With `expectedUpdatedAt` the write applies only while the sale still has that `updatedAt`
   * (to the millisecond); otherwise it throws a 409 `LotError` with code `stale_version`.
   */
  update(
    id: string,
    patch: Partial<CreateSaleInput>,
    options?: { expectedUpdatedAt?: Date },
  ): Promise<Sale>;
  updateStatus(id: string, status: SaleStatus): Promise<void>;
  /**
   * Moves the sale to `to` only if it is currently in one of `from`; the row lock it takes is held
   * until the surrounding transaction ends. Returns false (and changes nothing) otherwise.
   */
  transitionStatus(id: string, from: readonly SaleStatus[], to: SaleStatus): Promise<boolean>;
  /** UTC day counts for admin KPI trends (created_at >= rangeStart, non-deleted sales). */
  countCreatedAtByDay(rangeStart: Date): Promise<Map<string, number>>;
  /** Average non-deleted lots per non-deleted sale. */
  avgLotsPerSale(): Promise<number>;
}
