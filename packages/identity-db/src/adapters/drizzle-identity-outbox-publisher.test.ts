import { describe, expect, it, vi } from "vitest";
import type { IdentityDatabase } from "./drizzle-consent-store.js";
import { createDrizzleIdentityOutboxPublisher } from "./drizzle-identity-outbox-publisher.js";

describe("identity outbox publisher: data export requested", () => {
  it("writes ids only, keyed by the export, in the caller's transaction", async () => {
    const values = vi.fn(() => ({ onConflictDoNothing: async () => undefined }));
    const transaction = { insert: vi.fn(() => ({ values })) } as unknown as IdentityDatabase;
    const own = { insert: vi.fn() } as unknown as IdentityDatabase;
    await createDrizzleIdentityOutboxPublisher(own).publish(
      { type: "subject.data_export_requested", userId: "u1", exportId: "e1" },
      { transaction },
    );
    expect(own.insert).not.toHaveBeenCalled();
    expect(values).toHaveBeenCalledWith({
      aggregateType: "subject_data_export",
      aggregateId: "e1",
      eventType: "subject.data_export_requested",
      producer: "apps/auth",
      actorUserId: "u1",
      schemaVersion: 1,
      payload: { schemaVersion: 1, subjectId: "u1", exportId: "e1" },
    });
  });

  it("records a removed sign-in method in the caller's transaction, naming only the provider", async () => {
    const values = vi.fn(() => ({ onConflictDoNothing: vi.fn() }));
    const transaction = { insert: vi.fn(() => ({ values })) } as unknown as IdentityDatabase;
    await createDrizzleIdentityOutboxPublisher({
      insert: vi.fn(),
    } as unknown as IdentityDatabase).publish(
      { type: "user.sign_in_method_unlinked", userId: "u1", provider: "google" },
      { transaction },
    );
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateType: "user",
        aggregateId: "u1",
        eventType: "user.sign_in_method_unlinked",
        payload: expect.objectContaining({ subjectId: "u1", provider: "google" }),
      }),
    );
  });

  it.each(["google", "apple", "passkey"] as const)(
    "records %s being added, in the caller's transaction, naming only the method",
    async (method) => {
      const values = vi.fn(() => ({ onConflictDoNothing: vi.fn() }));
      const transaction = { insert: vi.fn(() => ({ values })) } as unknown as IdentityDatabase;
      await createDrizzleIdentityOutboxPublisher({
        insert: vi.fn(),
      } as unknown as IdentityDatabase).publish(
        { type: "user.sign_in_method_added", userId: "u1", method },
        { transaction },
      );
      expect(values).toHaveBeenCalledWith(
        expect.objectContaining({
          aggregateType: "user",
          aggregateId: "u1",
          eventType: "user.sign_in_method_added",
          payload: expect.objectContaining({ subjectId: "u1", method }),
        }),
      );
    },
  );

  it.each(["google", "apple", "passkey"] as const)(
    "records %s being removed with no name, address or key",
    async (method) => {
      const values = vi.fn(() => ({ onConflictDoNothing: vi.fn() }));
      const transaction = { insert: vi.fn(() => ({ values })) } as unknown as IdentityDatabase;
      await createDrizzleIdentityOutboxPublisher({
        insert: vi.fn(),
      } as unknown as IdentityDatabase).publish(
        { type: "user.sign_in_method_removed", userId: "u1", method },
        { transaction },
      );
      const call = values.mock.calls[0] as unknown as [{ payload: Record<string, unknown> }];
      expect(Object.keys(call[0].payload).sort()).toEqual([
        "method",
        "removedAt",
        "schemaVersion",
        "subjectId",
      ]);
      expect(call[0].payload.method).toBe(method);
    },
  );

  it("records a removed unconfirmed password, naming only the provider that proved the email", async () => {
    const values = vi.fn(() => ({ onConflictDoNothing: vi.fn() }));
    const transaction = { insert: vi.fn(() => ({ values })) } as unknown as IdentityDatabase;
    await createDrizzleIdentityOutboxPublisher({
      insert: vi.fn(),
    } as unknown as IdentityDatabase).publish(
      { type: "user.unconfirmed_password_removed", userId: "u1", provider: "apple" },
      { transaction },
    );
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateId: "u1",
        eventType: "user.unconfirmed_password_removed",
        payload: expect.objectContaining({ subjectId: "u1", provider: "apple" }),
      }),
    );
  });

  it("records a refused staff Google or Apple link or sign-in, with no personal fields", async () => {
    const values = vi.fn(() => ({ onConflictDoNothing: vi.fn() }));
    const transaction = { insert: vi.fn(() => ({ values })) } as unknown as IdentityDatabase;
    await createDrizzleIdentityOutboxPublisher({
      insert: vi.fn(),
    } as unknown as IdentityDatabase).publish(
      { type: "user.social_link_refused_staff", userId: "u1", provider: "google", attempt: "link" },
      { transaction },
    );
    const [row] = (values.mock.calls[0] ?? []) as unknown as [{ payload: Record<string, unknown> }];
    expect(row).toMatchObject({ eventType: "user.social_link_refused_staff", aggregateId: "u1" });
    expect(Object.keys(row.payload).sort()).toEqual([
      "attempt",
      "provider",
      "refusedAt",
      "schemaVersion",
      "subjectId",
    ]);
  });
});

describe("identity outbox publisher: joined via LAX Auctions", () => {
  const joinedAt = new Date("2027-01-11T10:00:00.000Z");

  function transactionWith(existing: { id: number }[]) {
    const values = vi.fn(() => ({ onConflictDoNothing: vi.fn() }));
    const limit = vi.fn(async () => existing);
    const transaction = {
      select: vi.fn(() => ({ from: () => ({ where: () => ({ limit }) }) })),
      insert: vi.fn(() => ({ values })),
    } as unknown as IdentityDatabase;
    return { transaction, values };
  }

  it("writes the subject id and the time only, in the caller's transaction", async () => {
    const { transaction, values } = transactionWith([]);
    const own = { insert: vi.fn(), select: vi.fn() } as unknown as IdentityDatabase;
    await createDrizzleIdentityOutboxPublisher(own).publish(
      { type: "user.lax_auctions_joined", userId: "u1", joinedAt },
      { transaction },
    );
    expect(own.insert).not.toHaveBeenCalled();
    expect(values).toHaveBeenCalledWith({
      aggregateType: "user",
      aggregateId: "u1",
      eventType: "user.lax_auctions_joined",
      producer: "apps/auth",
      actorUserId: null,
      schemaVersion: 1,
      payload: { schemaVersion: 1, subjectId: "u1", joinedAt: "2027-01-11T10:00:00.000Z" },
    });
  });

  it("writes nothing a second time for the same account", async () => {
    const { transaction, values } = transactionWith([{ id: 7 }]);
    await createDrizzleIdentityOutboxPublisher({} as IdentityDatabase).publish(
      { type: "user.lax_auctions_joined", userId: "u1", joinedAt },
      { transaction },
    );
    expect(values).not.toHaveBeenCalled();
  });
});
