import { ConsentBar } from "@/components/marketing/consent/consent-bar";
import { ConsentPreferencesDialog } from "@/components/marketing/consent/consent-dialog";
import { CookieDock, CookieDockSlot } from "@/components/marketing/consent/cookie-dock";
import { ConsentProvider } from "@/lib/analytics/consent/context";
import { type ConsentSnapshot, buildConsentSnapshot } from "@/lib/analytics/consent/cookie";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockSetConsentAction = vi.fn();
const mockRefresh = vi.fn();

vi.mock("@/lib/analytics/consent/actions", () => ({
  setConsentAction: (...args: unknown[]) => mockSetConsentAction(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: mockRefresh,
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

function tree(ui: ReactNode) {
  return render(<ConsentProvider initialSnapshot={null}>{ui}</ConsentProvider>);
}

describe("ConsentBar", () => {
  beforeEach(() => {
    mockSetConsentAction.mockReset();
    mockRefresh.mockReset();
    mockSetConsentAction.mockResolvedValue({
      ok: true,
      snapshot: buildConsentSnapshot({ analytics: true, marketing: true }),
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("offers three equal choices in one row", () => {
    tree(<ConsentBar />);
    const names = ["Accept all", "Reject all", "Cookie settings"];
    const buttons = names.map((name) => screen.getByRole("button", { name }));
    const classes = buttons.map((button) => button.className);
    expect(new Set(classes).size).toBe(1);
    expect(buttons[0]?.className).toContain("border-lax-control-edge");
    expect(buttons[0]?.className).not.toContain("bg-lax-ink");
  });

  it("asks about analytics and advertising cookies in one sentence", () => {
    tree(<ConsentBar />);
    const text = screen.getByRole("region", { name: "Cookies" }).textContent ?? "";
    expect(text).toContain(
      "Essential cookies keep lax bid running. Analytics and advertising cookies need your permission.",
    );
    expect(text).not.toContain("We've added a choice for advertising cookies.");
  });

  it("is a labelled region", () => {
    tree(<ConsentBar />);
    expect(screen.getByRole("region", { name: "Cookies" })).toBeInTheDocument();
  });

  it("rejects from the first layer", async () => {
    mockSetConsentAction.mockResolvedValueOnce({
      ok: true,
      snapshot: buildConsentSnapshot({ analytics: false, marketing: false }),
    });
    tree(<ConsentBar />);
    fireEvent.click(screen.getByRole("button", { name: "Reject all" }));
    await waitFor(() => {
      expect(mockSetConsentAction).toHaveBeenCalledWith({ analytics: false, marketing: false });
    });
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("accepts only the categories the site offers", async () => {
    tree(<ConsentBar />);
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    await waitFor(() => {
      expect(mockSetConsentAction).toHaveBeenCalledWith({ analytics: true, marketing: false });
    });
  });

  it("also grants marketing when a marketing tag is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    tree(<ConsentBar />);
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    await waitFor(() => {
      expect(mockSetConsentAction).toHaveBeenCalledWith({ analytics: true, marketing: true });
    });
  });

  it("opens the settings dialog", async () => {
    tree(
      <>
        <ConsentBar />
        <ConsentPreferencesDialog />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cookie settings" }));
    expect(await screen.findByRole("heading", { name: "Cookie settings" })).toBeInTheDocument();
  });

  it("names no vendor in the first layer and underlines the policy link", () => {
    tree(<ConsentBar />);
    expect(screen.getByRole("region", { name: "Cookies" }).textContent).not.toMatch(/google/i);
    expect(screen.getByRole("link", { name: /cookie policy/i })).toHaveClass("underline");
  });

  it("returns focus to where the person was once a choice removes the banner", async () => {
    mockSetConsentAction.mockResolvedValueOnce({
      ok: true,
      snapshot: buildConsentSnapshot({ analytics: false, marketing: false }),
    });
    render(
      <ConsentProvider initialSnapshot={null}>
        <button type="button">Page control</button>
        <ConsentBar />
      </ConsentProvider>,
    );
    const control = screen.getByRole("button", { name: "Page control" });
    control.focus();
    const reject = screen.getByRole("button", { name: "Reject all" });
    reject.focus();
    fireEvent.focusIn(reject, { relatedTarget: control });
    fireEvent.click(reject);
    await waitFor(() => expect(control).toHaveFocus());
  });
});

const earlier = (analytics: boolean, marketing: boolean): ConsentSnapshot => ({
  v: 1,
  ts: "2026-11-13T12:00:00.000Z",
  necessary: true,
  analytics,
  marketing,
});

describe("ConsentBar asking again about advertising cookies", () => {
  const ASK = "We've added a choice for advertising cookies.";

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    mockSetConsentAction.mockReset();
    mockRefresh.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function treeWith(initial: ConsentSnapshot | null) {
    return render(
      <ConsentProvider initialSnapshot={initial}>
        <ConsentBar />
      </ConsentProvider>,
    );
  }

  it("shows once to someone who allowed analytics before the switch existed", () => {
    treeWith(earlier(true, false));
    expect(screen.getByRole("region", { name: "Cookies" })).toHaveTextContent(ASK);
  });

  it("does not show to someone who rejected everything", () => {
    treeWith(earlier(false, false));
    expect(screen.queryByRole("region", { name: "Cookies" })).not.toBeInTheDocument();
  });

  it("does not show to someone who already chose marketing", () => {
    treeWith(earlier(true, true));
    expect(screen.queryByRole("region", { name: "Cookies" })).not.toBeInTheDocument();
    treeWith(earlier(false, true));
    expect(screen.queryByRole("region", { name: "Cookies" })).not.toBeInTheDocument();
  });

  it("does not show while the switch is off", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "false");
    treeWith(earlier(true, false));
    expect(screen.queryByRole("region", { name: "Cookies" })).not.toBeInTheDocument();
  });

  it("shows no extra line on a first visit", () => {
    treeWith(null);
    expect(screen.getByRole("region", { name: "Cookies" })).not.toHaveTextContent(ASK);
  });

  it.each([
    ["Accept all", { analytics: true, marketing: true }],
    ["Reject all", { analytics: false, marketing: false }],
  ])("ends after %s", async (name, saved) => {
    mockSetConsentAction.mockResolvedValue({ ok: true, snapshot: buildConsentSnapshot(saved) });
    treeWith(earlier(true, false));
    fireEvent.click(screen.getByRole("button", { name }));
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Cookies" })).not.toBeInTheDocument();
    });
  });

  it("ends once the same choice is saved again, because the new choice is dated after launch", async () => {
    const same = buildConsentSnapshot({ analytics: true, marketing: false });
    mockSetConsentAction.mockResolvedValue({ ok: true, snapshot: same });
    const { rerender } = treeWith(earlier(true, false));
    fireEvent.click(screen.getByRole("button", { name: "Reject all" }));
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Cookies" })).not.toBeInTheDocument();
    });
    // The server then reads the new cookie: analytics only, but chosen after the launch date.
    rerender(
      <ConsentProvider initialSnapshot={{ ...same, ts: "2099-01-01T00:00:00.000Z" }}>
        <ConsentBar />
      </ConsentProvider>,
    );
    expect(screen.queryByRole("region", { name: "Cookies" })).not.toBeInTheDocument();
  });
});

describe("CookieDock", () => {
  it("renders a slot child below the banner", () => {
    render(
      <ConsentProvider initialSnapshot={null}>
        <CookieDock>
          <ConsentBar />
        </CookieDock>
        <CookieDockSlot>
          <div>Placeholder bar</div>
        </CookieDockSlot>
      </ConsentProvider>,
    );
    const banner = screen.getByRole("region", { name: "Cookies" });
    const bar = screen.getByText("Placeholder bar");
    expect(banner.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar.closest("[data-cookie-dock]")).not.toBeNull();
  });

  it("renders nothing where there is no dock", () => {
    render(
      <CookieDockSlot>
        <div>Placeholder bar</div>
      </CookieDockSlot>,
    );
    expect(screen.queryByText("Placeholder bar")).not.toBeInTheDocument();
  });
});
