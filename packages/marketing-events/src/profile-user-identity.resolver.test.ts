import { describe, expect, it, vi } from "vitest";
import type { IClickIdStore } from "./interfaces/click-id-store.js";
import type { IMarketingProfileReader } from "./interfaces/marketing-profile-reader.js";
import type { IPiiHasher } from "./interfaces/pii-hasher.js";
import { ProfileUserIdentityResolver } from "./profile-user-identity.resolver.js";

function setup() {
  const profileReader = {
    getProfile: vi.fn().mockResolvedValue(null),
  } as unknown as IMarketingProfileReader;
  const clickIdStore = {
    get: vi.fn().mockResolvedValue({ fbp: "stored-fbp", fbc: "stored-fbc" }),
  } as unknown as IClickIdStore;
  const hasher = {
    hashExternalId: (v: string) => `h(${v})`,
    hashEmail: (v: string) => `h(${v})`,
    hashPhone: (v: string) => `h(${v})`,
    hashName: (v: string) => `h(${v})`,
  } as unknown as IPiiHasher;
  const resolver = new ProfileUserIdentityResolver(profileReader, clickIdStore, hasher);
  return { resolver, profileReader, clickIdStore };
}

const profile = { email: "a@example.com", phone: null, name: "Ada Lovelace" };

describe("ProfileUserIdentityResolver click ids", () => {
  it("uses the stored click ids when the event has none", async () => {
    const { resolver, profileReader, clickIdStore } = setup();
    (profileReader.getProfile as ReturnType<typeof vi.fn>).mockResolvedValue(profile);

    const data = await resolver.resolve({ kind: "user", userId: "u1" });

    expect(clickIdStore.get).toHaveBeenCalledWith("u1");
    expect(data.fbp).toBe("stored-fbp");
    expect(data.fbc).toBe("stored-fbc");
  });

  it("prefers the event click ids and does not read the stored row", async () => {
    const { resolver, profileReader, clickIdStore } = setup();
    (profileReader.getProfile as ReturnType<typeof vi.fn>).mockResolvedValue(profile);

    const data = await resolver.resolve(
      { kind: "user", userId: "u1" },
      { fbp: "event-fbp", fbc: "event-fbc" },
    );

    expect(clickIdStore.get).not.toHaveBeenCalled();
    expect(data.fbp).toBe("event-fbp");
    expect(data.fbc).toBe("event-fbc");
  });

  it("does not fall back to stored values for a click id the event lacks", async () => {
    const { resolver, profileReader } = setup();
    (profileReader.getProfile as ReturnType<typeof vi.fn>).mockResolvedValue(profile);

    const data = await resolver.resolve({ kind: "user", userId: "u1" }, { fbp: "event-fbp" });

    expect(data.fbp).toBe("event-fbp");
    expect(data.fbc).toBeUndefined();
  });

  it("applies event click ids for anonymous users", async () => {
    const { resolver, clickIdStore } = setup();

    const data = await resolver.resolve({ kind: "anon", anonId: "anon-1" }, { fbp: "event-fbp" });

    expect(clickIdStore.get).not.toHaveBeenCalled();
    expect(data.fbp).toBe("event-fbp");
  });
});

describe("ProfileUserIdentityResolver edge cases", () => {
  it("sets event click ids for a signed-in user with no profile row", async () => {
    const { resolver } = setup();

    const data = await resolver.resolve(
      { kind: "user", userId: "u1" },
      { fbp: "event-fbp", fbc: "event-fbc" },
    );

    expect(data.external_id).toEqual(["h(u1)"]);
    expect(data.fbp).toBe("event-fbp");
    expect(data.fbc).toBe("event-fbc");
    expect(data.em).toBeUndefined();
  });

  it("falls back to the stored row when clickIds is an empty object", async () => {
    const { resolver, profileReader, clickIdStore } = setup();
    (profileReader.getProfile as ReturnType<typeof vi.fn>).mockResolvedValue(profile);

    const data = await resolver.resolve({ kind: "user", userId: "u1" }, {});

    expect(clickIdStore.get).toHaveBeenCalledWith("u1");
    expect(data.fbp).toBe("stored-fbp");
    expect(data.fbc).toBe("stored-fbc");
  });
});
