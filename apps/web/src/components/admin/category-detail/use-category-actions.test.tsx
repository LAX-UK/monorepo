import {
  categoryUsageSummary,
  useCategoryActions,
} from "@/components/admin/category-detail/use-category-actions";
import type { AdminCategory } from "@auction/types";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const archiveAction = vi.hoisted(() => vi.fn());
const updateAction = vi.hoisted(() => vi.fn());
const notifyError = vi.hoisted(() => vi.fn());
const deleteAction = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));
vi.mock("@/lib/actions/admin", () => ({
  adminArchiveCategoryResultAction: (...args: unknown[]) => archiveAction(...args),
  adminDeleteCategoryResultAction: (...args: unknown[]) => deleteAction(...args),
  adminUpdateCategoryResultAction: (...args: unknown[]) => updateAction(...args),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: notifyError } }));
vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));

const base: AdminCategory = {
  id: "c1",
  name: "Paintings",
  slug: "paintings",
  description: null,
  archived: false,
  sortOrder: 0,
  parentId: null,
  heroImageKey: null,
  createdAt: new Date("2024-01-01T00:00:00.000Z"),
  updatedAt: new Date("2024-01-01T00:00:00.000Z"),
  usage: { lots: 0, sales: 0, submissions: 0, interests: 0, total: 0 },
};

describe("categoryUsageSummary", () => {
  it("names what still uses the category, in words", () => {
    expect(
      categoryUsageSummary({ lots: 3, sales: 1, submissions: 2, interests: 0, total: 6 }),
    ).toBe("3 lots, 1 sale and 2 submissions");
    expect(
      categoryUsageSummary({ lots: 0, sales: 0, submissions: 0, interests: 2, total: 2 }),
    ).toBe("2 buyer interests");
  });
});

function Harness({ category = base }: { category?: AdminCategory }) {
  const actions = useCategoryActions(category);
  return (
    <>
      {actions.notice}
      {actions.dialogs}
      {actions.items.map((item) => (
        <button key={item.id} type="button" onClick={() => item.onSelect?.()}>
          {item.label}
        </button>
      ))}
    </>
  );
}

describe("useCategoryActions", () => {
  beforeEach(() => {
    for (const fn of [archiveAction, updateAction, deleteAction, notifyError, refresh, push])
      fn.mockReset();
  });

  it("keeps a failed archive on the page, with Try again, and no toast", async () => {
    archiveAction.mockResolvedValue({
      ok: false,
      error: "Only an administrator can archive this.",
    });
    render(<Harness />);
    await act(async () => {
      screen.getByRole("button", { name: "Archive category" }).click();
    });
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Paintings was not archived");
    expect(notice).toHaveTextContent("Only an administrator can archive this.");
    expect(notifyError).not.toHaveBeenCalled();

    archiveAction.mockResolvedValue({ ok: true });
    await act(async () => {
      screen.getByRole("button", { name: "Try again" }).click();
    });
    await waitFor(() => expect(archiveAction).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps a failed restore on the page", async () => {
    updateAction.mockResolvedValue({ ok: false, error: "This category no longer exists." });
    render(<Harness category={{ ...base, archived: true }} />);
    await act(async () => {
      screen.getByRole("button", { name: "Restore category" }).click();
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Paintings was not restored");
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("opens Confirm it's you when the API wants a fresh sign-in to delete", async () => {
    deleteAction.mockResolvedValue({
      ok: false,
      error: "Sign in again to continue.",
      errorCode: "step_up_required",
      status: 403,
    });
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Delete category" }));
    const ask = await screen.findByRole("dialog", { name: "Delete Paintings?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Delete category" }));
    await screen.findByRole("dialog", { name: "Confirm it’s you" });
    expect(deleteAction).toHaveBeenCalledWith("c1");
    expect(screen.queryByText("Sign in again to continue.")).toBeNull();
    expect(notifyError).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("offers archive and an enabled delete for an unused category", () => {
    const { result } = renderHook(() => useCategoryActions(base));
    const ids = result.current.items.map((item) => item.id);
    expect(ids).toEqual(["archive", "delete"]);
    expect(result.current.items[1]?.disabledReason).toBeUndefined();
    expect(result.current.items[1]?.tone).toBe("danger");
  });

  it("explains why a category in use cannot be deleted", () => {
    const { result } = renderHook(() =>
      useCategoryActions({
        ...base,
        usage: { lots: 1, sales: 0, submissions: 0, interests: 2, total: 3 },
      }),
    );
    expect(result.current.items[1]?.disabledReason).toBe(
      "Still used by 1 lot and 2 buyer interests. Archive it instead.",
    );
  });

  it("offers restore, not archive, for an archived category", () => {
    const { result } = renderHook(() => useCategoryActions({ ...base, archived: true }));
    expect(result.current.items.map((item) => item.id)).toEqual(["restore", "delete"]);
  });
});
