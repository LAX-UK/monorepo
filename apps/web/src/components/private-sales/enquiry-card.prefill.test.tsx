import { EnquiryCard } from "@/components/private-sales/enquiry-card";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(marketing)/sell/private-sales/actions", () => ({
  loadEnquirerOrganisations: vi.fn(async () => []),
  startEnquiryDraft: vi.fn(async () => ({ ok: false })),
  submitPrivateSaleEnquiry: vi.fn(),
}));

vi.mock("@/lib/auth/use-app-session", () => ({
  useAppSession: () => ({ user: null, pending: false }),
}));

describe("EnquiryCard prefill", () => {
  it("starts the buying form's 'looking for' box with the work a link named", () => {
    render(
      <EnquiryCard
        initialPath="buy"
        initialLookingFor="Lot 12: Blue Horizon"
        onAnother={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("What are you looking for?")).toHaveValue("Lot 12: Blue Horizon");
  });

  it("starts empty without one", () => {
    render(<EnquiryCard initialPath="buy" onAnother={vi.fn()} />);
    expect(screen.getByLabelText("What are you looking for?")).toHaveValue("");
  });
});
