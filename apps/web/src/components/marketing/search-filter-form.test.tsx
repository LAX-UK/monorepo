import { SearchFilterForm } from "@/components/marketing/search-filter-form";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const push = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/analytics/events", () => ({ trackSearch: vi.fn() }));

beforeAll(async () => {
  await import("@/components/marketing/search-filter-form.validation");
}, 30_000);

afterEach(() => {
  cleanup();
  push.mockClear();
});

describe("SearchFilterForm", () => {
  it("explains a too-long search under the field only, and focuses the field", async () => {
    render(<SearchFilterForm initialQ={"a".repeat(201)} sort="endingAsc" />);
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    const input = screen.getByLabelText(/Keywords/);
    await waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.queryByText("There is a problem")).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(push).not.toHaveBeenCalled();
  });

  it("searches with the trimmed keywords", async () => {
    render(<SearchFilterForm initialQ="  vase " sort="endingAsc" />);
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(push.mock.calls[0]?.[0]).toContain("q=vase");
  });
});
