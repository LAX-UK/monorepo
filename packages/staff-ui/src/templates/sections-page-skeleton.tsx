import type { ComponentProps } from "react";
import { SectionSkeleton } from "../display/states.js";
import { PageHeader } from "../shell/page-header.js";

/**
 * One card on a page of stacked sections, as it is drawn while it loads. It takes
 * `SectionSkeleton`'s own props (`title`, `rows`, `body`, `description`, `action`, `status`,
 * `footer`, `footnote`, `variant`), so a card is described the same way here and on its own.
 */
export type SectionsPageSkeletonSection = Omit<ComponentProps<typeof SectionSkeleton>, "className">;

/**
 * A page made of stacked section cards while it loads: the real title and description, then one
 * `SectionSkeleton` per card in the page's own column, so the cards match the page's and nothing
 * moves when the content arrives. For route `loading` files of pages that are not a list, a
 * record or a single form.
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
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholder sections have no identity
          <SectionSkeleton key={index} {...section} />
        ))}
      </div>
    </div>
  );
}
