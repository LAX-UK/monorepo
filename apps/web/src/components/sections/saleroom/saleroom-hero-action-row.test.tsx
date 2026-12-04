import { KYC_BID_BLOCKED_DESCRIPTION } from "@/components/kyc/kyc-copy";
import { SaleroomHeroActionRow } from "@/components/sections/saleroom/saleroom-hero-action-row";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SaleHeroVM } from "./view-models";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/components/sections/saleroom/saleroom-follow-toggle", () => ({
  SaleroomFollowToggle: ({ label }: { label?: string }) => (
    <button type="button">{label ?? "Follow"}</button>
  ),
}));

const hero = {
  id: "sale-1",
  title: "Hybrid Day Sale",
  subtitle: null,
  coverImage: null,
  dateLine: "Jun 19, 2026",
  itemsLabel: "12 lots",
  lotCount: 12,
  formatLabel: "Online",
  placeLabel: null,
  status: "active",
  isLive: true,
  startTime: new Date().toISOString(),
  endTime: new Date(Date.now() + 86400000).toISOString(),
  startEndLabel: "Jun 19 – Jun 20",
  shareUrl: "https://example.com/sales/test",
  timeZone: "Europe/London",
  previewOpensIso: null,
  registrationClosesShort: null,
  biddingStartsShort: null,
  leftColumnLabel: null,
  rightColumnLabel: null,
  deliveryMode: "online",
} satisfies SaleHeroVM;

describe("SaleroomHeroActionRow", () => {
  it("shows a single register CTA for guests on online sales, bringing them back to the sale", () => {
    render(
      <SaleroomHeroActionRow
        hero={hero}
        isAuthenticated={false}
        deliveryMode="online"
        saleId="sale-1"
        saleHref="/sales/test/sale-1"
        initialFollowing={false}
        registerToBid={{
          show: true,
          buyerEntities: [],
          myRegistrations: [],
          kycApproved: false,
          orgModuleEnabled: true,
          saleCurrency: "GBP",
        }}
      />,
    );

    expect(screen.getAllByRole("link", { name: /register to bid/i })).toHaveLength(1);
    expect(screen.getByRole("link", { name: /register to bid/i })).toHaveAttribute(
      "href",
      "/api/auth/login?next=%2Fsales%2Ftest%2Fsale-1&intent=signup",
    );
    expect(screen.queryByRole("link", { name: /browse lots/i })).not.toBeInTheDocument();
  });

  it("keeps Notify me in the same action row as the register button, after it", () => {
    render(
      <SaleroomHeroActionRow
        hero={{ ...hero, status: "scheduled", isLive: false }}
        isAuthenticated
        deliveryMode="hybrid"
        saleId="sale-1"
        saleHref="/sales/test/sale-1"
        initialFollowing={false}
        registerToBid={{
          show: true,
          buyerEntities: [],
          myRegistrations: [],
          kycApproved: false,
          kycFeedback: {
            headline: "Identity verification required",
            detail: KYC_BID_BLOCKED_DESCRIPTION,
            needsResubmit: false,
            action: "start",
            reasonCode: null,
            decisionStatus: null,
          },
          orgModuleEnabled: true,
          saleCurrency: "GBP",
        }}
      />,
    );

    const verifyLink = screen.getByRole("link", { name: /verify to continue bidding/i });
    const row = verifyLink.closest("div");
    expect(row).toBeTruthy();
    if (!row) return;
    expect(within(row).queryByRole("link", { name: /browse lots/i })).toBeNull();

    // One row: the primary action first, Notify me after it.
    const notify = within(row).getByRole("button", { name: /notify me/i });
    expect(
      verifyLink.compareDocumentPosition(notify) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText(KYC_BID_BLOCKED_DESCRIPTION).className).toContain(
      "text-on-surface-variant",
    );
  });

  it("offers no Notify me while the sale is live, and keeps the utility with the actions", () => {
    render(
      <SaleroomHeroActionRow
        hero={hero}
        isAuthenticated={false}
        saleId="sale-1"
        saleHref="/sales/test/sale-1"
        initialFollowing={false}
        registerToBid={{
          show: true,
          buyerEntities: [],
          myRegistrations: [],
          kycApproved: false,
          saleCurrency: "GBP",
        }}
        utility={<button type="button">Share</button>}
      />,
    );

    expect(screen.queryByRole("button", { name: /notify me/i })).not.toBeInTheDocument();
    const register = screen.getByRole("link", { name: /register to bid/i });
    const share = screen.getByRole("button", { name: "Share" });
    expect(register.parentElement).toBe(share.parentElement);
  });
});

