import { createHMAC } from "@better-auth/utils/hmac";
import { describe, expect, it, vi } from "vitest";
import { TRUST_DEVICE_MAX_AGE_SEC, rotateTrustedDevice } from "./trusted-device.js";

const SECRET = "test-secret-not-real";
const USER = "user-1";
const NOW = new Date("2026-12-01T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

type Row = { identifier: string; value: string; expiresAt: Date };

async function sign(userId: string, identifier: string) {
  const token = await createHMAC("SHA-256", "base64urlnopad").sign(
    SECRET,
    `${userId}!${identifier}`,
  );
  return `${token}!${identifier}`;
}

/** The slice of Better Auth's hook context the rotation touches, backed by an in-memory table. */
function fakeContext(rows: Row[], cookie: string | null) {
  const setSignedCookie = vi.fn(async () => undefined);
  const expired: string[] = [];
  const ctx = {
    context: {
      secret: SECRET,
      createAuthCookie: (name: string, options: { maxAge: number }) => ({
        name,
        attributes: { maxAge: options.maxAge, httpOnly: true },
      }),
      adapter: {
        deleteMany: async (input: { where: { value: string }[] }) => {
          const before = rows.length;
          const identifier = input.where[0]?.value;
          for (let at = rows.length - 1; at >= 0; at -= 1) {
            if (rows[at]?.identifier === identifier) rows.splice(at, 1);
          }
          return before - rows.length;
        },
      },
      internalAdapter: {
        findVerificationValue: async (identifier: string) =>
          rows.find((row) => row.identifier === identifier) ?? null,
        deleteVerificationByIdentifier: async (identifier: string) => {
          const at = rows.findIndex((row) => row.identifier === identifier);
          if (at >= 0) rows.splice(at, 1);
        },
        createVerificationValue: async (row: Row) => {
          rows.push(row);
        },
      },
    },
    getSignedCookie: async () => cookie,
    setSignedCookie,
    setCookie: (name: string, _value: string, attributes: { maxAge?: number }) => {
      if (attributes.maxAge === 0) expired.push(name);
    },
  };
  return { ctx: ctx as never, rows, setSignedCookie, expired };
}

describe("rotateTrustedDevice", () => {
  it("swaps the record and cookie but keeps the original end date", async () => {
    const expiresAt = new Date(NOW.getTime() + 10 * DAY);
    const rows: Row[] = [{ identifier: "trust-device-old", value: USER, expiresAt }];
    const { ctx, setSignedCookie } = fakeContext(rows, await sign(USER, "trust-device-old"));

    expect(await rotateTrustedDevice(ctx, USER, () => NOW)).toBe(true);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.identifier).not.toBe("trust-device-old");
    expect(rows[0]?.identifier.startsWith("trust-device-")).toBe(true);
    expect(rows[0]?.value).toBe(USER);
    expect(rows[0]?.expiresAt).toEqual(expiresAt);
    expect(setSignedCookie).toHaveBeenCalledWith(
      "trust_device",
      expect.stringContaining(`!${rows[0]?.identifier}`),
      SECRET,
      expect.objectContaining({ maxAge: 10 * 24 * 60 * 60 }),
    );
  });

  it("never lets repeated use push trust past 30 days from when it was granted", async () => {
    const grantedAt = NOW;
    const rows: Row[] = [
      {
        identifier: "trust-device-0",
        value: USER,
        expiresAt: new Date(grantedAt.getTime() + TRUST_DEVICE_MAX_AGE_SEC * 1000),
      },
    ];
    let current = "trust-device-0";
    for (let day = 1; day <= 29; day += 1) {
      const { ctx } = fakeContext(rows, await sign(USER, current));
      const used = new Date(grantedAt.getTime() + day * DAY);
      expect(await rotateTrustedDevice(ctx, USER, () => used)).toBe(true);
      current = rows[0]?.identifier ?? "";
    }
    expect(rows[0]?.expiresAt).toEqual(new Date(grantedAt.getTime() + 30 * DAY));

    const { ctx } = fakeContext(rows, await sign(USER, current));
    const afterThirty = new Date(grantedAt.getTime() + 30 * DAY + 1000);
    expect(await rotateTrustedDevice(ctx, USER, () => afterThirty)).toBe(false);
  });

  it("deletes a record that has run out and asks for the code", async () => {
    const rows: Row[] = [
      { identifier: "trust-device-old", value: USER, expiresAt: new Date(NOW.getTime() - 1000) },
    ];
    const { ctx, setSignedCookie, expired } = fakeContext(
      rows,
      await sign(USER, "trust-device-old"),
    );

    expect(await rotateTrustedDevice(ctx, USER, () => NOW)).toBe(false);

    expect(rows).toEqual([]);
    expect(setSignedCookie).not.toHaveBeenCalled();
    expect(expired).toContain("trust_device");
  });

  it("does not trust a cookie signed for another person or a record that is gone", async () => {
    const rows: Row[] = [
      {
        identifier: "trust-device-old",
        value: "someone-else",
        expiresAt: new Date(NOW.getTime() + DAY),
      },
    ];
    const other = fakeContext(rows, await sign(USER, "trust-device-old"));
    expect(await rotateTrustedDevice(other.ctx, USER, () => NOW)).toBe(false);

    const forged = fakeContext(rows, await sign("someone-else", "trust-device-old"));
    expect(await rotateTrustedDevice(forged.ctx, USER, () => NOW)).toBe(false);

    const gone = fakeContext([], await sign(USER, "trust-device-missing"));
    expect(await rotateTrustedDevice(gone.ctx, USER, () => NOW)).toBe(false);
    expect(rows).toHaveLength(1);
  });

  it("leaves nothing trusted when a revocation lands while the record is being swapped", async () => {
    const expiresAt = new Date(NOW.getTime() + 10 * DAY);
    const rows: Row[] = [{ identifier: "trust-device-old", value: USER, expiresAt }];
    const { ctx, setSignedCookie } = fakeContext(rows, await sign(USER, "trust-device-old"));
    const create = ctx.context.internalAdapter.createVerificationValue;
    // All trust is revoked just after the new record is written.
    ctx.context.internalAdapter.createVerificationValue = async (row: Row) => {
      await create(row);
      rows.length = 0;
    };

    expect(await rotateTrustedDevice(ctx, USER, () => NOW)).toBe(false);

    expect(rows).toEqual([]);
    expect(setSignedCookie).not.toHaveBeenCalled();
  });

  it("leaves nothing trusted when the revocation lands before the new record is written", async () => {
    const expiresAt = new Date(NOW.getTime() + 10 * DAY);
    const rows: Row[] = [{ identifier: "trust-device-old", value: USER, expiresAt }];
    const { ctx } = fakeContext(rows, await sign(USER, "trust-device-old"));
    const create = ctx.context.internalAdapter.createVerificationValue;
    ctx.context.internalAdapter.createVerificationValue = async (row: Row) => {
      rows.length = 0;
      await create(row);
    };

    expect(await rotateTrustedDevice(ctx, USER, () => NOW)).toBe(false);

    expect(rows).toEqual([]);
  });

  it("does nothing without a cookie", async () => {
    const { ctx, setSignedCookie } = fakeContext([], null);
    expect(await rotateTrustedDevice(ctx, USER, () => NOW)).toBe(false);
    expect(setSignedCookie).not.toHaveBeenCalled();
  });
});
