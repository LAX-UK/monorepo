export interface IAtgHammerReader {
  /**
   * Hammer total, as a decimal string, of the lots ATG sold in auctions closed at or after `since`.
   * Final only once staff close the auction on ATG. Test sales and private-test auctions are left
   * out. ATG hammer is not written to LAX lots, so it never overlaps `sumEndedHammer`.
   */
  sumClosedHammer(since: Date): Promise<string>;
}
