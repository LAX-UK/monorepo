// @vitest-environment jsdom
import type { RecordTrail } from "@/server/application/load-record-trail";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { cleanup, render, screen } from "@testing-library/react";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// The kit binds J and K to `navigate` (tested in the kit); here, what this app does with it.
const keys = vi.hoisted(() => ({ navigate: (_href: string) => {}, confirm: vi.fn() }));
vi.mock("@auction/staff-ui", async (importOriginal) => {
  const kit = await importOriginal<typeof import("@auction/staff-ui")>();
  return {
    ...kit,
    confirmDiscardChanges: () => keys.confirm(),
    ListRecordPager: (props: React.ComponentProps<typeof kit.ListRecordPager>) => {
      keys.navigate = props.navigate;
      return <kit.ListRecordPager {...props} />;
    },
  };
});

const { AdminBreadcrumbs } = await import("./admin-breadcrumbs");
const { RecordTrailProvider } = await import("./records/record-trail.client");

afterEach(() => {
  cleanup();
  push.mockReset();
});

const LIST = { label: "Disputes", href: "/disputes?view=open" };

function trail(previousHref: string | null, nextHref: string | null): RecordTrail {
  return {
    list: LIST,
    noun: "order",
    pager: { position: 2, total: 3, previousHref, nextHref, listQuery: "via=disputes&view=open" },
  };
}

function show(value: RecordTrail | null) {
  const crumbs = <AdminBreadcrumbs list={{ label: "Orders", href: "/orders" }} current="A1" />;
  render(
    <StaffTooltipProvider>
      {value ? <RecordTrailProvider trail={value}>{crumbs}</RecordTrailProvider> : crumbs}
    </StaffTooltipProvider>,
  );
}

const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

describe("AdminBreadcrumbs", () => {
  it("leads back to the page's own list outside a record trail", () => {
    show(null);
    expect(href("Orders")).toBe("/orders");
    expect(screen.queryByRole("navigation", { name: "Position in list" })).toBeNull();
  });

  it("leads back to the list the record came from, and pages keeping it", () => {
    show(trail("/orders/o1", "/orders/o3"));
    expect(href("Disputes")).toBe("/disputes?view=open");
    expect(href("Previous order")).toBe("/orders/o1?list=via%3Ddisputes%26view%3Dopen");
    expect(href("Next order")).toBe("/orders/o3?list=via%3Ddisputes%26view%3Dopen");
    expect(document.body.textContent).toContain("2 of 3");
  });

  it("disables the button at an end of the list", () => {
    show(trail(null, "/orders/o3"));
    expect(
      (screen.getByRole("button", { name: "Previous order" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByRole("link", { name: "Next order" })).toBeTruthy();
  });

  it.each([
    ["moves with K and J once nothing unsaved stands in the way", true, 1],
    ["stays put when the person keeps their unsaved changes", false, 0],
  ])("%s", async (_, leave, moves) => {
    keys.confirm.mockResolvedValue(leave);
    show(trail("/orders/o1", "/orders/o3"));
    keys.navigate("/orders/o3");
    await new Promise((resolve) => setTimeout(resolve));
    expect(push).toHaveBeenCalledTimes(moves);
  });
});
