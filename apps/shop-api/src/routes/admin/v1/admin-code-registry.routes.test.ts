import { verifyBearerToken } from "@auction/auth/token-verifier";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import { SHOP_API_ERROR_CODES, isStepUpPath } from "@auction/shop-contracts";
import { SHOP_STAFF_ROLES, type ShopStaffRole } from "@auction/shop-domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/auth/token-verifier", () => ({
  verifyBearerToken: vi.fn(),
}));

import { createShopApiApp } from "../../../app.js";
import { FieldValidationError } from "../../../errors/field-validation-error.js";
import { createMinimalShopApiTestDeps } from "../../../test-app-deps.js";

const TOKEN = "admin-token-placeholder-minimum-length";
const KEY = "registry-key-0001";

/** Anyone who can open From Zoho reads the registries; only an Administrator adds to them. */
const CAN_READ: ShopStaffRole[] = ["shop_admin", "catalogue_editor", "read_only"];
const CAN_ADD: ShopStaffRole[] = ["shop_admin"];

const registry = {
  artists: [
    { code: "MP", name: "Mia Park", zohoArtistId: "z-1", addedAt: "2026-11-20T09:00:00.000Z" },
  ],
  collections: [],
  makers: [],
  uncodedArtists: [{ zohoArtistId: "z-2", name: "Noor Ali" }],
};

const nowSeconds = () => Math.floor(Date.now() / 1000);

async function buildApp(role: ShopStaffRole, options: { authTime?: number } = {}) {
  vi.mocked(verifyBearerToken).mockResolvedValue({
    subject: `${role}-subject`,
    payload: {
      scope: "shop.admin",
      acr: OIDC_ACR_SILVER,
      auth_time: options.authTime ?? nowSeconds(),
    },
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
  const codeRegistry = {
    read: vi.fn(async () => registry),
    addArtist: vi.fn(async () => ({ registry })),
    addCollection: vi.fn(async () => ({ registry })),
    addMaker: vi.fn(async () => ({ registry })),
  };
  deps.admin.codeRegistry = codeRegistry as never;
  const app = createShopApiApp({ deps, logger: false });
  await app.ready();
  return { app, codeRegistry };
}

const headers = { authorization: `Bearer ${TOKEN}`, "idempotency-key": KEY };

type Probe = {
  name: string;
  method: "GET" | "POST";
  url: string;
  payload?: Record<string, unknown>;
  allowed: ShopStaffRole[];
  call: "read" | "addArtist" | "addCollection" | "addMaker";
};

const PROBES: Probe[] = [
  {
    name: "read the registries",
    method: "GET",
    url: "/admin/v1/artwork-code-registry",
    allowed: CAN_READ,
    call: "read",
  },
  {
    name: "add an artist code",
    method: "POST",
    url: "/admin/v1/artwork-code-registry/artists",
    payload: { zohoArtistId: "z-2", code: "NA" },
    allowed: CAN_ADD,
    call: "addArtist",
  },
  {
    name: "add a collection code",
    method: "POST",
    url: "/admin/v1/artwork-code-registry/collections",
    payload: { artistCode: "MP", code: "GAC", name: "Garden at Chelsea" },
    allowed: CAN_ADD,
    call: "addCollection",
  },
  {
    name: "add a maker code",
    method: "POST",
    url: "/admin/v1/artwork-code-registry/makers",
    payload: { code: "ROL", name: "Rolex" },
    allowed: CAN_ADD,
    call: "addMaker",
  },
];

describe("code registry routes: who may do what", () => {
  const cases = PROBES.flatMap((probe) =>
    SHOP_STAFF_ROLES.map((role) => ({ probe, role, allowed: probe.allowed.includes(role) })),
  );

  it.each(cases)("$probe.name as $role → allowed: $allowed", async ({ probe, role, allowed }) => {
    const { app, codeRegistry } = await buildApp(role);
    const response = await app.inject({
      method: probe.method,
      url: probe.url,
      headers,
      ...(probe.payload ? { payload: probe.payload } : {}),
    });
    await app.close();
    if (allowed) {
      expect(response.statusCode, response.body).toBe(200);
      expect(codeRegistry[probe.call]).toHaveBeenCalledOnce();
    } else {
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe(SHOP_API_ERROR_CODES.FORBIDDEN);
      expect(codeRegistry[probe.call]).not.toHaveBeenCalled();
    }
  });
});

describe("code registry routes: adding", () => {
  it("needs a recent sign-in, on the BFF's list too", async () => {
    expect(isStepUpPath("/admin/v1/artwork-code-registry/artists")).toBe(true);
    const { app, codeRegistry } = await buildApp("shop_admin", { authTime: nowSeconds() - 86_400 });
    const response = await app.inject({
      method: "POST",
      url: "/admin/v1/artwork-code-registry/makers",
      headers,
      payload: { code: "ROL", name: "Rolex" },
    });
    await app.close();
    expect(response.statusCode).toBe(403);
    expect(codeRegistry.addMaker).not.toHaveBeenCalled();
  });

  it("needs an Idempotency-Key", async () => {
    const { app, codeRegistry } = await buildApp("shop_admin");
    const response = await app.inject({
      method: "POST",
      url: "/admin/v1/artwork-code-registry/makers",
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { code: "ROL", name: "Rolex" },
    });
    await app.close();
    expect(response.statusCode).toBe(400);
    expect(codeRegistry.addMaker).not.toHaveBeenCalled();
  });

  it("names the field at fault when the shared rules refuse a code", async () => {
    const { app, codeRegistry } = await buildApp("shop_admin");
    codeRegistry.addMaker.mockRejectedValueOnce(
      new FieldValidationError([
        { field: "code", message: 'Maker code "R" must be 2 to 4 capital letters or digits.' },
      ]),
    );
    const response = await app.inject({
      method: "POST",
      url: "/admin/v1/artwork-code-registry/makers",
      headers,
      payload: { code: "R", name: "Rolex" },
    });
    await app.close();
    expect(response.statusCode).toBe(400);
    expect(response.json().issues).toEqual([
      { field: "code", message: 'Maker code "R" must be 2 to 4 capital letters or digits.' },
    ]);
  });

  it("has no route to rename or remove an entry", async () => {
    const { app } = await buildApp("shop_admin");
    for (const method of ["PATCH", "PUT", "DELETE"] as const) {
      const response = await app.inject({
        method,
        url: "/admin/v1/artwork-code-registry/makers/ROL",
        headers,
        payload: { name: "Rolex SA" },
      });
      expect(response.statusCode).toBe(404);
    }
    await app.close();
  });
});
