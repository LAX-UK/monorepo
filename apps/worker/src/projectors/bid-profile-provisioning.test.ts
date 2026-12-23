import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectorRunContext } from "./lib/projector.types.js";

const { provisionBidUserProfileShell, writeBidUserProfile } = vi.hoisted(() => ({
  provisionBidUserProfileShell: vi.fn(),
  writeBidUserProfile: vi.fn(),
}));

vi.mock("@auction/persistence/bid-user-profile-sync", () => ({
  provisionBidUserProfileShell,
  writeBidUserProfile,
}));

import { processBidProfileProvisioning } from "./bid-profile-provisioning.js";

describe("processBidProfileProvisioning", () => {
  beforeEach(() => vi.clearAllMocks());

  it("resets delivery state only for email updates and projects identity lifecycle", async () => {
    const rows = [
      {
        id: 1,
        eventType: "user.profile_updated",
        payload: {
          schemaVersion: 1,
          subjectId: "email-changed",
          email: "next@example.test",
          updatedAt: "2026-08-01T00:00:00.000Z",
        },
      },
      {
        id: 2,
        eventType: "user.profile_updated",
        payload: {
          schemaVersion: 1,
          subjectId: "name-changed",
          name: "Updated Name",
          updatedAt: "2026-08-02T00:00:00.000Z",
        },
      },
      {
        id: 3,
        eventType: "user.identity_disabled",
        payload: {
          schemaVersion: 1,
          subjectId: "disabled",
          disabledAt: "2026-08-03T00:00:00.000Z",
        },
      },
      {
        id: 4,
        eventType: "user.identity_enabled",
        payload: {
          schemaVersion: 1,
          subjectId: "enabled",
          enabledAt: "2026-08-04T00:00:00.000Z",
        },
      },
      {
        id: 5,
        eventType: "user.identity_merged",
        payload: {
          schemaVersion: 1,
          subjectId: "canonical",
          retiredSubjectId: "retired",
          mergedAt: "2026-08-05T00:00:00.000Z",
        },
      },
    ];
    const advanceCursor = vi.fn();
    const ctx = {
      projectorStateRepo: {
        ensureCursor: vi.fn(),
        getCursor: vi.fn().mockResolvedValue(0),
        advanceCursor,
        recordError: vi.fn(),
      },
      domainEventReader: { listAfterCursor: vi.fn().mockResolvedValue(rows) },
      transactionRunner: {
        runInTransaction: vi.fn(async (fn: (tx: object) => Promise<void>) => fn({})),
      },
    } as unknown as ProjectorRunContext;
    const log = { error: vi.fn() } as unknown as Parameters<
      typeof processBidProfileProvisioning
    >[0]["log"];

    await processBidProfileProvisioning({ ctx, log });

    expect(writeBidUserProfile).toHaveBeenNthCalledWith(1, {}, "email-changed", {
      emailStatus: "ok",
      emailStatusChangedAt: new Date("2026-08-01T00:00:00.000Z"),
    });
    expect(writeBidUserProfile).toHaveBeenNthCalledWith(2, {}, "disabled", {
      identityDisabledAt: new Date("2026-08-03T00:00:00.000Z"),
    });
    expect(writeBidUserProfile).toHaveBeenNthCalledWith(3, {}, "enabled", {
      identityDisabledAt: null,
    });
    expect(writeBidUserProfile).toHaveBeenNthCalledWith(4, {}, "retired", {
      identityDisabledAt: new Date("2026-08-05T00:00:00.000Z"),
      mergedIntoSubjectId: "canonical",
    });
    expect(writeBidUserProfile).toHaveBeenCalledTimes(4);
    expect(provisionBidUserProfileShell).not.toHaveBeenCalled();
    expect(advanceCursor).toHaveBeenCalledWith("bid_profile_provisioning", 5);
  });

  it("strictly parses registration and provisions from its Identity timestamp", async () => {
    const advanceCursor = vi.fn();
    const createdAt = "2026-08-20T08:00:00+00:00";
    const ctx = {
      projectorStateRepo: {
        ensureCursor: vi.fn(),
        getCursor: vi.fn().mockResolvedValue(0),
        advanceCursor,
        recordError: vi.fn(),
      },
      domainEventReader: {
        listAfterCursor: vi.fn().mockResolvedValue([
          {
            id: 1,
            eventType: "user.registered",
            payload: {
              userId: "subject-1",
              email: "ada@example.test",
              name: "Ada Lovelace",
              source: "credential",
              createdAt,
            },
          },
        ]),
      },
      transactionRunner: {
        runInTransaction: vi.fn(async (fn: (tx: object) => Promise<void>) => fn({})),
      },
    } as unknown as ProjectorRunContext;
    const log = { error: vi.fn() } as unknown as Parameters<
      typeof processBidProfileProvisioning
    >[0]["log"];

    await processBidProfileProvisioning({ ctx, log });

    expect(provisionBidUserProfileShell).toHaveBeenCalledWith({}, "subject-1", new Date(createdAt));
    expect(advanceCursor).toHaveBeenCalledWith("bid_profile_provisioning", 1);
  });

  it("advances past a registration written by the legacy import", async () => {
    const recordError = vi.fn();
    const advanceCursor = vi.fn();
    const ctx = {
      projectorStateRepo: {
        ensureCursor: vi.fn(),
        getCursor: vi.fn().mockResolvedValue(0),
        advanceCursor,
        recordError,
      },
      domainEventReader: {
        listAfterCursor: vi.fn().mockResolvedValue([
          {
            id: 1,
            eventType: "user.registered",
            occurredAt: new Date("2026-01-01T00:00:00.000Z"),
            payload: {
              userId: "imported-1",
              email: "imported@example.test",
              name: "Imported User",
              source: "import",
            },
          },
          {
            id: 2,
            eventType: "user.identity_disabled",
            payload: {
              schemaVersion: 1,
              subjectId: "later",
              disabledAt: "2026-08-03T00:00:00.000Z",
            },
          },
        ]),
      },
      transactionRunner: {
        runInTransaction: vi.fn(async (fn: (tx: object) => Promise<void>) => fn({})),
      },
    } as unknown as ProjectorRunContext;
    const log = { error: vi.fn() } as unknown as Parameters<
      typeof processBidProfileProvisioning
    >[0]["log"];

    await processBidProfileProvisioning({ ctx, log });

    expect(provisionBidUserProfileShell).toHaveBeenCalledWith(
      {},
      "imported-1",
      new Date("2026-01-01T00:00:00.000Z"),
    );
    expect(recordError).not.toHaveBeenCalled();
    expect(advanceCursor).toHaveBeenCalledWith("bid_profile_provisioning", 2);
  });

  it("rejects registration payloads with unknown fields", async () => {
    const recordError = vi.fn();
    const advanceCursor = vi.fn();
    const ctx = {
      projectorStateRepo: {
        ensureCursor: vi.fn(),
        getCursor: vi.fn().mockResolvedValue(0),
        advanceCursor,
        recordError,
      },
      domainEventReader: {
        listAfterCursor: vi.fn().mockResolvedValue([
          {
            id: 1,
            eventType: "user.registered",
            payload: {
              userId: "subject-1",
              email: "ada@example.test",
              name: "Ada Lovelace",
              source: "credential",
              unexpected: true,
            },
          },
        ]),
      },
      transactionRunner: {
        runInTransaction: vi.fn(async (fn: (tx: object) => Promise<void>) => fn({})),
      },
    } as unknown as ProjectorRunContext;
    const log = { error: vi.fn() } as unknown as Parameters<
      typeof processBidProfileProvisioning
    >[0]["log"];

    await processBidProfileProvisioning({ ctx, log });

    expect(provisionBidUserProfileShell).not.toHaveBeenCalled();
    expect(recordError).toHaveBeenCalledWith(
      "bid_profile_provisioning",
      expect.stringContaining("Unrecognized key"),
    );
    expect(advanceCursor).not.toHaveBeenCalled();
  });
});
