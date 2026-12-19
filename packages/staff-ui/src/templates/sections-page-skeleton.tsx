import { SectionSkeleton } from "../display/states.js";
import { PageHeader } from "../shell/page-header.js";

/** One card on a page of stacked sections, as it is drawn while it loads. */
export type SectionsPageSkeletonSection = {
  /** The card's real title, when it is static; a placeholder bar when left out. */
  title?: string;
  /** How many rows the card holds; 3 when left out. */
  rows?: number;
  /**
   * What the card holds: table rows (`rows`, the default), picture-and-text rows (`list`) or
   * label-and-value rows (`form`).
   */
  body?: "rows" | "list" | "form";
  /** Whether the real card has a description line under its title. */
  description?: boolean;
};

const SECTION_BODY = { rows: "table", list: "list", form: "facts" } as const;

/**
 * A page made of stacked section cards while it loads: the real title and description, then one
 * `SectionSkeleton` per card in the page's own column, so the cards match `Section` exactly and
 * nothing moves when the content arrives. For route `loading` files of pages that are not a
 * list, a record or a single form.
 */
export function SectionsPageSkeleton({
  title,
  description,
  sections,
}: {
  title: string;
  description?: string;
  sections: readonly SectionsPageSkeletonSection[];
}) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <PageHeader title={title} {...(description ? { description } : {})} />
      <div className="flex w-full max-w-[1040px] flex-col gap-6">
        {sections.map((section, index) => (
          <SectionSkeleton
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder sections have no identity
            key={index}
            rows={section.rows ?? 3}
            body={SECTION_BODY[section.body ?? "rows"]}
            description={section.description ?? false}
            {...(section.title ? { title: section.title } : {})}
          />
        ))}
      </div>
    </div>
  );
}
