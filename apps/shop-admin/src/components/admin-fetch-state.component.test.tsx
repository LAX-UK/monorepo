// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { AdminFailedPage, AdminFetchState } = await import("./admin-fetch-state");

afterEach(cleanup);

describe("AdminFetchState", () => {
  it("forbidden is the kit's access-denied state, naming the page", () => {
    render(<AdminFetchState status="forbidden" title="Orders" />);
    expect(screen.getByText("You don’t have access to Orders")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Your role cannot open this page");
  });

  it("failed uses the kit's load-failed wording and offers Try again", () => {
    render(<AdminFetchState status="failed" title="Orders" />);
    expect(screen.getByText("Orders could not load")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("This page did not load");
  });

  it("a failed page without a label says 'This page could not load'", () => {
    render(<AdminFetchState status="failed" />);
    expect(screen.getByText("This page could not load")).toBeTruthy();
  });

  it("AdminFailedPage keeps the heading above the state", () => {
    render(<AdminFailedPage title="Fulfilment" status="forbidden" />);
    expect(screen.getByRole("heading", { level: 1, name: "Fulfilment" })).toBeTruthy();
    expect(screen.getByText("You don’t have access to Fulfilment")).toBeTruthy();
  });
});
