import type { IPublicLotResultReader } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { ANONYMOUS_LOT_VIEWER } from "./public-lot-parties.js";
import {
  asResultPending,
  presentLotsForPublic,
  presentLotsForViewer,
} from "./public-lot-result.js";

const lot = (id: string, overrides: Partial<Lot> = {}): Lot =>
  ({
    id,
    status: "ended",
    winnerId: "buyer-1",
    buyerLegalEntityId: "entity-1",
    currentPrice: "88000.00",
    startingPrice: "20000.00",
    ...overrides,
  }) as Lot;

const reader = (pending: string[]): IPublicLotResultReader => ({
  pendingAmong: vi.fn(
    async (ids: readonly string[]) => new Set(ids.filter((id) => pending.includes(id))),
  ),
});

describe("asResultPending", () => {
  it("removes the buyer and the price, and says the result is open", () => {
    const shown = asResultPending(lot("a"));
    expect(shown).toMatchObject({
      winnerId: null,
      buyerLegalEntityId: null,
      currentPrice: "20000.00",
      resultPending: true,
    });
    expect(JSON.stringify(shown)).not.toContain("88000");
    expect(JSON.stringify(shown)).not.toContain("buyer-1");
  });
});

describe("presentLotsForPublic", () => {
  it("presents only the lots whose result is open", async () => {
    const lots = [lot("a"), lot("b")];
    const shown = await presentLotsForPublic(reader(["a"]), lots);
    expect(shown[0]).toMatchObject({ id: "a", resultPending: true, hasWinner: false });
    expect(shown[0]).not.toHaveProperty("winnerId");
    expect(shown[1]).toMatchObject({ id: "b", hasWinner: true });
    expect(shown[1]).not.toHaveProperty("winnerId");
  });

  it("asks only about ended lots", async () => {
    const source = reader([]);
    await presentLotsForPublic(source, [lot("a"), lot("b", { status: "active" })]);
    expect(source.pendingAmong).toHaveBeenCalledWith(["a"]);
  });

  it("does not ask when nothing has ended", async () => {
    const source = reader([]);
    await presentLotsForPublic(source, [lot("b", { status: "active" })]);
    expect(source.pendingAmong).not.toHaveBeenCalled();
  });

  it("still leaves out the buyer and seller when no reader is wired", async () => {
    const [shown] = await presentLotsForPublic(null, [lot("a", { sellerLegalEntityId: "s" })]);
    expect(shown).toMatchObject({ id: "a", hasWinner: true });
    expect(shown).not.toHaveProperty("winnerId");
    expect(shown).not.toHaveProperty("buyerLegalEntityId");
    expect(shown).not.toHaveProperty("sellerLegalEntityId");
  });

  it("keeps the buyer's own win for the buyer", async () => {
    const mine = { userId: "buyer-1", accountIds: new Set<string>() };
    const [shown] = await presentLotsForPublic(reader([]), [lot("a")], mine);
    expect(shown).toMatchObject({ winnerId: "buyer-1", buyerLegalEntityId: "entity-1" });
  });

  it("reads as anonymous unless told who is reading", async () => {
    const [shown] = await presentLotsForPublic(reader([]), [lot("a")]);
    const [anonymous] = await presentLotsForPublic(reader([]), [lot("a")], ANONYMOUS_LOT_VIEWER);
    expect(shown).toEqual(anonymous);
  });
});

describe("presentLotsForViewer", () => {
  const viewer = { userId: "buyer-1", accountIds: new Set<string>() };

  it("shows the buyer their own lot, and leaves the consignor off it", async () => {
    const [own] = await presentLotsForViewer(
      reader([]),
      [lot("a", { sellerLegalEntityId: "consignor" })],
      viewer,
    );
    expect(own).toMatchObject({ winnerId: "buyer-1" });
    expect(own).not.toHaveProperty("sellerLegalEntityId");
  });

  it("shows another lot as the public reads it", async () => {
    const [other] = await presentLotsForViewer(
      reader(["b"]),
      [lot("b", { winnerId: "someone-else" })],
      viewer,
    );
    expect(other).toMatchObject({ resultPending: true });
    expect(JSON.stringify(other)).not.toContain("someone-else");
  });
});