describe("SaleroomHeroActionRow, in-room sale", () => {
  const room = { ...hero, status: "scheduled", isLive: false, deliveryMode: "onsite" } as const;
  const props = {
    hero: room,
    deliveryMode: "onsite",
    saleId: "sale-1",
    saleHref: "/sales/test/sale-1",
    initialFollowing: false,
  } as const;
  const owner = [{ id: "le-1", displayName: "Me", memberRole: "owner" }] as const;
  const registerToBid = (over: Record<string, unknown> = {}) => ({
    show: true,
    buyerEntities: [...owner],
    myRegistrations: [],
    kycApproved: true,
    orgModuleEnabled: true,
    saleCurrency: "GBP",
    ...over,
  });

  it("offers a signed-out visitor registration beside the visit plan", () => {
    render(
      <SaleroomHeroActionRow
        {...props}
        isAuthenticated={false}
        registerToBid={registerToBid({ buyerEntities: [], kycApproved: false })}
      />,
    );
    expect(screen.getByRole("link", { name: "Plan your visit" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Register to bid" })).toHaveAttribute(
      "href",
      "/api/auth/login?next=%2Fsales%2Ftest%2Fsale-1&intent=signup",
    );
  });

  it("sends someone whose identity is unchecked to verify it first", () => {
    render(
      <SaleroomHeroActionRow
        {...props}
        isAuthenticated
        registerToBid={registerToBid({ kycApproved: false })}
      />,
    );
    expect(screen.getByRole("link", { name: /verify identity/i })).toBeInTheDocument();
  });

  it("gives a private collector the registration form, worded for the room", () => {
    render(<SaleroomHeroActionRow {...props} isAuthenticated registerToBid={registerToBid()} />);
    const form = screen.getByRole("button", { name: "Submit registration" }).closest("form");
    expect(form).not.toBeNull();
    expect(within(form as HTMLElement).getByText("Register to bid")).toBeInTheDocument();
    expect(form).not.toHaveTextContent(/online|buyer agents/i);
    expect(screen.getByRole("link", { name: "Register to bid" })).toHaveAttribute(
      "href",
      "#register-to-bid",
    );
  });

  it("says the paddle is for the room, telephone and absentee bids once approved", () => {
    render(
      <SaleroomHeroActionRow
        {...props}
        isAuthenticated
        hasApprovedRegistration
        salePaddle={47}
        registerToBid={registerToBid({
          myRegistrations: [{ buyerLegalEntityId: "le-1", status: "approved", paddleNumber: 47 }],
        })}
      />,
    );
    const paddle = screen.getByText("47");
    expect(paddle.tagName).toBe("STRONG");
    expect(paddle.parentElement?.textContent).toBe(
      "Your paddle: 47. Use it in the room, or for telephone and absentee bids.",
    );
    expect(screen.getByText("You're registered")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Register to bid" })).not.toBeInTheDocument();
  });
});

describe("SaleroomHeroActionRow, the paddle for this sale", () => {
  const props = {
    hero,
    saleId: "sale-1",
    saleHref: "/sales/test/sale-1",
    initialFollowing: false,
    isAuthenticated: true,
    hasApprovedRegistration: true,
  } as const;

  it.each(["online", "hybrid"] as const)(
    "names the paddle on a %s sale, with the number set apart",
    (deliveryMode) => {
      render(<SaleroomHeroActionRow {...props} deliveryMode={deliveryMode} salePaddle={147} />);
      const number = screen.getByText("147");
      expect(number.tagName).toBe("STRONG");
      expect(number.parentElement?.textContent).toBe("Your paddle for this sale: 147");
    },
  );

  it("says the paddle once for a buyer agent whose registration also carries it", () => {
    render(
      <SaleroomHeroActionRow
        {...props}
        deliveryMode="online"
        salePaddle={47}
        registerToBid={{
          show: true,
          buyerEntities: [{ id: "le-1", displayName: "Northbank", memberRole: "buyer_agent" }],
          myRegistrations: [{ buyerLegalEntityId: "le-1", status: "approved", paddleNumber: 47 }],
          kycApproved: true,
          orgModuleEnabled: true,
          saleCurrency: "GBP",
        }}
      />,
    );
    expect(screen.getAllByText(/Your paddle for this sale/)).toHaveLength(1);
  });

  it("says nothing about a paddle until the person holds one", () => {
    render(<SaleroomHeroActionRow {...props} deliveryMode="online" salePaddle={null} />);
    expect(screen.queryByText(/paddle/i)).not.toBeInTheDocument();
  });

  it("says nothing about a paddle when none was read", () => {
    render(<SaleroomHeroActionRow {...props} deliveryMode="online" />);
    expect(screen.queryByText(/paddle/i)).not.toBeInTheDocument();
  });
});
