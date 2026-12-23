import type { ArtworkRegisterEntry } from "@auction/artwork-register-contracts";

/** Why the register refused a restricted-material clearance. */
export type RestrictedMaterialClearanceRefusal =
  | "not_found"
  | "not_a_bid_item"
  | "nothing_to_clear"
  | "value_changed"
  | "already_cleared";

/** The register, as far as clearing a Bid item's restricted material needs it. */
export type RestrictedMaterialRegister = {
  clearRestrictedMaterial(input: {
    registerId: string;
    expected: string;
    reason: string;
    actor: string;
    now: Date;
  }): Promise<
    | { ok: true; entry: ArtworkRegisterEntry }
    | { ok: false; reason: RestrictedMaterialClearanceRefusal }
  >;
};
