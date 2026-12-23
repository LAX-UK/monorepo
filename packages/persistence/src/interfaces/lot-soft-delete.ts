export interface ILotSoftDeleteSideEffects {
  softDeleteLot(input: {
    lotId: string;
    actorUserId: string;
    deletedAt: Date;
    /** The status the delete was validated against; the delete is refused if the lot has moved on. */
    expectedStatus?: string | undefined;
  }): Promise<void>;
}
