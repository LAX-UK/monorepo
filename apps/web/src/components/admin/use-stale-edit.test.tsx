import { useStaleEdit } from "@/components/admin/use-stale-edit";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const T1 = "2026-12-01T10:00:00.000Z";
const T2 = "2026-12-01T10:05:00.000Z";

describe("the version a form saves against", () => {
  beforeEach(() => refresh.mockClear());

  it("is the one the page loaded, and a newer one the page brings is taken quietly", () => {
    const onReloaded = vi.fn();
    const { result, rerender } = renderHook(({ at }) => useStaleEdit(at, onReloaded), {
      initialProps: { at: T1 },
    });
    expect(result.current.expectedUpdatedAt()).toBe(T1);

    rerender({ at: T2 });

    expect(result.current.expectedUpdatedAt()).toBe(T2);
    expect(onReloaded).not.toHaveBeenCalled();
  });

  it("keeps the old version after a refusal, so the next save cannot overwrite unseen changes", () => {
    const { result, rerender } = renderHook(({ at }) => useStaleEdit(at, vi.fn()), {
      initialProps: { at: T1 },
    });
    act(() => result.current.markStale({ currentUpdatedAt: T2 }));

    rerender({ at: T2 });

    expect(result.current.stale).toEqual({ currentUpdatedAt: T2 });
    expect(result.current.expectedUpdatedAt()).toBe(T1);
  });

  it("on Reload asks for a fresh page, then takes the new version and refills the form", () => {
    const onReloaded = vi.fn();
    const { result, rerender } = renderHook(({ at }) => useStaleEdit(at, onReloaded), {
      initialProps: { at: T1 },
    });
    act(() => result.current.markStale({ currentUpdatedAt: T2 }));

    act(() => result.current.reload());
    expect(refresh).toHaveBeenCalledOnce();
    rerender({ at: T2 });

    expect(result.current.expectedUpdatedAt()).toBe(T2);
    expect(result.current.stale).toBeNull();
    expect(onReloaded).toHaveBeenCalledOnce();
  });

  it("on Reload takes the newer version straight away when the page already holds it", () => {
    const onReloaded = vi.fn();
    const { result, rerender } = renderHook(({ at }) => useStaleEdit(at, onReloaded), {
      initialProps: { at: T1 },
    });
    act(() => result.current.markStale({ currentUpdatedAt: T2 }));
    rerender({ at: T2 });

    act(() => result.current.reload());

    expect(refresh).not.toHaveBeenCalled();
    expect(result.current.expectedUpdatedAt()).toBe(T2);
    expect(onReloaded).toHaveBeenCalledOnce();
  });

  it("sends no version where the page loaded none", () => {
    const { result } = renderHook(() => useStaleEdit(undefined, vi.fn()));
    expect(result.current.expectedUpdatedAt()).toBeUndefined();
  });

  describe("when the page brings a newer version with this form's field values", () => {
    const A = { title: "Old" };
    const B = { title: "Changed by someone else" };

    it("page brings a newer token and changed field values -> stale, not adopted", () => {
      const { result, rerender } = renderHook(
        ({ at, defaults }) => useStaleEdit(at, vi.fn(), { defaults, current: () => A }),
        { initialProps: { at: T1, defaults: A } },
      );

      rerender({ at: T2, defaults: B });

      expect(result.current.stale).toEqual({ currentUpdatedAt: T2 });
      expect(result.current.expectedUpdatedAt()).toBe(T1);
    });

    it("page brings a newer token and unchanged field values -> adopted", () => {
      const { result, rerender } = renderHook(
        ({ at, defaults }) => useStaleEdit(at, vi.fn(), { defaults, current: () => A }),
        { initialProps: { at: T1, defaults: A } },
      );

      rerender({ at: T2, defaults: { ...A } });

      expect(result.current.stale).toBeNull();
      expect(result.current.expectedUpdatedAt()).toBe(T2);
    });

    it("takes the newer version when the changed values are what the form itself holds", () => {
      const { result, rerender } = renderHook(
        ({ at, defaults }) => useStaleEdit(at, vi.fn(), { defaults, current: () => B }),
        { initialProps: { at: T1, defaults: A } },
      );

      rerender({ at: T2, defaults: B });

      expect(result.current.stale).toBeNull();
      expect(result.current.expectedUpdatedAt()).toBe(T2);
    });
  });
});
