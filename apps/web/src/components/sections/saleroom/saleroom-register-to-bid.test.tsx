import { KYC_BID_BLOCKED_DESCRIPTION } from "@/components/kyc/kyc-copy";
import {
  SaleroomRegisterToBid,
  registerToBidHeroCaption,
  registerToBidNeedsAgentFormBand,
} from "@/components/sections/saleroom/saleroom-register-to-bid";
import { OverlayToneProvider } from "@/components/ui/overlay-tone-context";
import { DEFAULT_OVERLAY_TONE } from "@/hooks/use-image-overlay-tones";
import { AGENT_REGISTRATION_ERRORS } from "@/lib/saleroom/agent-registration-input";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const registerForSale = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/http/sale-registration.client", () => ({ registerForSale }));

const baseProps = {
  saleId: "sale-1",
  loginNextPath: "/sales/test/sale-1",
  isAuthenticated: true,
  show: true,
  buyerEntities: [],
  myRegistrations: [],
  kycApproved: false,
  kycFeedback: {
    headline: "Identity verification required",
    detail: KYC_BID_BLOCKED_DESCRIPTION,
    needsResubmit: false,
    action: "start" as const,
    reasonCode: null,
    decisionStatus: null,
  },
};

describe("registerToBidHeroCaption", () => {
  it("returns KYC detail when bidding is blocked", () => {
    expect(registerToBidHeroCaption(baseProps)).toBe(KYC_BID_BLOCKED_DESCRIPTION);
  });

  it("returns null when KYC is approved", () => {
    expect(registerToBidHeroCaption({ ...baseProps, kycApproved: true })).toBeNull();
  });
});

describe("registerToBidNeedsAgentFormBand", () => {
  it("returns true when agent entities exist and KYC is approved", () => {
    expect(
      registerToBidNeedsAgentFormBand({
        ...baseProps,
        kycApproved: true,
        buyerEntities: [{ id: "le-1", displayName: "Agency", memberRole: "buyer_agent" as const }],
      }),
    ).toBe(true);
  });

  it("returns false when no agent entities", () => {
    expect(registerToBidNeedsAgentFormBand({ ...baseProps, kycApproved: true })).toBe(false);
  });
});

describe("SaleroomRegisterToBid", () => {
  it("renders the verify link from the shared register step", () => {
    render(
      <OverlayToneProvider
        value={{ tones: { contentBlock: DEFAULT_OVERLAY_TONE }, resolved: true }}
      >
        <SaleroomRegisterToBid {...baseProps} />
      </OverlayToneProvider>,
    );

    expect(screen.getByRole("link", { name: /verify to continue bidding/i })).toBeInTheDocument();
  });

  it("uses overlay-tone copy for KYC detail in default layout when inside overlay frame", () => {
    render(
      <OverlayToneProvider
        value={{ tones: { contentBlock: DEFAULT_OVERLAY_TONE }, resolved: true }}
      >
        <SaleroomRegisterToBid {...baseProps} layout="default" />
      </OverlayToneProvider>,
    );

    const detail = screen.getByText(KYC_BID_BLOCKED_DESCRIPTION);
    expect(detail.className).toContain("var(--overlay-fg)");
    expect(detail.className).not.toContain("text-secondary");
  });

  it("uses surface tokens for KYC detail in default layout outside overlay frame", () => {
    render(<SaleroomRegisterToBid {...baseProps} layout="default" />);

    const detail = screen.getByText(KYC_BID_BLOCKED_DESCRIPTION);
    expect(detail.className).toContain("text-on-surface-variant");
    expect(detail.className).not.toContain("var(--overlay-fg)");
  });
});

describe("SaleroomRegisterToBid agent form", () => {
  const agentProps = {
    ...baseProps,
    kycApproved: true,
    buyerEntities: [{ id: "le-1", displayName: "Agency", memberRole: "buyer_agent" as const }],
  };

  beforeEach(() => {
    registerForSale.mockReset();
    registerForSale.mockResolvedValue({ ok: true });
  });

  function submit() {
    fireEvent.click(screen.getByRole("button", { name: "Submit registration" }));
  }

  it("leaves validation to the form, not the browser", () => {
    const { container } = render(<SaleroomRegisterToBid {...agentProps} layout="form" />);
    expect(container.querySelector("form")).toHaveAttribute("novalidate");
    const buyingAs = screen.getByLabelText("Buying as");
    // No native `required`, so the browser never validates; screen readers still hear "required".
    expect(buyingAs).not.toHaveAttribute("required");
    expect(buyingAs).toHaveAttribute("aria-required", "true");
  });

  it("shows a summary that takes focus and inline errors linked to each field", async () => {
    document.title = "Spring sale";
    render(<SaleroomRegisterToBid {...agentProps} layout="form" />);
    fireEvent.change(screen.getByLabelText(/Maximum hammer/), { target: { value: "lots" } });
    submit();

    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    await waitFor(() => expect(summary).toHaveFocus());
    expect(
      screen.getByRole("link", { name: AGENT_REGISTRATION_ERRORS.entityMissing }),
    ).toHaveAttribute("href", "#register-entity-sale-1");
    expect(
      screen.getByRole("link", { name: AGENT_REGISTRATION_ERRORS.bidLimitInvalid }),
    ).toHaveAttribute("href", "#register-bid-limit-sale-1");

    const select = screen.getByLabelText("Buying as");
    expect(select).toHaveAttribute("aria-invalid", "true");
    expect(select).toHaveAccessibleDescription(AGENT_REGISTRATION_ERRORS.entityMissing);
    const limit = screen.getByLabelText(/Maximum hammer/);
    expect(limit).toHaveAttribute("aria-invalid", "true");
    expect(limit.getAttribute("aria-describedby")).toContain("register-bid-limit-sale-1-error");
    expect(document.title).toBe("Error: Spring sale");
    expect(registerForSale).not.toHaveBeenCalled();
  });

  it("clears a field's error once it is fixed", async () => {
    render(<SaleroomRegisterToBid {...agentProps} layout="form" />);
    submit();
    await screen.findByRole("alert", { name: "There is a problem" });

    fireEvent.change(screen.getByLabelText("Buying as"), { target: { value: "le-1" } });

    expect(screen.queryByRole("alert", { name: "There is a problem" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Buying as")).not.toHaveAttribute("aria-invalid");
  });

  it("sends a valid limit in major units, parsed through whole pence", async () => {
    render(<SaleroomRegisterToBid {...agentProps} layout="form" />);
    fireEvent.change(screen.getByLabelText("Buying as"), { target: { value: "le-1" } });
    fireEvent.change(screen.getByLabelText(/Maximum hammer/), {
      target: { value: "50,000.50" },
    });
    submit();

    await screen.findByText("Registration submitted. Our team will review it shortly.");
    expect(registerForSale).toHaveBeenCalledWith("sale-1", {
      buyerLegalEntityId: "le-1",
      bidLimit: 50000.5,
    });
  });
});
