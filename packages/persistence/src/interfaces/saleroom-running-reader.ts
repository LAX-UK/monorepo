/**
 * Which sales have a saleroom session running: live or paused. A room in progress keeps its lots
 * open past their planned close, so a public page tells it apart from a stalled close. One
 * batched read for a page of sales.
 */
export interface ISaleroomRunningReader {
  findRunningSaleIds(saleIds: readonly string[]): Promise<Set<string>>;
}
