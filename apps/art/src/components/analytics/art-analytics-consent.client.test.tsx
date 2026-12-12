// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArtAnalyticsConsent } from "./art-analytics-consent.client";

vi.mock("next/script", () => ({
  default: (props: { src?: string; id?: string; children?: string }) =>
    props.src ? <script data-testid="gtag-src" src={props.src} /> : <script id={props.id} />,
}));

vi.mock("@auction/marketing-ui", () => ({ BOTTOM_BAR_ABOVE_CLASS: "" }));
vi.mock("@auction/ui", () => ({ cn: (...parts: unknown[]) => parts.filter(Boolean).join(" ") }));
vi.mock("@auction/ui/components/button", () => ({
  Button: ({ children, onClick }: { children: string; onClick: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));
vi.mock("next/link", () => ({
  default: ({ children }: { children: string }) => <a href="/">{children}</a>,
}));

const MEASUREMENT_ID = "G-TEST123456";

function gtagSrcScripts() {
  return document.querySelectorAll('script[src*="googletagmanager.com"]');
}

function mount() {
  return render(<ArtAnalyticsConsent measurementId={MEASUREMENT_ID} cookiePolicyLinked={false} />);
}

function clearCookies() {
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
}

describe("ArtAnalyticsConsent", () => {
  beforeEach(clearCookies);
  afterEach(cleanup);

  it("loads no Google script before the visitor chooses", () => {
    mount();
    expect(screen.getByTestId("art-cookie-consent")).toBeTruthy();
    expect(gtagSrcScripts()).toHaveLength(0);
  });

  it("loads gtag right after Accept, without a reload", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(gtagSrcScripts()).toHaveLength(1);
    expect(document.cookie).toContain("lax_art_consent=granted");
  });

  it("loads no Google script after Reject", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(gtagSrcScripts()).toHaveLength(0);
    expect(document.cookie).toContain("lax_art_consent=denied");
  });

  it("respects a stored grant on a return visit", () => {
    document.cookie = "lax_art_consent=granted; Path=/";
    mount();
    expect(gtagSrcScripts()).toHaveLength(1);
    expect(screen.queryByTestId("art-cookie-consent")).toBeNull();
  });

  it("loads nothing for a stored denial, and clears GA cookies when consent is withdrawn", () => {
    document.cookie = "lax_art_consent=granted; Path=/";
    document.cookie = "_ga=GA1.1.1; Path=/";
    mount();
    window.location.hash = "#cookie-settings";
    fireEvent(window, new HashChangeEvent("hashchange"));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(document.cookie).not.toContain("_ga=");
    cleanup();
    mount();
    expect(gtagSrcScripts()).toHaveLength(0);
  });
});
