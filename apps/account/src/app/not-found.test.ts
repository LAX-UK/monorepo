import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/account-shell", () => ({ AccountShell: () => null }));
vi.mock("@auction/marketing-ui", () => ({ MarketingNotFound: () => null }));
vi.mock("next/server", () => ({ connection: async () => undefined }));

describe("account not-found", () => {
  it("names the page; the layout adds the product", async () => {
    const { metadata } = await import("./not-found");
    expect(metadata.title).toBe("Page not found");
  });
});
