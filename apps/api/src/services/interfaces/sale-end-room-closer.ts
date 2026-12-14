/**
 * Closes a sale's saleroom session once the sale has ended, so the room, its telephone bookings
 * and every open console and public page follow the sale. It never fails the caller: the sale
 * has already ended, and a room that could not be closed is reported for staff to close.
 */
export interface ISaleEndRoomCloser {
  closeAfterSaleEnded(input: { saleId: string; actorUserId: string }): Promise<void>;
}
