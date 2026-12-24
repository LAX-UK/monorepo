import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { bidLargeConfirmationUse } from "@auction/db/schema";
import { DrizzleLargeBidConfirmationUseStore } from "@auction/persistence/repositories";
import type { Lot } from "@auction/types";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { BidError } from "../bid-error.js";
import { BidAmountGuard, type BidAmountGuardInput } from "./bid-amount-guard.js";
import { HmacLargeBidConfirmationTokens } from "./large-bid-confirmation.tokens.js";

const OWNER_URL = process.env.DATABASE_URL;
const API_URL = process.env.DATABASE_URL_API;
const WORKER_URL = process.env.DATABASE_URL_WORKER;

/**
 * A confirmation token used twice at the same moment succeeds once, through the real guard and the
 * real use store on Postgres. The bid's own transaction holds the claim, so a refused or failed bid
 * gives the token back. Runs as the owner and as `api_app`, the role that places bids.
 */
describe.skipIf(!OWNER_URL)(
  "BidAmountGuard token single use (integration)",
  { timeout: 30_000 },
  () => {
    const lotRow = {
      id: "lot-1",
      auctionType: "english",
      startingPrice: "2500.00",
      currentPrice: "2500.00",
      minBidIncrement: "100.00",
      marketingDetails: {},
    } as Lot;
    const tokens = new HmacLargeBidConfirmationTokens({ secret: "k".repeat(40) });
    const connections: [string, Database][] = [
      // biome-ignore lint/style/noNonNullAssertion: gated above
      ["owner", createDb(OWNER_URL!)],
      ...(API_URL ? [["api_app", createDb(API_URL)] as [string, Database]] : []),
    ];
    const claimed: string[] = [];

    afterAll(async () => {
      const [, owner] = connections[0] ?? [];
      if (owner && claimed.length > 0) {
        await owner
          .delete(bidLargeConfirmationUse)
          .where(inArray(bidLargeConfirmationUse.tokenId, claimed));
      }
    });

    // CI sets LARGE_BID_GUARD_REQUIRED_ROLES in the jobs that have the api_app URL.
    it("runs the role cases CI requires", () => {
      const required = (process.env.LARGE_BID_GUARD_REQUIRED_ROLES ?? "")
        .split(",")
        .filter(Boolean);
      const present = [...connections.map(([name]) => name), ...(WORKER_URL ? ["worker_app"] : [])];
      for (const role of required) expect(present).toContain(role);
    });

    // The worker replays absentee maximums with no token service: it caps at the ceiling, never
    // claims a token (its role could not), and fails closed on any other large amount.
    it.skipIf(!WORKER_URL)("replays as worker_app without ever claiming a token", async () => {
      // biome-ignore lint/style/noNonNullAssertion: gated above
      const worker = createDb(WORKER_URL!);
      const guard = new BidAmountGuard({
        ceilings: {
          forLot: async () => "100000000.00",
          forLots: async () => new Map(),
          platformDefault: async () => "100000000.00",
        },
        lots: { findById: async () => lotRow },
        tokens: null,
        uses: new DrizzleLargeBidConfirmationUseStore(),
        mode: "enforce",
        observer: { record: () => undefined },
        domainEventSink: null,
      });
      const replay: BidAmountGuardInput = {
        placedByUserId: "user-1",
        buyerLegalEntityId: randomUUID(),
        lotId: "lot-1",
        amount: 2600,
        maxAutoBidAmount: 250_000_000,
        placement: { placedVia: "absentee" },
        absenteeReplay: true,
      };
      await worker.transaction(async (tx) => {
        const db = tx as unknown as Database;
        const assessment = await guard.assessInTransaction(db, replay, lotRow);
        expect(assessment.cappedMaximum).toBe(100_000_000);
        expect(await guard.confirmInTransaction(db, assessment)).toBe(false);
      });
      await expect(
        worker.transaction(async (tx) => {
          const db = tx as unknown as Database;
          const live = { ...replay, absenteeReplay: false, maxAutoBidAmount: 56_000 };
          await guard.confirmInTransaction(db, await guard.assessInTransaction(db, live, lotRow));
        }),
      ).rejects.toMatchObject({ code: "large_bid_confirmation_unavailable", status: 503 });
    });

    describe.each(connections)("as %s", (_role, db) => {
      const newGuard = () => {
        const outcomes: string[] = [];
        const guard = new BidAmountGuard({
          ceilings: {
            forLot: async () => "100000000.00",
            forLots: async () => new Map(),
            platformDefault: async () => "100000000.00",
          },
          lots: { findById: async () => lotRow },
          tokens,
          uses: new DrizzleLargeBidConfirmationUseStore(),
          mode: "enforce",
          observer: { record: (event) => outcomes.push(event.outcome) },
          domainEventSink: null,
        });
        return { guard, outcomes };
      };

      const request = (lotId: string): BidAmountGuardInput => ({
        placedByUserId: `user-${randomUUID()}`,
        buyerLegalEntityId: randomUUID(),
        lotId,
        amount: 56_000,
      });

      /** A bid transaction: the ceiling, then the confirmation, then `after` (the rest of the bid). */
      /**
       * A bid transaction: the ceiling, the confirmation, then `after` (the rest of the bid). Like
       * the pipeline, it counts the held-back outcomes only once the transaction has committed.
       */
      const placeInTransaction = async (
        guard: BidAmountGuard,
        input: BidAmountGuardInput,
        after: () => Promise<void> = async () => undefined,
      ) => {
        let assessment: Awaited<ReturnType<BidAmountGuard["assessInTransaction"]>> | undefined;
        await db.transaction(async (tx) => {
          assessment = await guard.assessInTransaction(tx as unknown as Database, input, lotRow);
          await guard.confirmInTransaction(tx as unknown as Database, assessment);
          await after();
        });
        guard.recordCommitted(assessment);
      };

      const asked = async (guard: BidAmountGuard, input: BidAmountGuardInput) => {
        const error = await placeInTransaction(guard, input).then(
          () => null,
          (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(BidError);
        const token = (error as BidError).details?.confirmationToken ?? "";
        const verdict = tokens.verify(token, {
          userId: input.placedByUserId,
          buyerLegalEntityId: input.buyerLegalEntityId,
          lotId: input.lotId,
          channel: "web",
          amountMinor: 5_600_000n,
        });
        if (verdict.ok) claimed.push(verdict.tokenId);
        return token;
      };

      const codeOf = (result: PromiseSettledResult<unknown>) =>
        result.status === "rejected" ? (result.reason as BidError).code : "ok";

      it("lets a token used twice at the same moment succeed once at most", async () => {
        const { guard, outcomes } = newGuard();
        const input = request("lot-1");
        const token = await asked(guard, input);
        const results = await Promise.allSettled(
          Array.from({ length: 10 }, () =>
            placeInTransaction(guard, { ...input, largeBidConfirmation: token }),
          ),
        );
        const codes = results.map(codeOf);
        expect(codes.filter((c) => c === "ok")).toHaveLength(1);
        expect(codes.filter((c) => c === "large_bid_confirmation_invalid")).toHaveLength(9);
        expect(outcomes.filter((o) => o === "confirmed")).toHaveLength(1);
      });

      it("refuses the token again after the bid committed", async () => {
        const { guard } = newGuard();
        const input = request("lot-1");
        const token = await asked(guard, input);
        await placeInTransaction(guard, { ...input, largeBidConfirmation: token });
        await expect(
          placeInTransaction(guard, { ...input, largeBidConfirmation: token }),
        ).rejects.toMatchObject({ code: "large_bid_confirmation_invalid", status: 409 });
      });

      it("gives the token back when the rest of the bid fails, so the bidder can try again", async () => {
        const { guard, outcomes } = newGuard();
        const input = request("lot-1");
        const token = await asked(guard, input);
        await expect(
          placeInTransaction(guard, { ...input, largeBidConfirmation: token }, async () => {
            throw new BidError("organisation limit", 403, "organisation_limit_exceeded");
          }),
        ).rejects.toMatchObject({ code: "organisation_limit_exceeded" });
        await expect(
          placeInTransaction(guard, { ...input, largeBidConfirmation: token }),
        ).resolves.toBeUndefined();
        // Only the bid that committed was counted as confirmed.
        expect(outcomes.filter((o) => o === "confirmed")).toHaveLength(1);
      });

      it("lets two different bidders each use their own token at the same moment", async () => {
        const { guard } = newGuard();
        const [a, b] = [request("lot-1"), request("lot-1")];
        const [tokenA, tokenB] = [await asked(guard, a), await asked(guard, b)];
        const results = await Promise.allSettled([
          placeInTransaction(guard, { ...a, largeBidConfirmation: tokenA }),
          placeInTransaction(guard, { ...b, largeBidConfirmation: tokenB }),
        ]);
        expect(results.map(codeOf)).toEqual(["ok", "ok"]);
      });
    });
  },
);
