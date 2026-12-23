import type { SessionUser } from "@/lib/data/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getServerSessionUser } = vi.hoisted(() => ({ getServerSessionUser: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/data/http/session.server", () => ({ getServerSessionUser }));
vi.mock("@/lib/legal-entity/acting-context.server", () => ({
  isViewingAsClient: async () => false,
}));

import { requireAuthenticatedUser } from "./guards.server";

const staff: SessionUser = {
  id: "s1",
  email: "sam@example.com",
  name: "Sam Staff",
  role: "staff",
  staffRoles: ["finance"],
  emailVerified: true,
} as SessionUser;

describe("requireAuthenticatedUser for staff on a client page", () => {
  beforeEach(() => getServerSessionUser.mockResolvedValue(staff));

  it("sends staff to their admin area by default", async () => {
    await expect(
      requireAuthenticatedUser({ shell: "client", loginNext: "/auctions-sign-in" }),
    ).rejects.toThrow(/^redirect:\//);
  });

  it("lets staff stay when the page has its own answer for them", async () => {
    await expect(
      requireAuthenticatedUser({
        shell: "client",
        loginNext: "/auctions-sign-in",
        staffStay: true,
      }),
    ).resolves.toBe(staff);
  });
});
