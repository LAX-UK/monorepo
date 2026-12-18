import { afterEach, describe, expect, it, vi } from "vitest";
import { toApiCookieHeader } from "./api-cookie-header";

afterEach(() => vi.unstubAllEnvs());

describe("toApiCookieHeader", () => {
  it("returns the header untouched when no prefix is set", () => {
    const header = "lax_acting_legal_entity_id=abc; __Host-lax-bid-session=s; x=1";
    expect(toApiCookieHeader(header)).toBe(header);
  });

  it("hands the API canonical names when a prefix is set", () => {
    vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
    expect(
      toApiCookieHeader(
        "lax-test-lax_acting_legal_entity_id=abc; __Host-lax-test-lax-bid-session=s; _ga=GA1.2; other=x=y",
      ),
    ).toBe("lax_acting_legal_entity_id=abc; __Host-lax-bid-session=s; _ga=GA1.2; other=x=y");
  });
});
