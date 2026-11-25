import { laxStaffAccess } from "@/server/domain/lax-staff-access";
// @vitest-environment jsdom
import type { AdminArtistDetail } from "@auction/shop-contracts";
import { StaffAccessProvider, StaffTooltipProvider } from "@auction/staff-ui";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/application/admin-people-actions.server", () => ({
  linkArtistIdentity: vi.fn(),
  unlinkArtistIdentity: vi.fn(),
  updateArtistSeo: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/artists/a",
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
  Toaster: () => null,
}));

const { installLayoutStubs } = await import("@/test/radix-stubs");
installLayoutStubs();
const { ArtistRecordPage } = await import("./artist-record-page.client");

const detail: AdminArtistDetail = {
  artist: {
    artistId: "11111111-1111-4111-8111-111111111111",
    slug: "ana-ruiz",
    displayName: "Ana Ruiz",
    discipline: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  artworks: [],
  editions: [],
  sales: [],
};

function show(props: { canWrite: boolean; canLinkSignIn: boolean }) {
  return render(
    <StaffTooltipProvider>
      <StaffAccessProvider access={laxStaffAccess(["catalogue.read"], "Administrator")}>
        <ArtistRecordPage detail={detail} {...props} />
      </StaffAccessProvider>
    </StaffTooltipProvider>,
  );
}

afterEach(cleanup);

describe("the artist record's sign-in section", () => {
  it("is hidden from catalogue editors, whom the API refuses (catalogue.write only)", () => {
    show({ canWrite: true, canLinkSignIn: false });
    expect(screen.queryByText("Link sign-in")).toBeNull();
    expect(screen.queryByText("Sign-in")).toBeNull();
  });

  it("is shown to staff who hold the payout capability", () => {
    show({ canWrite: false, canLinkSignIn: true });
    expect(screen.getByText("Link sign-in")).toBeInTheDocument();
  });
});
