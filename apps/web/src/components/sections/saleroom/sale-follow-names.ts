/** What a follow control is called when it sits among other sales' controls. */
export type SaleFollowNames = { off: string; on: string };

/** "Remind me about {sale}" while a reminder is off, "Following {sale}" once it is on. */
export function saleFollowNames(label: string, saleTitle: string): SaleFollowNames {
  return { off: `${label} about ${saleTitle}`, on: `Following ${saleTitle}` };
}
