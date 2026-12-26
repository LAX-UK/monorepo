import { DefaultCeilingSettings } from "@/components/admin/bid-ceiling/default-ceiling-settings";
import { LotBidCeilingField } from "@/components/admin/bid-ceiling/lot-bid-ceiling-field";
import { SaleBiddingPanel } from "@/components/admin/bid-ceiling/sale-bidding-panel";
import { SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import { StaffAccessProvider } from "@auction/staff-ui";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/auth/step-up/staff-step-up.client", () => ({
  useAdminStepUp: () => ({ handle: () => false, dialog: null }),
}));
vi.mock("@/lib/admin/bid-ceiling/bid-ceiling.actions", () => ({ changeBidCeilingAction: vi.fn() }));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

afterEach(cleanup);

const VIEW = {
  override: null,
  effective: "100000000.00",
  inherited: "100000000.00",
  platformDefault: "100000000.00",
  maximum: "1000000000.00",
};

/** A person who may use `allowed` and nothing else. */
const as = (allowed: unknown[], ui: React.ReactNode) =>
  render(
    <StaffAccessProvider access={{ can: (permission) => allowed.includes(permission) }}>
      {ui}
    </StaffAccessProvider>,
  );

describe("LotBidCeilingField (lot form, Bidding section)", () => {
  it("is an editable Bid ceiling field with its hint for sales managers and administrators", () => {
    as([SALES_ACCESS], <LotBidCeilingField lotId="lot-1" view={VIEW} inSale />);
    const input = screen.getByLabelText(/^Bid ceiling/);
    expect(input).toBeEnabled();
    expect(
      screen.getByText(
        "Leave empty to use the sale's ceiling (£100,000,000). Bids above the ceiling are refused.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Only a sales manager/)).not.toBeInTheDocument();
  });

  it("is read-only for a cataloguer, who can open the lot form but not change a ceiling", () => {
    as(
      [],
      <LotBidCeilingField
        lotId="lot-1"
        view={{ ...VIEW, override: "250000000.00", effective: "250000000.00" }}
        inSale
      />,
    );
    const input = screen.getByLabelText(/^Bid ceiling/);
    expect(input).toBeDisabled();
    expect(input).toHaveValue("250,000,000.00");
    expect(
      screen.getByText("The most a bid on this lot can be. Bids above the ceiling are refused."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Leave empty/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save ceiling" })).not.toBeInTheDocument();
    expect(
      screen.getByText("Only a sales manager or an administrator can change the ceiling."),
    ).toBeInTheDocument();
  });

  it("offers Save ceiling only once the amount has changed, then opens the sheet at that amount", () => {
    as([SALES_ACCESS], <LotBidCeilingField lotId="lot-1" view={VIEW} inSale />);
    const save = screen.getByRole("button", { name: "Save ceiling" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Bid ceiling/), { target: { value: "300000000" } });
    fireEvent.blur(screen.getByLabelText(/^Bid ceiling/));
    expect(save).toBeEnabled();
    fireEvent.click(save);
    const sheet = screen.getByRole("dialog", { name: "Change bid ceiling" });
    expect(sheet).toBeInTheDocument();
    expect(screen.getAllByLabelText(/^Bid ceiling/).at(-1)).toHaveValue("300,000,000.00");
    expect(screen.getByLabelText("Reason for change")).toBeInTheDocument();
  });

  it("says the platform default is the fallback for a lot that is not in a sale", () => {
    as([SALES_ACCESS], <LotBidCeilingField lotId="lot-1" view={VIEW} inSale={false} />);
    expect(
      screen.getByText(/Leave empty to use the platform default \(£100,000,000\)/),
    ).toBeInTheDocument();
  });

  it("hides the Optional tag on the read-only field", () => {
    as([], <LotBidCeilingField lotId="lot-1" view={VIEW} inSale />);
    expect(screen.queryByText("Optional")).not.toBeInTheDocument();
  });

  it("shows a warning notice with Try again when the ceiling could not be read", () => {
    as([SALES_ACCESS], <LotBidCeilingField lotId="lot-1" view={null} inSale />);
    expect(screen.getByText("The ceiling could not load")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("SaleBiddingPanel (sale Overview)", () => {
  it("shows the Bidding panel with the ceiling and the Change ceiling button", () => {
    as([SALES_ACCESS], <SaleBiddingPanel saleId="sale-1" view={VIEW} />);
    expect(screen.getByRole("heading", { name: "Bidding" })).toBeInTheDocument();
    expect(screen.getByText("Bid ceiling")).toBeInTheDocument();
    expect(screen.getByText("£100,000,000")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Applies to every lot in this sale unless a lot sets its own. Platform default: £100,000,000.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change ceiling" }));
    expect(screen.getByRole("dialog", { name: "Change bid ceiling" })).toBeInTheDocument();
  });

  it("leaves the button off for staff who cannot change a sale", () => {
    as([], <SaleBiddingPanel saleId="sale-1" view={VIEW} />);
    expect(screen.getByText("£100,000,000")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change ceiling" })).not.toBeInTheDocument();
  });

  it("shows a warning notice with Try again when the ceiling could not be read", () => {
    as([SALES_ACCESS], <SaleBiddingPanel saleId="sale-1" view={null} />);
    expect(screen.getByText("The ceiling could not load")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("DefaultCeilingSettings (Settings › Bidding)", () => {
  it("shows the default bid ceiling with its hint and opens the sheet", () => {
    render(<DefaultCeilingSettings view={VIEW} />);
    expect(screen.getByRole("heading", { name: "Default bid ceiling" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "The most any bid can be unless a sale or lot raises it. Up to £1,000,000,000.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("£100,000,000")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change default" }));
    expect(screen.getByRole("dialog", { name: "Change default bid ceiling" })).toBeInTheDocument();
  });
});
