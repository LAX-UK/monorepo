import type {
  ILaxAuctionsSubjectReader,
  ILaxAuctionsUseRepository,
} from "@auction/persistence/interfaces";

/**
 * Records that LAX Account issued a LAX Auctions token for a person. The time is Bid's own clock.
 * Nothing is recorded before the start date is set, for a person who is not a live client, or for
 * an account retired by a merge; those calls end quietly so the answer never says which applied.
 */
export class LaxAuctionsSignInService {
  constructor(
    private readonly recordingFrom: Date | null,
    private readonly subjects: ILaxAuctionsSubjectReader,
    private readonly use: Pick<ILaxAuctionsUseRepository, "recordSignIn">,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async recordSignIn(subjectId: string): Promise<void> {
    if (!this.recordingFrom) return;
    const at = this.now();
    if (at < this.recordingFrom) return;
    if (!(await this.subjects.isRecordable(subjectId))) return;
    await this.use.recordSignIn(subjectId, at);
  }
}
