/**
 * Splits order-level succeeded refunds across lines by weight, in proportion to each line's
 * `unitPricePence` (last line with a weight gets the rounding remainder). A line with no weight
 * takes no share.
 */
export function allocateOrderLevelRefundsToLines(
  orderLevelSucceededPence: number,
  lines: Array<{ id: string; unitPricePence: number }>,
): Map<string, number> {
  const allocated = new Map<string, number>();
  if (orderLevelSucceededPence <= 0 || lines.length === 0) {
    return allocated;
  }
  const weighted = lines.filter((line) => line.unitPricePence > 0);
  const orderTotal = weighted.reduce((sum, line) => sum + line.unitPricePence, 0);
  if (orderTotal <= 0) {
    return allocated;
  }
  let assigned = 0;
  for (let index = 0; index < weighted.length; index++) {
    const line = weighted[index];
    if (!line) continue;
    const share =
      index === weighted.length - 1
        ? orderLevelSucceededPence - assigned
        : Math.floor((orderLevelSucceededPence * line.unitPricePence) / orderTotal);
    allocated.set(line.id, share);
    assigned += share;
  }
  return allocated;
}

export function computeEffectiveLineRefundedPence(
  lines: Array<{ id: string; unitPricePence: number }>,
  succeededRefunds: Array<{ amountPence: number; orderLineId: string | null }>,
): Map<string, number> {
  const directByLine = new Map<string, number>();
  let orderLevelSucceeded = 0;
  for (const row of succeededRefunds) {
    if (row.orderLineId) {
      directByLine.set(row.orderLineId, (directByLine.get(row.orderLineId) ?? 0) + row.amountPence);
    } else {
      orderLevelSucceeded += row.amountPence;
    }
  }
  // An order-level refund is shared over what each line has left, so a line already refunded on
  // its own (a print and its frame refunded together, say) is never credited a second time.
  const orderLevelShare = allocateOrderLevelRefundsToLines(
    orderLevelSucceeded,
    lines.map((line) => ({
      id: line.id,
      unitPricePence: Math.max(0, line.unitPricePence - (directByLine.get(line.id) ?? 0)),
    })),
  );
  const effective = new Map<string, number>();
  for (const line of lines) {
    effective.set(line.id, (directByLine.get(line.id) ?? 0) + (orderLevelShare.get(line.id) ?? 0));
  }
  return effective;
}
