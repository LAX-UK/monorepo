/** Which lots a person has already been emailed about in a "closing soon" email. */
export interface IClosingSoonEmailLotRepository {
  /** The given lots the person was already emailed about, alone or inside a list. */
  coveredLotIds(userId: string, lotIds: readonly string[]): Promise<Set<string>>;
  /** Records the lots an email covered; recording one twice keeps the first. */
  markCovered(userId: string, lotIds: readonly string[], emailKey: string): Promise<void>;
}
