import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useLotImagesSave } from "./use-lot-images-save";

const adminUpdateLotResultAction = vi.fn();
const adminUpdateLotMarketingDetailsResultAction = vi.fn();

vi.mock("@/lib/actions/admin", () => ({
  adminUpdateLotResultAction: (...args: unknown[]) => adminUpdateLotResultAction(...args),
  adminUpdateLotMarketingDetailsResultAction: (...args: unknown[]) =>
    adminUpdateLotMarketingDetailsResultAction(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/lib/ui/notify", () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

describe("useLotImagesSave", () => {
  beforeEach(() => {
    adminUpdateLotResultAction.mockReset();
    adminUpdateLotMarketingDetailsResultAction.mockReset();
  });

  it("sends imageAlts even when all alts are empty", async () => {
    adminUpdateLotResultAction.mockResolvedValue({ ok: true });
    adminUpdateLotMarketingDetailsResultAction.mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useLotImagesSave("lot-1"));

    act(() => {
      result.current.save([{ key: "k1", alt: "" }]);
    });

    await waitFor(() => {
      expect(adminUpdateLotMarketingDetailsResultAction).toHaveBeenCalledWith("lot-1", {
        imageAlts: [""],
      });
    });
  });

  it("marks partial success when alt patch fails after images save", async () => {
    adminUpdateLotResultAction.mockResolvedValue({ ok: true });
    adminUpdateLotMarketingDetailsResultAction.mockResolvedValue({
      ok: false,
      error: "nope",
    });
    const { result } = renderHook(() => useLotImagesSave("lot-1"));

    act(() => {
      result.current.save([{ key: "k1", alt: "alt" }]);
    });

    await waitFor(() => {
      expect(result.current.lastResult).toBe("partial");
    });
  });

  describe("saving over a change someone else made", () => {
    const token = "2026-12-01T10:00:00.000Z";

    it("sends the loaded version with the photos", async () => {
      adminUpdateLotResultAction.mockResolvedValue({ ok: true });
      adminUpdateLotMarketingDetailsResultAction.mockResolvedValue({ ok: true });
      const { result } = renderHook(() =>
        useLotImagesSave("lot-1", { expectedUpdatedAt: () => token, markStale: vi.fn() }),
      );

      act(() => {
        result.current.save([{ key: "k1", alt: "" }]);
      });

      await waitFor(() => {
        expect(adminUpdateLotResultAction).toHaveBeenCalledWith("lot-1", {
          images: ["k1"],
          expectedUpdatedAt: token,
        });
      });
      // The alt text follows the photos in a second write, which carries no version.
      await waitFor(() => expect(adminUpdateLotMarketingDetailsResultAction).toHaveBeenCalled());
      expect(adminUpdateLotMarketingDetailsResultAction).toHaveBeenCalledWith("lot-1", {
        imageAlts: [""],
      });
    });

    it("hands a stale_version refusal to the notice, with when, and saves nothing more", async () => {
      adminUpdateLotResultAction.mockResolvedValue({
        ok: false,
        error: "This lot was updated by someone else.",
        status: 409,
        errorCode: "stale_version",
        meta: { code: "stale_version", currentUpdatedAt: "2026-12-01T10:05:00.000Z" },
      });
      const markStale = vi.fn();
      const { result } = renderHook(() =>
        useLotImagesSave("lot-1", { expectedUpdatedAt: () => token, markStale }),
      );

      act(() => {
        result.current.save([{ key: "k1", alt: "a" }]);
      });

      await waitFor(() => {
        expect(markStale).toHaveBeenCalledWith({ currentUpdatedAt: "2026-12-01T10:05:00.000Z" });
      });
      expect(result.current.error).toBeNull();
      expect(adminUpdateLotMarketingDetailsResultAction).not.toHaveBeenCalled();
    });
  });
});
