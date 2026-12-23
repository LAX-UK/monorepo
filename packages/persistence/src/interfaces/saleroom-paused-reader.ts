/** Which sales have their saleroom session paused. One batched read for a page of sales. */
export interface ISaleroomPausedReader {
  findPausedSaleIds(saleIds: string[]): Promise<Set<string>>;
}
