import { verifyBearerToken } from "@auction/auth/token-verifier";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import type { ShopStaffRole } from "@auction/shop-domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/auth/token-verifier", () => ({
  verifyBearerToken: vi.fn(),
}));

import { createShopApiApp } from "../../../app.js";
import { createMinimalShopApiTestDeps } from "../../../test-app-deps.js";

const ARTIST = "22222222-2222-4222-8222-222222222222";
const headers = {
  authorization: "Bearer admin-token-placeholder-minimum-length",
  "idempotency-key": "77777777-7777-4777-8777-777777777777",
};
const nowSeconds = () => Math.floor(Date.now() / 1000);

const calls = [
  {
    method: "POST",
    url: `/admin/v1/artists/${ARTIST}/identity-link`,
    payload: { email: "artist@example.test" },
  },
  { method: "DELETE", url: `/admin/v1/artists/${ARTIST}/identity-link` },
] as const;

async function buildApp(role: ShopStaffRole, authTime = nowSeconds()) {
  vi.mocked(verifyBearerToken).mockReset();
  vi.mocked(verifyBearerToken).mockResolvedValue({
    subject: `${role}-subject`,
    payload: { scope: "shop.admin", acr: OIDC_ACR_SILVER, auth_time: authTime },
  } as never);
  const base = createMinimalShopApiTestDeps();
  const linkArtistIdentity = vi.fn(async () => ({
    artistId: ARTIST,
    identitySubjectId: "linked-subject",
  }));
  const unlinkArtistIdentity = vi.fn(async () => ({ artistId: ARTIST }));
  const app = createShopApiApp({
    deps: createMinimalShopApiTestDeps({
      env: { ...base.env, SHOP_ADMIN_ENABLED: true },
      staffReader: {
        findActiveByIdentitySubject: async (subject) => ({
          roles: [role],
          identitySubjectId: subject,
        }),
        brokerCanAccessClientParty: async () => false,
      },
      admin: { ...base.admin, linkArtistIdentity, unlinkArtistIdentity },
    }),
    logger: false,
  });
  await app.ready();
  return { app, linkArtistIdentity, unlinkArtistIdentity };
}

/**
 * The linked sign-in decides who receives an artist's payouts, so changing it is a payout
 * decision: the payout capability and a recent sign-in, never a catalogue edit alone.
 */
describe("artist sign-in link routes (payee change)", () => {
  it.each(calls)("refuses a catalogue editor on $method", async (call) => {
    const { app, linkArtistIdentity, unlinkArtistIdentity } = await buildApp("catalogue_editor");
    const response = await app.inject({ ...call, headers });
    expect(response.statusCode).toBe(403);
    expect(linkArtistIdentity).not.toHaveBeenCalled();
    expect(unlinkArtistIdentity).not.toHaveBeenCalled();
    await app.close();
  });

  it.each(calls)("requires a recent sign-in from finance on $method", async (call) => {
    const { app, linkArtistIdentity, unlinkArtistIdentity } = await buildApp(
      "finance",
      nowSeconds() - 24 * 3600,
    );
    const response = await app.inject({ ...call, headers });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe(SHOP_API_ERROR_CODES.STEP_UP_REQUIRED);
    expect(linkArtistIdentity).not.toHaveBeenCalled();
    expect(unlinkArtistIdentity).not.toHaveBeenCalled();
    await app.close();
  });

  it("lets finance link and unlink after a recent sign-in", async () => {
    const { app, linkArtistIdentity, unlinkArtistIdentity } = await buildApp("finance");
    expect((await app.inject({ ...calls[0], headers })).statusCode).toBe(200);
    expect((await app.inject({ ...calls[1], headers })).statusCode).toBe(200);
    expect(linkArtistIdentity).toHaveBeenCalledTimes(1);
    expect(unlinkArtistIdentity).toHaveBeenCalledTimes(1);
    await app.close();
  });
});
