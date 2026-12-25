import type { BidCeilingRefusal } from "@auction/domain";
import type { BidCeilingView } from "@auction/persistence/interfaces";
import type { BidCeilingDefaultBody, BidCeilingOverrideBody } from "@auction/validators";
import type { Result } from "neverthrow";

/** The staff member making a change. */
export type BidCeilingActor = { userId: string };

export type BidCeilingSettingsError =
  | { kind: "not_found"; status: 404; message: string }
  | { kind: "refused"; status: 400; message: string; refusal: BidCeilingRefusal };

export type BidCeilingSettingsResult<T> = Result<T, BidCeilingSettingsError>;

/**
 * Staff reading and changing the bid ceiling of a lot, a sale and the platform. Every change needs
 * a recent sign-in (the step-up gate lists the paths), a reason, and writes one audit event with
 * the old and new values, the reason and the staff member.
 */
export interface IBidCeilingSettingsService {
  lot(lotId: string): Promise<BidCeilingSettingsResult<BidCeilingView>>;
  sale(saleId: string): Promise<BidCeilingSettingsResult<BidCeilingView>>;
  platform(): Promise<BidCeilingView>;
  changeLot(
    actor: BidCeilingActor,
    lotId: string,
    body: BidCeilingOverrideBody,
  ): Promise<BidCeilingSettingsResult<BidCeilingView>>;
  changeSale(
    actor: BidCeilingActor,
    saleId: string,
    body: BidCeilingOverrideBody,
  ): Promise<BidCeilingSettingsResult<BidCeilingView>>;
  changePlatformDefault(
    actor: BidCeilingActor,
    body: BidCeilingDefaultBody,
  ): Promise<BidCeilingSettingsResult<BidCeilingView>>;
}
