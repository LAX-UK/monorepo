/** What a one-type opt-out link stops, in the words of "You will stop receiving ___ email". */
export function labelForNotification(type: string | null): string {
  switch (type) {
    case "lot_ended_seller":
      return "seller lot ended";
    // Both ending-soon alerts share one email, and the email's footer says "closing soon emails".
    case "lot_ending_soon":
    case "watchlist_ending_soon":
      return "closing soon";
    default:
      return "this type of";
  }
}
