import { StaleEditNotice } from "@/components/admin/stale-edit-notice";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const NOW = new Date("2026-12-01T10:10:00.000Z");

describe("the stale edit notice", () => {
  it("says the lot was updated, when, and offers a Reload", () => {
    const onReload = vi.fn();
    render(
      <StaleEditNotice
        record="lot"
        currentUpdatedAt="2026-12-01T10:05:00.000Z"
        onReload={onReload}
        now={NOW}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("This lot was updated");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This lot was saved 5m ago since you opened it",
    );
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(onReload).toHaveBeenCalledOnce();
  });

  it("names the sale, and an older change by its date", () => {
    render(
      <StaleEditNotice
        record="sale"
        currentUpdatedAt="2026-10-01T10:00:00.000Z"
        onReload={() => {}}
        now={NOW}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("This sale was updated");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /This sale was saved on .* since you opened it/,
    );
  });

  it("still reads whole when the API did not say when", () => {
    render(<StaleEditNotice record="sale" onReload={() => {}} />);

    expect(screen.getByRole("alert")).toHaveTextContent("This sale was saved since you opened it");
  });
});
