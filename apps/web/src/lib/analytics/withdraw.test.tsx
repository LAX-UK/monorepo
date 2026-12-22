import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsentProvider, useAnalytics, useConsent } from "./consent/context";
import type { ConsentSnapshot } from "./consent/cookie";
import { __resetAnalyticsRegistryForTests } from "./registry";

const refresh = vi.fn();
const setConsentAction = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/analytics/consent/actions", () => ({ setConsentAction }));

const snap = (analytics: boolean, marketing = false): ConsentSnapshot => ({
  v: 1,
  ts: "2026-11-13T12:00:00.000Z",
  necessary: true,
  analytics,
  marketing,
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
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    vi.stubEnv("NEXT_PUBLIC_GA4_MEASUREMENT_ID", "G-TEST123");
    __resetAnalyticsRegistryForTests();
    refresh.mockClear();
    reload.mockClear();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, hostname: "www.example.com", reload },
    });
    Reflect.deleteProperty(window, "dataLayer");
    Reflect.deleteProperty(window, "ga-disable-G-TEST123");
    for (const c of ["_ga", "_ga_TEST123", "_gid", "_fbp", "_fbc", "_gcl_au", "_gcl_aw", "keep"]) {
      document.cookie = `${c}=1; Path=/`;
    }
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    for (const c of ["_ga", "_ga_TEST123", "_gid", "_fbp", "_fbc", "_gcl_au", "_gcl_aw", "keep"]) {
      document.cookie = `${c}=; Max-Age=0; Path=/`;
    }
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
    // Analytics was the only thing withdrawn, so the advertising cookies are left alone.
    expect(document.cookie).toContain("_fbp=1");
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

  describe("withdrawing each choice after the tag loaded", () => {
    const mount = (initial: ConsentSnapshot) =>
      render(
        <ConsentProvider initialSnapshot={initial}>
          <Probe />
        </ConsentProvider>,
      );

    it("marketing off, analytics still on: clears the advertising cookies and reloads", async () => {
      setConsentAction.mockResolvedValue({ ok: true, snapshot: snap(true, false) });
      mount(snap(true, true));
      await act(async () => {
        await api.saveCustom({ analytics: true, marketing: false });
      });
      for (const name of ["_fbp", "_fbc", "_gcl_au", "_gcl_aw"]) {
        expect(document.cookie).not.toContain(`${name}=`);
      }
      expect(document.cookie).toContain("_ga=1");
      expect(document.cookie).toContain("keep=1");
      expect(reload).toHaveBeenCalledTimes(1);
      expect(refresh).not.toHaveBeenCalled();
    });

    it("analytics off, marketing still on: clears the GA cookies, keeps the advertising ones, reloads", async () => {
      setConsentAction.mockResolvedValue({ ok: true, snapshot: snap(false, true) });
      mount(snap(true, true));
      await act(async () => {
        await api.saveCustom({ analytics: false, marketing: true });
      });
      expect(document.cookie).not.toMatch(/_ga|_gid/);
      expect(document.cookie).toContain("_fbp=1");
      expect(document.cookie).toContain("_gcl_au=1");
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it("marketing only, then marketing off: reloads and clears the advertising cookies", async () => {
      setConsentAction.mockResolvedValue({ ok: true, snapshot: snap(false, false) });
      mount(snap(false, true));
      await act(async () => {
        await api.rejectAll();
      });
      expect(document.cookie).not.toMatch(/_fbp|_fbc|_gcl_/);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it("turning a choice on, or leaving both as they were, does not reload", async () => {
      setConsentAction.mockResolvedValue({ ok: true, snapshot: snap(true, true) });
      mount(snap(true, false));
      await act(async () => {
        await api.saveCustom({ analytics: true, marketing: true });
      });
      expect(reload).not.toHaveBeenCalled();
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(document.cookie).toContain("_fbp=1");
    });
  });
});
