import { HOME_KIT_ROLES, type HomeKitRole } from "@/components/admin/home/home-kit-roles";
import { homeWorkLoaders } from "@/components/admin/home/home-summary-fixtures";
import { HOME_UNAVAILABLE } from "@/lib/admin/home/home-load";
import { buildHomeModel } from "@/lib/admin/home/home-model";
import { DEFAULT_HOME_URL_STATE } from "@/lib/admin/home/home-url-state";
import { AdminSessionExpiredError } from "@/lib/data/http/admin-session-expired";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const requireAdmin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/require-admin-capability", () => ({ requireAdminCapability: requireAdmin }));
const modelFor = vi.hoisted(() => vi.fn());
vi.mock("@/lib/admin/home/home-model.server", () => ({ getHomeModel: modelFor }));
vi.mock("@/components/admin/home/home-blocks", () => ({ HomeBlockFrame: () => null }));
vi.mock("@/components/admin/home/home-block-section", () => ({ homeBlockSection: () => null }));

import { refreshHomeBlock } from "./actions";

const found = HOME_KIT_ROLES.find((entry) => entry.id === "administrator");
if (!found) throw new Error("no administrator kit role");
const kit: HomeKitRole = found;

function useLoaders(
  overrides: Parameters<typeof buildHomeModel>[2] extends infer L ? Partial<L> : never = {},
) {
  modelFor.mockImplementation((session, state) =>
    buildHomeModel(session, state, { ...homeWorkLoaders(kit, "ready"), ...overrides }),
  );
}

beforeEach(() => {
  requireAdmin.mockReset().mockResolvedValue({ staffRoles: [...kit.roles] });
  modelFor.mockReset();
});

describe("refreshHomeBlock", () => {
  it("draws a block again when its read answers", async () => {
    useLoaders();
    const result = await refreshHomeBlock("needsYou", DEFAULT_HOME_URL_STATE);
    expect(result.status).toBe("ready");
  });

  it("reads the URL's state, so a period stays as chosen", async () => {
    useLoaders();
    await refreshHomeBlock("needsYou", { period: "7d", dept: "all", salesDept: "all" });
    expect(modelFor.mock.calls[0]?.[1]).toMatchObject({ period: "7d" });
  });

  it("answers failed, drawing nothing, when the read is unavailable", async () => {
    useLoaders({ metrics: async () => HOME_UNAVAILABLE });
    expect(await refreshHomeBlock("kpiBand", DEFAULT_HOME_URL_STATE)).toEqual({ status: "failed" });
  });

  it("answers signed out when the session has ended", async () => {
    useLoaders({
      summary: async () => {
        throw new AdminSessionExpiredError();
      },
    });
    expect(await refreshHomeBlock("needsYou", DEFAULT_HOME_URL_STATE)).toEqual({
      status: "signedOut",
    });
  });

  it("answers gone for a block that is not one of Home's", async () => {
    useLoaders();
    expect(await refreshHomeBlock("nope", DEFAULT_HOME_URL_STATE)).toEqual({ status: "gone" });
    expect(requireAdmin).not.toHaveBeenCalled();
  });

  it("answers gone for a block this person does not have", async () => {
    modelFor.mockImplementation(() => ({ blocks: [], departmentFilter: false }));
    expect(await refreshHomeBlock("kpiBand", DEFAULT_HOME_URL_STATE)).toEqual({ status: "gone" });
  });

  it("answers gone when the read refuses the person", async () => {
    useLoaders({ metrics: async () => ({ status: "forbidden" }) });
    expect(await refreshHomeBlock("kpiBand", DEFAULT_HOME_URL_STATE)).toEqual({ status: "gone" });
  });
});
