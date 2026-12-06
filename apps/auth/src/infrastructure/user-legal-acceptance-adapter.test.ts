import { describe, expect, it, vi } from "vitest";
import { wrapUserLegalAcceptanceAdapter } from "./user-legal-acceptance-adapter.js";

const state = vi.hoisted(() => ({
  context: null as unknown,
  oauth: null as unknown,
}));
vi.mock("@better-auth/core/context", () => ({ getCurrentAuthContext: async () => state.context }));
vi.mock("better-auth/api", () => ({ getOAuthState: async () => state.oauth }));

function setup(recordFails = false, publishFails = false) {
  const inserted: unknown[] = [];
  const tx = {
    insert: vi.fn(() => ({
      values: vi.fn((rows: unknown) => ({
        onConflictDoNothing: vi.fn(async () => {
          if (recordFails) throw new Error("record failed");
          inserted.push(rows);
        }),
      })),
    })),
  };
  let committed = false;
  const db = {
    transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => {
      const result = await fn(tx);
      committed = true;
      return result;
    }),
  };
  const direct = vi.fn(async () => ({ id: "direct" }));
  const createdAt = new Date("2027-01-11T10:00:00.000Z");
  const inTx = vi.fn(async () => ({ id: "user-1", createdAt }));
  const base = { create: direct, transaction: vi.fn() };
  const publish = vi.fn(async () => {
    if (publishFails) throw new Error("publish failed");
  });
  const wrapped = wrapUserLegalAcceptanceAdapter(base as never, {
    db: db as never,
    adapterOn: () => ({ create: inTx, transaction: vi.fn() }) as never,
    events: { publish },
  });
  const withoutEvents = wrapUserLegalAcceptanceAdapter(base as never, {
    db: db as never,
    adapterOn: () => ({ create: inTx, transaction: vi.fn() }) as never,
  });
  return {
    wrapped,
    withoutEvents,
    direct,
    inTx,
    inserted,
    publish,
    tx,
    createdAt,
    committed: () => committed,
  };
}

describe("wrapUserLegalAcceptanceAdapter", () => {
  it("writes the record with the user for a social sign-up carrying the statement", async () => {
    state.context = { path: "/callback/:id" };
    state.oauth = { legalAcceptance: { product: "shop" } };
    const s = setup();
    await s.wrapped.create({ model: "user", data: {} });
    expect(s.inTx).toHaveBeenCalledOnce();
    expect(s.direct).not.toHaveBeenCalled();
    expect(s.inserted).toHaveLength(1);
    expect(s.committed()).toBe(true);
  });

  it("stores a user with no statement directly and claims nothing", async () => {
    state.context = { path: "/sign-in/magic-link" };
    state.oauth = null;
    const s = setup();
    await s.wrapped.create({ model: "user", data: {} });
    expect(s.direct).toHaveBeenCalledOnce();
    expect(s.inserted).toHaveLength(0);
  });

  it("does not commit when the record fails", async () => {
    state.context = { path: "/sign-up/email", body: { legalAcceptance: { product: "bid" } } };
    const s = setup(true);
    await expect(s.wrapped.create({ model: "user", data: {} })).rejects.toThrow("record failed");
    expect(s.committed()).toBe(false);
  });

  it("leaves other models alone", async () => {
    state.context = { path: "/sign-up/email", body: { legalAcceptance: { product: "bid" } } };
    const s = setup();
    await s.wrapped.create({ model: "session", data: {} });
    expect(s.direct).toHaveBeenCalledOnce();
  });

  describe("joined via LAX Auctions", () => {
    const marked = {
      path: "/sign-up/email",
      body: { legalAcceptance: { product: "bid" }, signUpVia: "lax_auctions" },
    };

    it("stores the event in the user's transaction, with the account's creation time", async () => {
      state.context = marked;
      const s = setup();
      await s.wrapped.create({ model: "user", data: {} });
      expect(s.publish).toHaveBeenCalledOnce();
      expect(s.publish).toHaveBeenCalledWith(
        { type: "user.lax_auctions_joined", userId: "user-1", joinedAt: s.createdAt },
        { transaction: s.tx },
      );
      expect(s.committed()).toBe(true);
    });

    it("works for a social sign-up through the provider state", async () => {
      state.context = { path: "/callback/google" };
      state.oauth = { legalAcceptance: { product: "bid" }, signUpVia: "lax_auctions" };
      const s = setup();
      await s.wrapped.create({ model: "user", data: {} });
      expect(s.publish).toHaveBeenCalledOnce();
    });

    it("does not commit the user when the event cannot be stored", async () => {
      state.context = marked;
      const s = setup(false, true);
      await expect(s.wrapped.create({ model: "user", data: {} })).rejects.toThrow("publish failed");
      expect(s.committed()).toBe(false);
    });

    it("stores nothing for a sign-up without the marker, exactly as before", async () => {
      state.context = { path: "/sign-up/email", body: { legalAcceptance: { product: "bid" } } };
      state.oauth = null;
      const s = setup();
      await s.wrapped.create({ model: "user", data: {} });
      expect(s.publish).not.toHaveBeenCalled();
      expect(s.inserted).toHaveLength(1);
    });

    it("ignores a marker with another value", async () => {
      state.context = { path: "/sign-up/email", body: { signUpVia: "shop" } };
      state.oauth = null;
      const s = setup();
      await s.wrapped.create({ model: "user", data: {} });
      expect(s.publish).not.toHaveBeenCalled();
      expect(s.direct).toHaveBeenCalledOnce();
    });

    it("ignores the marker on a sign-in that creates nothing", async () => {
      state.context = { path: "/sign-in/email", body: { signUpVia: "lax_auctions" } };
      state.oauth = null;
      const s = setup();
      await s.wrapped.create({ model: "session", data: {} });
      expect(s.publish).not.toHaveBeenCalled();
    });

    it("writes no event without a publisher", async () => {
      state.context = marked;
      state.oauth = null;
      const s = setup();
      await s.withoutEvents.create({ model: "user", data: {} });
      expect(s.publish).not.toHaveBeenCalled();
      expect(s.inserted).toHaveLength(1);
    });
  });
});
