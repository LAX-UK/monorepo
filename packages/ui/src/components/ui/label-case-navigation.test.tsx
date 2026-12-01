import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { FilterChip } from "../../lax/filter-chip.js";
import { AdminShell } from "../../shell/admin-shell.js";
import { axeViolations } from "../../test/axe.js";
import { elementsWithCapsStyle } from "../../test/label-case.js";
import { AlphabetJumpBar } from "./alphabet-jump-bar.js";
import { FilterRow } from "./filter-row.js";
import { InsetGroup } from "./inset-group.js";
import { SectionNav } from "./section-nav.js";
import { SectionTabs } from "./section-tabs.js";
import { SectionToc } from "./section-toc.js";
import { TocNav } from "./toc-nav.js";

const TABS = [
  { id: "profile", label: "Profile", href: "/profile" },
  { id: "members", label: "Members", href: "/members" },
];

/** The navigation and filter family: tabs, tables of contents, jump bars, chips and groups. */
const FAMILY: ReadonlyArray<[string, () => ReactElement]> = [
  [
    "SectionTabs underline",
    () => <SectionTabs ariaLabel="Organisation" active="profile" items={TABS} />,
  ],
  [
    "SectionTabs pill",
    () => <SectionTabs ariaLabel="Organisation" variant="pill" active="profile" items={TABS} />,
  ],
  ["SectionToc", () => <SectionToc ariaLabel="Sections" active="profile" items={TABS} />],
  ["SectionNav", () => <SectionNav items={[{ href: "/a", label: "Overview", active: true }]} />],
  ["TocNav", () => <TocNav items={[{ id: "bidding", label: "Bidding" }]} />],
  ["AlphabetJumpBar", () => <AlphabetJumpBar basePath="/artists" active="B" />],
  [
    "FilterRow link",
    () => (
      <FilterRow
        mode="link"
        label="Status"
        items={[{ id: "all", label: "All", href: "/", active: true, badge: 3 }]}
      />
    ),
  ],
  [
    "FilterRow toggle",
    () => (
      <FilterRow
        mode="toggle"
        label="Medium"
        items={[{ id: "p", label: "Prints", selected: true }]}
      />
    ),
  ],
  ["FilterChip", () => <FilterChip selected>Sculpture</FilterChip>],
  [
    "InsetGroup",
    () => (
      <InsetGroup label="Account" footer="Changes save straight away.">
        <p>Row</p>
      </InsetGroup>
    ),
  ],
  [
    "AdminShell",
    () => (
      <AdminShell
        productName="LAX Admin"
        pathname="/lots"
        account={<span>Sam</span>}
        navGroups={[{ title: "Catalogue", items: [{ href: "/lots", label: "Lots" }] }]}
      >
        <p>Content</p>
      </AdminShell>
    ),
  ],
];

describe("navigation and filter labels (TCM-14, CSW-108)", () => {
  it.each(FAMILY)(
    "%s sets its words as written, with no capitals or wide tracking",
    (_, renderUi) => {
      const { container } = render(renderUi());
      expect(elementsWithCapsStyle(container)).toEqual([]);
    },
  );

  it.each(FAMILY)("%s has no axe violations", async (_, renderUi) => {
    const { container } = render(renderUi());
    expect(await axeViolations(container)).toEqual([]);
  });

  it("FilterRow link chips space the count badge from the label, now tracking no longer does", () => {
    const { getByRole } = render(
      <FilterRow
        mode="link"
        label="Status"
        items={[{ id: "all", label: "All", href: "/", active: true, badge: 3 }]}
      />,
    );
    const chip = getByRole("link", { name: /All/ });
    expect(chip.className.split(/\s+/)).toContain("gap-2");
    expect(chip.children).toHaveLength(2);
  });
});
