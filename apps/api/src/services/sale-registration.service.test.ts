import { BidError, type IBidIdentityEligibilityGate } from "@auction/bidding-runtime";
import type { ISaleRegistrationRepository } from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { ISaleRepository } from "@auction/persistence/interfaces";
import type { LegalEntity } from "@auction/types";
import { err } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { SaleRegistrationBuyerService } from "./sale-registration/sale-registration-buyer.service.js";
import { createSaleRegistrationContext } from "./sale-registration/sale-registration-context.js";

const saleId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const userId = "user-1";
const leId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const baseEntity: LegalEntity = {
  id: leId,
  displayName: "Acme",
  legalName: null,
  slug: null,
  kind: "organisation",
  subkind: "gallery",
  createdByUserId: userId,
  status: "approved",
  statusChangedAt: null,
  statusChangedByUserId: null,
  stripeConnectAccountId: null,
  stripeCustomerId: null,
  stripeConnectChargesEnabled: false,
  stripeConnectPayoutsEnabled: false,
  stripeConnectRequirementsCurrentlyDue: [],
  stripeConnectRequirementsErrors: [],
  stripeConnectDisabledReason: null,
  xeroContactId: null,
  vatNumber: null,
  marginSchemeEligible: false,
  isLaxManaged: false,
  platformFeeBps: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function createBuyerService(input: {
  saleRepo: ISaleRepository;
  registrationRepo: ISaleRegistrationRepository;
  legalEntityRepository: ILegalEntityRepository;
  identityEligibilityGate?: IBidIdentityEligibilityGate;
}) {
  const ctx = createSaleRegistrationContext({
    saleRepo: input.saleRepo,
    registrationRepo: input.registrationRepo,
    legalEntityRepository: input.legalEntityRepository,
    identityEligibilityGate: input.identityEligibilityGate ?? null,
  });
  return new SaleRegistrationBuyerService(ctx);
}

describe("SaleRegistrationBuyerService.requestRegistration", () => {
  it("rejects before membership lookup when identity eligibility fails", async () => {
    const repo = {
      findActiveMembership: vi.fn(),
      findById: vi.fn(),
    } as unknown as ILegalEntityRepository;
    const saleRepo = {
      findById: vi.fn().mockResolvedValue({ id: saleId, status: "active" }),
    } as unknown as ISaleRepository;
    const registrationRepo = {
      findBySaleUserEntity: vi.fn(),
      insert: vi.fn(),
    } as unknown as ISaleRegistrationRepository;
    const identityEligibilityGate: IBidIdentityEligibilityGate = {
      assertSelfServiceEligible: vi
        .fn()
        .mockResolvedValue(
          err(new BidError("Complete identity verification before bidding", 402, "kyc_required")),
        ),
      assertValidatedOperatorEligible: vi.fn(),
    };
    const svc = createBuyerService({
      saleRepo,
      registrationRepo,
      legalEntityRepository: repo,
      identityEligibilityGate,
    });
    const r = await svc.requestRegistration({ userId, saleId, buyerLegalEntityId: leId });
    expect(r.isErr()).toBe(true);
    if (r.isErr()) {
      expect(r.error).toMatchObject({ status: 402, code: "kyc_required" });
    }
    expect(identityEligibilityGate.assertSelfServiceEligible).toHaveBeenCalledWith(userId);
    expect(repo.findActiveMembership).not.toHaveBeenCalled();
    expect(registrationRepo.insert).not.toHaveBeenCalled();
  });

  it("returns no_registration_required for non-buyer_agent membership", async () => {
    const repo = {
      findActiveMembership: vi.fn().mockResolvedValue({
        legalEntityId: leId,
        userId,
        role: "owner",
        isPrimaryAdmin: true,
      }),
      findById: vi.fn(),
    } as unknown as ILegalEntityRepository;
    const saleRepo = {
      findById: vi.fn().mockResolvedValue({ id: saleId, status: "active" }),
    } as unknown as ISaleRepository;
    const registrationRepo = {
      findBySaleUserEntity: vi.fn(),
      insert: vi.fn(),
    } as unknown as ISaleRegistrationRepository;
    const svc = createBuyerService({ saleRepo, registrationRepo, legalEntityRepository: repo });
    const r = await svc.requestRegistration({
      userId,
      saleId,
      buyerLegalEntityId: leId,
    });
    expect(r.isErr()).toBe(true);
    if (r.isErr()) {
      expect(r.error.code).toBe("no_registration_required");
      expect(r.error.status).toBe(400);
    }
    expect(repo.findById).not.toHaveBeenCalled();
  });

  it("creates pending registration for buyer_agent", async () => {
    const insertedRow = {
      id: "reg-new",
      saleId,
      userId,
      buyerLegalEntityId: leId,
      status: "pending" as const,
      requestedAt: new Date(),
      decidedAt: null,
      decidedByUserId: null,
      bidLimit: null,
      laxNotes: null,
      rejectionReason: null,
      paddleNumber: null,
      checkedInAt: null,
    };
    const repo = {
      findActiveMembership: vi.fn().mockResolvedValue({
        legalEntityId: leId,
        userId,
        role: "buyer_agent",
        isPrimaryAdmin: false,
      }),
      findById: vi.fn().mockResolvedValue(baseEntity),
    } as unknown as ILegalEntityRepository;
    const saleRepo = {
      findById: vi.fn().mockResolvedValue({ id: saleId, status: "active" }),
    } as unknown as ISaleRepository;
    const insert = vi.fn().mockResolvedValue(insertedRow);
    const registrationRepo = {
      findBySaleUserEntity: vi.fn().mockResolvedValue(null),
      insert,
    } as unknown as ISaleRegistrationRepository;
    const svc = createBuyerService({ saleRepo, registrationRepo, legalEntityRepository: repo });
    const r = await svc.requestRegistration({
      userId,
      saleId,
      buyerLegalEntityId: leId,
    });
    expect(r.isOk()).toBe(true);
    if (r.isOk()) {
      expect(r.value.status).toBe("pending");
      expect(r.value.id).toBe("reg-new");
    }
    expect(insert).toHaveBeenCalled();
  });

  describe("in-room sales", () => {
    const registerAs = async (role: string, deliveryMode: string) => {
      const insert = vi.fn().mockResolvedValue({
        id: "reg-room",
        saleId,
        userId,
        buyerLegalEntityId: leId,
        status: "pending",
        paddleNumber: null,
      });
      const repo = {
        findActiveMembership: vi
          .fn()
          .mockResolvedValue({ legalEntityId: leId, userId, role, isPrimaryAdmin: false }),
        findById: vi.fn().mockResolvedValue(baseEntity),
      } as unknown as ILegalEntityRepository;
      const saleRepo = {
        findById: vi.fn().mockResolvedValue({ id: saleId, status: "scheduled", deliveryMode }),
      } as unknown as ISaleRepository;
      const registrationRepo = {
        findBySaleUserEntity: vi.fn().mockResolvedValue(null),
        insert,
      } as unknown as ISaleRegistrationRepository;
      const svc = createBuyerService({ saleRepo, registrationRepo, legalEntityRepository: repo });
      const result = await svc.requestRegistration({ userId, saleId, buyerLegalEntityId: leId });
      return { result, insert };
    };

    it("lets a private collector (owner) register for an in-room sale", async () => {
      const { result, insert } = await registerAs("owner", "onsite");
      expect(result.isOk()).toBe(true);
      expect(insert).toHaveBeenCalled();
    });

    it("still refuses a private collector on a sale with web bidding", async () => {
      for (const mode of ["online", "hybrid"]) {
        const { result, insert } = await registerAs("owner", mode);
        expect(result.isErr() && result.error.code).toBe("no_registration_required");
        expect(insert).not.toHaveBeenCalled();
      }
    });

    it("keeps refusing roles that may not bid for the entity", async () => {
      const { result } = await registerAs("viewer", "onsite");
      expect(result.isErr() && result.error.code).toBe("no_registration_required");
    });
  });
});

describe("SaleRegistrationBuyerService.findMyPaddle", () => {
  const ask = async (row: Record<string, unknown> | null) => {
    const findBySaleUserEntity = vi.fn().mockResolvedValue(row);
    const svc = createBuyerService({
      saleRepo: {} as ISaleRepository,
      registrationRepo: { findBySaleUserEntity } as unknown as ISaleRegistrationRepository,
      legalEntityRepository: {} as ILegalEntityRepository,
    });
    const paddle = await svc.findMyPaddle({ userId, saleId, buyerLegalEntityId: leId });
    return { paddle, findBySaleUserEntity };
  };

  it("returns the paddle of the asking person's own registration for the acting account", async () => {
    const { paddle, findBySaleUserEntity } = await ask({ status: "approved", paddleNumber: 147 });
    expect(paddle).toBe(147);
    expect(findBySaleUserEntity).toHaveBeenCalledWith(saleId, userId, leId);
  });

  it("returns a paddle given automatically as well as one the bidder asked for", async () => {
    const { paddle } = await ask({ status: "approved", origin: "automatic", paddleNumber: 212 });
    expect(paddle).toBe(212);
  });

  it("returns nothing before approval, without a paddle, or without a registration", async () => {
    expect((await ask({ status: "pending", paddleNumber: 147 })).paddle).toBeNull();
    expect((await ask({ status: "approved", paddleNumber: null })).paddle).toBeNull();
    expect((await ask(null)).paddle).toBeNull();
  });
});

describe("SaleRegistrationBuyerService and automatic registrations", () => {
  const baseRow = {
    id: "reg-auto",
    saleId,
    userId,
    buyerLegalEntityId: leId,
    requestedAt: new Date(),
    decidedAt: new Date(),
    decidedByUserId: null,
    bidLimit: null,
    laxNotes: null,
    rejectionReason: null,
    paddleNumber: 147,
    checkedInAt: null,
  };

  it("does not list the registration made so a bidder has a paddle", async () => {
    const registrationRepo = {
      listBySaleAndUser: vi.fn().mockResolvedValue([
        { ...baseRow, status: "approved", origin: "automatic" },
        { ...baseRow, id: "reg-asked", status: "pending", origin: "requested" },
      ]),
    } as unknown as ISaleRegistrationRepository;
    const svc = createBuyerService({
      saleRepo: {} as ISaleRepository,
      registrationRepo,
      legalEntityRepository: {} as ILegalEntityRepository,
    });

    const mine = await svc.listMineForSale({ userId, saleId });

    expect(mine.map((row) => row.id)).toEqual(["reg-asked"]);
  });

  it("turns an automatic approval into a real request when the bidder must now register", async () => {
    const reactivated = { ...baseRow, status: "pending", origin: "requested", decidedAt: null };
    const reactivateToPending = vi.fn().mockResolvedValue(reactivated);
    const registrationRepo = {
      findBySaleUserEntity: vi
        .fn()
        .mockResolvedValue({ ...baseRow, status: "approved", origin: "automatic" }),
      reactivateToPending,
      insert: vi.fn(),
    } as unknown as ISaleRegistrationRepository;
    const legalEntityRepository = {
      findActiveMembership: vi
        .fn()
        .mockResolvedValue({ legalEntityId: leId, userId, role: "buyer_agent" }),
      findById: vi.fn().mockResolvedValue(baseEntity),
    } as unknown as ILegalEntityRepository;
    const saleRepo = {
      findById: vi.fn().mockResolvedValue({ id: saleId, status: "active", deliveryMode: "online" }),
    } as unknown as ISaleRepository;
    const svc = createBuyerService({ saleRepo, registrationRepo, legalEntityRepository });

    const result = await svc.requestRegistration({ userId, saleId, buyerLegalEntityId: leId });

    expect(reactivateToPending).toHaveBeenCalledWith("reg-auto", null);
    expect(result.isOk() && result.value.status).toBe("pending");
  });

  it("keeps an approval staff gave: asking again changes nothing", async () => {
    const approved = { ...baseRow, status: "approved", origin: "requested" };
    const reactivateToPending = vi.fn();
    const registrationRepo = {
      findBySaleUserEntity: vi.fn().mockResolvedValue(approved),
      reactivateToPending,
    } as unknown as ISaleRegistrationRepository;
    const legalEntityRepository = {
      findActiveMembership: vi
        .fn()
        .mockResolvedValue({ legalEntityId: leId, userId, role: "buyer_agent" }),
      findById: vi.fn().mockResolvedValue(baseEntity),
    } as unknown as ILegalEntityRepository;
    const saleRepo = {
      findById: vi.fn().mockResolvedValue({ id: saleId, status: "active", deliveryMode: "online" }),
    } as unknown as ISaleRepository;
    const svc = createBuyerService({ saleRepo, registrationRepo, legalEntityRepository });

    const result = await svc.requestRegistration({ userId, saleId, buyerLegalEntityId: leId });

    expect(result.isOk() && result.value).toEqual(approved);
    expect(reactivateToPending).not.toHaveBeenCalled();
  });
});
