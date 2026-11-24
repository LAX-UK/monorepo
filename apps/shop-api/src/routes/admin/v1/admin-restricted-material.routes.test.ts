import { verifyBearerToken } from "@auction/auth/token-verifier";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import type { ShopStaffRole } from "@auction/shop-domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/auth/token-verifier", () => ({
  verifyBearerToken: vi.fn(),
}));

import { createShopApiApp } from "../../../app.js";
import { RestrictedMaterialClearanceService } from "../../../application/artwork-register/restricted-material-clearance.service.js";
import type { RestrictedMaterialRegister } from "../../../application/ports/restricted-material.ports.js";
import { createMinimalShopApiTestDeps } from "../../../test-app-deps.js";

/** Clearing a Bid item's restricted material (zoho-catalogue-master 9.7, PR 5). */

const REGISTER_ID = "44444444-4444-4444-8444-444444444444";
const auth = { authorization: "Bearer admin-token-placeholder-minimum-length" };
const ROLES: ShopStaffRole[] = ["shop_admin", "account_manager", "operations", "read_only"];

async function buildApp(
  role: ShopStaffRole,
  answer: Awaited<ReturnType<RestrictedMaterialRegister["clearRestrictedMaterial"]>> = {
    ok: true,
    entry: {
      id: REGISTER_ID,
      bidItem: { restrictedMaterial: "Ivory", restrictedMaterialCleared: "Ivory" },
    } as never,
  },
  authTime = Math.floor(Date.now() / 1000),
) {
  vi.mocked(verifyBearerToken).mockResolvedValue({
    subject: `${role}-subject`,
    payload: { scope: "shop.admin", acr: OIDC_ACR_SILVER, auth_time: authTime },
  } as never);
  const deps = createMinimalShopApiTestDeps({
    env: { ...createMinimalShopApiTestDeps().env, SHOP_ADMIN_ENABLED: true },
    staffReader: {
      findActiveByIdentitySubject: async (subject: string) => ({
        roles: [role],
        identitySubjectId: subject,
      }),
      brokerCanAccessClientParty: async () => false,
    },
  });
  const clearRestrictedMaterial = vi.fn(async () => answer);
  const audit = vi.fn(async () => {});
  deps.admin.restrictedMaterial = new RestrictedMaterialClearanceService({
    register: { clearRestrictedMaterial },
    audit,
  });
  const app = createShopApiApp({ deps, logger: false });
  await app.ready();
  return { app, clearRestrictedMaterial, audit };
}

const clear = (app: Awaited<ReturnType<typeof buildApp>>["app"], payload: unknown) =>
  app.inject({
    method: "POST",
    url: `/admin/v1/artwork-register/${REGISTER_ID}/restricted-material-clearance`,
    headers: auth,
    payload: payload as Record<string, unknown>,
  });

describe("Clear restricted material", () => {
  for (const role of ROLES) {
    const allowed = role === "shop_admin";
    it(`${allowed ? "lets" : "stops"} ${role}`, async () => {
      const { app, clearRestrictedMaterial, audit } = await buildApp(role);
      const response = await clear(app, { material: "Ivory", reason: "Certificate on file" });
      expect(response.statusCode).toBe(allowed ? 200 : 403);
      if (allowed) {
        expect(response.json()).toEqual({
          registerId: REGISTER_ID,
          restrictedMaterial: "Ivory",
          cleared: "Ivory",
        });
        expect(clearRestrictedMaterial).toHaveBeenCalledWith(
          expect.objectContaining({
            registerId: REGISTER_ID,
            expected: "Ivory",
            reason: "Certificate on file",
            actor: "staff:shop_admin-subject",
          }),
        );
        expect(audit).toHaveBeenCalledWith(
          expect.objectContaining({ action: "clear_restricted_material", targetId: REGISTER_ID }),
        );
      } else {
        expect(clearRestrictedMaterial).not.toHaveBeenCalled();
      }
      await app.close();
    });
  }

  it("needs a recent sign-in", async () => {
    const { app } = await buildApp("shop_admin", undefined, Math.floor(Date.now() / 1000) - 3600);
    const response = await clear(app, { material: "Ivory", reason: "Certificate on file" });
    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("needs a reason and a restricted value", async () => {
    const { app } = await buildApp("shop_admin");
    expect((await clear(app, { material: "Ivory", reason: "" })).statusCode).toBe(400);
    expect((await clear(app, { material: "None", reason: "x" })).statusCode).toBe(400);
    await app.close();
  });

  it("refuses with 409 when Zoho now shows another value", async () => {
    const { app } = await buildApp("shop_admin", { ok: false, reason: "value_changed" });
    const response = await clear(app, { material: "Ivory", reason: "Certificate on file" });
    expect(response.statusCode).toBe(409);
    expect(response.json().message).toContain("Zoho now shows a different restricted material");
    await app.close();
  });

  it("answers 404 for a record not on the register", async () => {
    const { app } = await buildApp("shop_admin", { ok: false, reason: "not_found" });
    expect((await clear(app, { material: "Ivory", reason: "x" })).statusCode).toBe(404);
    await app.close();
  });
});
