// @vitest-environment jsdom

import { useConsent } from "@/lib/analytics/consent/context";
import { deleteMarketingConsentRecords } from "@/lib/data/http/marketing-consent-records.client";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarketingConsentRecordsSync } from "./marketing-consent-records-sync";

vi.mock("@/lib/analytics/consent/context", () => ({ useConsent: vi.fn() }));
vi.mock("@/lib/data/http/marketing-consent-records.client", () => ({
  deleteMarketingConsentRecords: vi.fn().mockResolvedValue(undefined),
}));

function consent(
  marketing: boolean,
  ts = "2026-12-10T09:00:00.000Z",
): ReturnType<typeof useConsent> {
  return {
    snapshot: { v: 1, ts, necessary: true, analytics: true, marketing },
    showBanner: false,
    askingAboutMarketing: false,
    preferencesOpen: false,
    openPreferences: vi.fn(),
    closePreferences: vi.fn(),
    acceptAll: vi.fn(),
    rejectAll: vi.fn(),
    saveCustom: vi.fn(),
    dismissBanner: vi.fn(),
  };
}

const flush = () => act(async () => undefined);

describe("MarketingConsentRecordsSync", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    vi.mocked(deleteMarketingConsentRecords).mockClear().mockResolvedValue(undefined);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("revokes once when a signed-in person withdraws Marketing", async () => {
    vi.mocked(useConsent).mockReturnValue(consent(true));
    const view = render(<MarketingConsentRecordsSync signedIn />);
    await flush();
    expect(deleteMarketingConsentRecords).not.toHaveBeenCalled();

    vi.mocked(useConsent).mockReturnValue(consent(false, "2026-12-11T09:00:00.000Z"));
    view.rerender(<MarketingConsentRecordsSync signedIn />);
    await flush();
    view.rerender(<MarketingConsentRecordsSync signedIn />);
    await flush();
    expect(deleteMarketingConsentRecords).toHaveBeenCalledTimes(1);
  });

  it("revokes on sign-in after a withdrawal made while signed out, once per sign-in", async () => {
    vi.mocked(useConsent).mockReturnValue(consent(false));
    const view = render(<MarketingConsentRecordsSync signedIn={false} />);
    await flush();
    expect(deleteMarketingConsentRecords).not.toHaveBeenCalled();

    view.rerender(<MarketingConsentRecordsSync signedIn />);
    await flush();
    expect(deleteMarketingConsentRecords).toHaveBeenCalledTimes(1);

    // Later pages and a second sign-in with the same choice make no further call.
    view.rerender(<MarketingConsentRecordsSync signedIn={false} />);
    view.rerender(<MarketingConsentRecordsSync signedIn />);
    view.unmount();
    render(<MarketingConsentRecordsSync signedIn />);
    await flush();
    expect(deleteMarketingConsentRecords).toHaveBeenCalledTimes(1);
  });

  it("revokes again after a newer Marketing-off choice", async () => {
    vi.mocked(useConsent).mockReturnValue(consent(false));
    const view = render(<MarketingConsentRecordsSync signedIn />);
    await flush();
    vi.mocked(useConsent).mockReturnValue(consent(false, "2026-12-20T09:00:00.000Z"));
    view.rerender(<MarketingConsentRecordsSync signedIn />);
    await flush();
    expect(deleteMarketingConsentRecords).toHaveBeenCalledTimes(2);
  });

  it("never calls while signed out, while Marketing is granted, or before any choice", async () => {
    vi.mocked(useConsent).mockReturnValue(consent(false));
    render(<MarketingConsentRecordsSync signedIn={false} />);
    vi.mocked(useConsent).mockReturnValue(consent(true));
    render(<MarketingConsentRecordsSync signedIn />);
    vi.mocked(useConsent).mockReturnValue({ ...consent(false), snapshot: null });
    render(<MarketingConsentRecordsSync signedIn />);
    await flush();
    expect(deleteMarketingConsentRecords).not.toHaveBeenCalled();
  });

  it("treats a saved yes as not granted when the build does not offer Marketing", async () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "false");
    vi.mocked(useConsent).mockReturnValue(consent(true));
    render(<MarketingConsentRecordsSync signedIn />);
    await flush();
    expect(deleteMarketingConsentRecords).toHaveBeenCalledTimes(1);
  });

  it("tries again later when the call fails", async () => {
    vi.mocked(deleteMarketingConsentRecords).mockRejectedValueOnce(new Error("down"));
    vi.mocked(useConsent).mockReturnValue(consent(false));
    const view = render(<MarketingConsentRecordsSync signedIn />);
    await flush();
    view.unmount();
    render(<MarketingConsentRecordsSync signedIn />);
    await flush();
    expect(deleteMarketingConsentRecords).toHaveBeenCalledTimes(2);
  });
});
