import { FEATURED_LOTS_FULL } from "@auction/types";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FeatureOnHomeTarget, useFeatureOnHome } from "./use-feature-on-home";

const featureAction = vi.hoisted(() => vi.fn());
const unfeatureAction = vi.hoisted(() => vi.fn());
/** A promise the test settles by hand, to look at the screen while the server is still working. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const toastUndo = vi.hoisted(() => vi.fn());
const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/actions/admin-sale-cover", () => ({
  adminFeatureLotAction: featureAction,
  adminUnfeatureLotAction: unfeatureAction,
}));
vi.mock("@/lib/ui/notify", () => ({ notify }));
vi.mock("@auction/staff-ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@auction/staff-ui")>()),
  toastUndo,
}));

const SALE = { id: "sale_1", title: "Winter Evening", status: "scheduled" as const };

function target(patch: Partial<FeatureOnHomeTarget> = {}): FeatureOnHomeTarget {
  return {
    lotId: "lot_12",
    lotNumber: 12,
    title: "Harbour at First Light",
    photos: 3,
    sale: SALE,
    featuredRank: null,
    saleFeaturedCount: 4,
    ...patch,
  };
}

function setup(canManage = true) {
  return renderHook(() => useFeatureOnHome({ canManage }));
}

async function choose(hook: ReturnType<typeof setup>, lot: FeatureOnHomeTarget): Promise<void> {
  const item = hook.result.current.itemFor(lot);
  await act(async () => {
    item?.onSelect?.();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  featureAction.mockResolvedValue({ ok: true, data: { rank: 5 } });
  unfeatureAction.mockResolvedValue({ ok: true, data: { rank: null } });
});
afterEach(cleanup);

describe("useFeatureOnHome: who is offered it", () => {
  it("offers nothing without the right to change sales", () => {
    const hook = setup(false);
    expect(hook.result.current.itemFor(target())).toBeNull();
  });

  it("offers nothing for a lot in no sale", () => {
    const hook = setup();
    expect(hook.result.current.itemFor(target({ sale: null }))).toBeNull();
    expect(hook.result.current.badgeFor(target({ sale: null, featuredRank: 2 }))).toBeNull();
  });

  it.each(["ended", "cancelled"] as const)("offers nothing once the sale is %s", (status) => {
    const hook = setup();
    const lot = target({ sale: { ...SALE, status }, featuredRank: 2 });
    expect(hook.result.current.itemFor(lot)).toBeNull();
    expect(hook.result.current.badgeFor(lot)).toBeNull();
  });

  it.each(["draft", "scheduled", "active"] as const)("offers it while the sale is %s", (status) => {
    const hook = setup();
    expect(hook.result.current.itemFor(target({ sale: { ...SALE, status } }))?.label).toBe(
      "Feature on home",
    );
  });
});

describe("useFeatureOnHome: the menu item and the badge", () => {
  it("offers Feature on home for a lot that is not featured, with no badge", () => {
    const hook = setup();
    expect(hook.result.current.itemFor(target())).toMatchObject({ label: "Feature on home" });
    expect(hook.result.current.badgeFor(target())).toBeNull();
  });

  it("offers Remove from home and the rank badge for a featured lot", () => {
    const hook = setup();
    const lot = target({ featuredRank: 2 });
    expect(hook.result.current.itemFor(lot)).toMatchObject({ label: "Remove from home" });
    expect(hook.result.current.badgeFor(lot)).toBe("Featured #2");
  });

  it("disables Feature on home at 12 with the Cover tab's sentence, still reachable", () => {
    const hook = setup();
    const item = hook.result.current.itemFor(target({ saleFeaturedCount: 12 }));
    expect(item).toMatchObject({ label: "Feature on home", disabledReason: FEATURED_LOTS_FULL });
    expect(FEATURED_LOTS_FULL).toBe("12 is the most. Remove one to add another.");
    expect(item).not.toHaveProperty("disabled");
  });

  it("still lets a featured lot be removed when the sale is full", () => {
    const hook = setup();
    const item = hook.result.current.itemFor(target({ saleFeaturedCount: 12, featuredRank: 12 }));
    expect(item).toMatchObject({ label: "Remove from home" });
    expect(item).not.toHaveProperty("disabledReason");
  });
});

describe("useFeatureOnHome: featuring", () => {
  it("shows the badge at once, then confirms with a 10 second Undo toast naming the place", async () => {
    const server = deferred<unknown>();
    featureAction.mockReturnValue(server.promise);
    const hook = setup();
    const lot = target();
    await choose(hook, lot);

    // Before the server answers: the badge is up and the item is busy.
    expect(hook.result.current.badgeFor(lot)).toBe("Featured #5");
    expect(hook.result.current.itemFor(lot)).toMatchObject({
      label: "Remove from home",
      disabled: true,
    });
    expect(featureAction).toHaveBeenCalledWith("sale_1", "lot_12");

    await act(async () => server.resolve({ ok: true, data: { rank: 5 } }));
    expect(toastUndo).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Lot 12 featured in Winter Evening (#5)" }),
    );
    expect(router.refresh).toHaveBeenCalled();
  });

  it("adds why the lot will not show yet when it has no photo", async () => {
    const hook = setup();
    await choose(hook, target({ photos: 0 }));
    expect(toastUndo).toHaveBeenCalledWith(
      expect.objectContaining({
        title:
          "Lot 12 featured in Winter Evening (#5). It will not show on the home page until it has a photo.",
      }),
    );
  });

  it("names a lot with no number by its title", async () => {
    const hook = setup();
    await choose(hook, target({ lotNumber: null }));
    expect(toastUndo).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Harbour at First Light featured in Winter Evening (#5)" }),
    );
  });

  it("undoes by removing the lot, and says so without offering Undo again", async () => {
    const hook = setup();
    await choose(hook, target());
    const { onUndo } = toastUndo.mock.calls[0]?.[0] as { onUndo: () => void };
    await act(async () => onUndo());
    expect(unfeatureAction).toHaveBeenCalledWith("sale_1", "lot_12");
    expect(notify.success).toHaveBeenCalledWith(
      "Lot 12 removed from Winter Evening's featured lots",
    );
    expect(toastUndo).toHaveBeenCalledTimes(1);
  });

  it("keeps the badge after saving until the page has read the sale again", async () => {
    const hook = setup();
    const lot = target();
    await choose(hook, lot);
    await waitFor(() => expect(hook.result.current.badgeFor(lot)).toBeNull());
  });
});

describe("useFeatureOnHome: a change made while the page is still catching up", () => {
  it("keeps a newer change when the refresh of an older one ends", async () => {
    const refresh = deferred<void>();
    router.refresh.mockReturnValueOnce(refresh.promise);
    const hook = setup();
    const lot = target();
    await choose(hook, lot);
    expect(hook.result.current.badgeFor(lot)).toBe("Featured #5");

    // Undo before the page has re-read the sale.
    const unfeature = deferred<unknown>();
    unfeatureAction.mockReturnValue(unfeature.promise);
    const { onUndo } = toastUndo.mock.calls[0]?.[0] as { onUndo: () => void };
    await act(async () => onUndo());
    expect(hook.result.current.badgeFor(lot)).toBeNull();

    await act(async () => refresh.resolve());
    expect(hook.result.current.badgeFor(lot)).toBeNull();
    expect(hook.result.current.itemFor(lot)).toMatchObject({
      label: "Feature on home",
      disabled: true,
    });

    await act(async () => unfeature.resolve({ ok: true, data: { rank: null } }));
    await waitFor(() => expect(hook.result.current.itemFor(lot)).not.toHaveProperty("disabled"));
    expect(hook.result.current.badgeFor(lot)).toBeNull();
  });

  it("clears a saved change that an Undo refused to replace, once the page has caught up", async () => {
    const refresh = deferred<void>();
    router.refresh.mockReturnValueOnce(refresh.promise);
    const hook = setup();
    await choose(hook, target());

    // Undo while the refresh is pending; the removal is still in flight when the refresh ends.
    const unfeature = deferred<unknown>();
    unfeatureAction.mockReturnValue(unfeature.promise);
    const { onUndo } = toastUndo.mock.calls[0]?.[0] as { onUndo: () => void };
    await act(async () => onUndo());
    await act(async () => refresh.resolve());

    // The removal fails, so the lot is featured, as the refreshed page now says.
    await act(async () =>
      unfeature.resolve({
        ok: false,
        error: "changed",
        errorCode: "featured_lots_changed",
        status: 409,
      }),
    );
    const fresh = target({ featuredRank: 11, saleFeaturedCount: 11 });
    // A leftover overlay would add one to the sale's count and fill it at 12.
    const other = target({ lotId: "lot_13", lotNumber: 13, saleFeaturedCount: 11 });
    await waitFor(() =>
      expect(hook.result.current.itemFor(other)).not.toHaveProperty("disabledReason"),
    );
    expect(hook.result.current.badgeFor(fresh)).toBe("Featured #11");
    expect(hook.result.current.itemFor(fresh)).toMatchObject({ label: "Remove from home" });
    expect(hook.result.current.itemFor(fresh)).not.toHaveProperty("disabled");
  });

  it("numbers an Undo from the page as it is now", async () => {
    const hook = setup();
    await choose(hook, target({ featuredRank: 2, saleFeaturedCount: 4 }));
    const { onUndo } = toastUndo.mock.calls[0]?.[0] as { onUndo: () => void };
    // The page re-read the sale: the lot is off the list and the sale features 5 others.
    const fresh = target({ featuredRank: null, saleFeaturedCount: 5 });
    hook.result.current.itemFor(fresh);
    const refeature = deferred<unknown>();
    featureAction.mockReturnValue(refeature.promise);
    await act(async () => onUndo());
    expect(hook.result.current.badgeFor(fresh)).toBe("Featured #6");
    await act(async () => refeature.resolve({ ok: true, data: { rank: 6 } }));
  });
});

describe("useFeatureOnHome: removing", () => {
  it("removes the badge at once and confirms with Undo", async () => {
    const server = deferred<unknown>();
    unfeatureAction.mockReturnValue(server.promise);
    const hook = setup();
    const lot = target({ featuredRank: 2 });
    await choose(hook, lot);
    expect(hook.result.current.badgeFor(lot)).toBeNull();
    expect(hook.result.current.itemFor(lot)).toMatchObject({ label: "Feature on home" });
    await act(async () => server.resolve({ ok: true, data: { rank: null } }));
    expect(toastUndo).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Lot 12 removed from Winter Evening's featured lots" }),
    );
  });

  it("undoes by featuring the lot again", async () => {
    const hook = setup();
    await choose(hook, target({ featuredRank: 2 }));
    const { onUndo } = toastUndo.mock.calls[0]?.[0] as { onUndo: () => void };
    await act(async () => onUndo());
    expect(featureAction).toHaveBeenCalledWith("sale_1", "lot_12");
    expect(notify.success).toHaveBeenCalledWith("Lot 12 featured in Winter Evening (#5)");
  });
});

describe("useFeatureOnHome: refusals put the badge back", () => {
  const refused = (error: string, errorCode: string, status: number) => ({
    ok: false,
    error,
    errorCode,
    status,
  });

  it("when the cap was reached meanwhile", async () => {
    featureAction.mockResolvedValue(refused(FEATURED_LOTS_FULL, "featured_lots_invalid", 422));
    const hook = setup();
    const lot = target();
    await choose(hook, lot);
    expect(hook.result.current.badgeFor(lot)).toBeNull();
    expect(notify.error).toHaveBeenCalledWith(
      "Lot 12 was not featured: 12 is the most. Remove one to add another.",
      {},
    );
    expect(toastUndo).not.toHaveBeenCalled();
  });

  it("when the list changed elsewhere, with a Reload action", async () => {
    featureAction.mockResolvedValue(refused("changed", "featured_lots_changed", 409));
    const hook = setup();
    const lot = target();
    await choose(hook, lot);
    expect(hook.result.current.badgeFor(lot)).toBeNull();
    const [title, options] = notify.error.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(title).toBe(
      "Lot 12 was not featured: the featured lots changed while you were saving. Try again.",
    );
    expect(options.action.label).toBe("Reload");
    options.action.onClick();
    expect(router.refresh).toHaveBeenCalled();
  });

  it("when the lot moved to another sale", async () => {
    featureAction.mockResolvedValue(refused("not in sale", "lot_not_in_sale", 422));
    const hook = setup();
    await choose(hook, target());
    expect(notify.error.mock.calls[0]?.[0]).toBe(
      "Lot 12 was not featured: it is no longer in Winter Evening.",
    );
    expect(notify.error.mock.calls[0]?.[1]).not.toHaveProperty("action");
  });

  it("keeps any other refusal in lowercase after the colon, with no Reload", async () => {
    featureAction.mockResolvedValue(refused("Something went wrong.", "internal", 500));
    const hook = setup();
    await choose(hook, target());
    expect(notify.error).toHaveBeenCalledWith("Lot 12 was not featured: something went wrong.", {});
  });

  it("when the role lost the right mid-session", async () => {
    featureAction.mockResolvedValue({ ok: false, error: "Forbidden", status: 403 });
    const hook = setup();
    const lot = target();
    await choose(hook, lot);
    expect(hook.result.current.badgeFor(lot)).toBeNull();
    expect(notify.error).toHaveBeenCalledWith("Your role can't change featured lots.");
  });

  it("when a removal is refused, the badge comes back", async () => {
    unfeatureAction.mockResolvedValue(refused("changed", "featured_lots_changed", 409));
    const hook = setup();
    const lot = target({ featuredRank: 3 });
    await choose(hook, lot);
    expect(hook.result.current.badgeFor(lot)).toBe("Featured #3");
    expect(notify.error.mock.calls[0]?.[0]).toBe(
      "Lot 12 was not removed: the featured lots changed while you were saving. Try again.",
    );
  });
});

describe("useFeatureOnHome: a second lot in the same sale", () => {
  it("counts a lot being featured toward the 12 for the others", async () => {
    const server = deferred<unknown>();
    featureAction.mockReturnValue(server.promise);
    const hook = setup();
    await choose(hook, target({ saleFeaturedCount: 11 }));
    const other = target({ lotId: "lot_13", lotNumber: 13, saleFeaturedCount: 11 });
    expect(hook.result.current.itemFor(other)).toMatchObject({
      disabledReason: FEATURED_LOTS_FULL,
    });
    await act(async () => server.resolve({ ok: true, data: { rank: 12 } }));
  });
});
