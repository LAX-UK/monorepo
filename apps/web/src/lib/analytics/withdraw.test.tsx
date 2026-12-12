import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsentProvider, useAnalytics, useConsent } from "./consent/context";
import type { ConsentSnapshot } from "./consent/cookie";
import { __resetAnalyticsRegistryForTests } from "./registry";
import { __resetAnalyticsStoppedForTests } from "./withdraw";

const refresh = vi.fn();
const setConsentAction = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/analytics/consent/actions", () => ({ setConsentAction }));

const snap = (analytics: boolean): ConsentSnapshot => ({
  v: 1,
  ts: "2026-11-13T12:00:00.000Z",
  necessary: true,
  analytics,
  marketing: false,
});

type W = Window & { dataLayer?: unknown[]; [k: string]: unknown };
let api: ReturnType<typeof useConsent> & { track: ReturnType<typeof useAnalytics>["track"] };
function Probe() {
  const c = useConsent();
  const { track } = useAnalytics();
  api = { ...c, track };
  return null;
}

const reload = vi.fn();

describe("withdrawing analytics consent", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_GTM_ID", "GTM-TEST123");
    vi.stubEnv("NEXT_PUBLIC_GA4_MEASUREMENT_ID", "G-TEST123");
    __resetAnalyticsRegistryForTests();
    __resetAnalyticsStoppedForTests();
    refresh.mockClear();
    reload.mockClear();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, hostname: "www.example.com", reload },
    });
    Reflect.deleteProperty(window, "dataLayer");
    Reflect.deleteProperty(window, "ga-disable-G-TEST123");
    for (const c of ["_ga", "_ga_TEST123", "_gid", "keep"]) document.cookie = `${c}=1; Path=/`;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    document.cookie = "keep=; Max-Age=0; Path=/";
  });

  it("accepting analytics loads the tag by refreshing the route, without a reload", async () => {
    setConsentAction.mockResolvedValue({ ok: true, snapshot: snap(true) });
    render(
      <ConsentProvider initialSnapshot={null}>
        <Probe />
      </ConsentProvider>,
    );
    await act(async () => {
      await api.acceptAll();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect((window as unknown as W)["ga-disable-G-TEST123"]).toBeUndefined();
  });

  it("withdrawal disables GA, denies consent, clears the cookies and stops pushes", async () => {
    setConsentAction.mockResolvedValue({ ok: true, snapshot: snap(false) });
    render(
      <ConsentProvider initialSnapshot={snap(true)}>
        <Probe />
      </ConsentProvider>,
    );
    const layer = (window as unknown as W).dataLayer as unknown[];
    await act(async () => {
      await api.rejectAll();
    });
    const w = window as unknown as W;
    expect(w["ga-disable-G-TEST123"]).toBe(true);
    const updates = (w.dataLayer as unknown[][]).filter(
      (e) => e[0] === "consent" && e[1] === "update",
    );
    expect(updates.at(-1)?.[2]).toMatchObject({ analytics_storage: "denied" });
    expect(document.cookie).not.toMatch(/_ga|_gid/);
    expect(document.cookie).toContain("keep=1");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();

    const before = layer.length;
    layer.push({ event: "late" });
    api.track({ name: "late_event" });
    expect(layer.length).toBe(before);
  });

  it("does not touch the page when there was no analytics consent to withdraw", async () => {
    setConsentAction.mockResolvedValue({ ok: true, snapshot: snap(false) });
    render(
      <ConsentProvider initialSnapshot={null}>
        <Probe />
      </ConsentProvider>,
    );
    await act(async () => {
      await api.rejectAll();
    });
    expect(reload).not.toHaveBeenCalled();
    expect((window as unknown as W)["ga-disable-G-TEST123"]).toBeUndefined();
  });
});
