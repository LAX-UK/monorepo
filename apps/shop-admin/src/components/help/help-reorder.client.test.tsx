// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const reorderHelpArticles = vi.fn();
const reorderHelpCategories = vi.fn();
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() });

vi.mock("@/server/application/admin-help-actions.server", () => ({
  deleteHelpArticle: vi.fn(),
  deleteHelpCategory: vi.fn(),
  reorderHelpArticles,
  reorderHelpCategories,
  setHelpArticlePublication: vi.fn(),
  setHelpCategoryPublication: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/help",
}));
vi.mock("sonner", () => ({ toast, Toaster: () => null }));

const { useHelpReorder } = await import("./help-confirm-dialogs.client");

/** The list's use of the hook: the notice slot above the rows, and a move button. */
function Rows({ categoryId }: { categoryId?: string }) {
  const reorder = useHelpReorder({ ids: ["a", "b"], ...(categoryId ? { categoryId } : {}) });
  return (
    <>
      {reorder.error}
      <button type="button" onClick={() => void reorder.move("b", "up")}>
        Move up
      </button>
      {reorder.stepUpDialog}
    </>
  );
}

describe("moving a Help centre row", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("keeps a refused move on the page as a notice, not a toast (STF-65)", async () => {
    reorderHelpCategories.mockResolvedValue({
      ok: false,
      kind: "conflict",
      message: "The order changed. Reload and try again.",
    });
    render(<Rows />);
    fireEvent.click(screen.getByRole("button", { name: "Move up" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The order changed. Reload and try again.",
    );
    expect(reorderHelpCategories).toHaveBeenCalledWith(
      expect.objectContaining({ ids: ["b", "a"] }),
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("opens Confirm it's you when a move needs a recent sign-in (STF-65)", async () => {
    reorderHelpArticles.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Sign in again to continue.",
    });
    render(<Rows categoryId="c-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Move up" }));

    expect(await screen.findByRole("dialog", { name: "Confirm it’s you" })).toHaveTextContent(
      "To reorder these questions, sign in again.",
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("sends each move with its own key, so a refused move never blocks the next", async () => {
    reorderHelpCategories.mockResolvedValue({ ok: false, kind: "failed", message: "Busy" });
    render(<Rows />);
    fireEvent.click(screen.getByRole("button", { name: "Move up" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Move up" }));
    await vi.waitFor(() => expect(reorderHelpCategories).toHaveBeenCalledTimes(2));

    const [first, second] = reorderHelpCategories.mock.calls.map(([input]) => input.idempotencyKey);
    expect(first).not.toBe(second);
  });
});
