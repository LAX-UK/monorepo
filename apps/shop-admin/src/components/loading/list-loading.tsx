import { LIST_SCREENS, type ListScreen, type ListScreenId } from "@/lib/list-screens";
import { ListPageSkeleton } from "@auction/staff-ui/server";

/**
 * A LAX Admin list while it loads: the page's real title and description, its summary strip and
 * primary action where it has them, then a table card of the final height with the page's own
 * column headers (`@/lib/list-screens`), so nothing moves when the rows arrive.
 *
 * A server component that takes the kit's skeleton from its `server` entry, which reaches no
 * client module: a list's loading screen must add no JavaScript to the route
 * (docs/design/motion-coverage.md, MC7). It is the fallback of the page's `ListBoundary`. The kit
 * skeleton hides for 150ms and then pulses, both in CSS, so a list that answers at once never flashes it.
 */
export function ListLoading({ screen }: { screen: ListScreenId }) {
  const spec: ListScreen = LIST_SCREENS[screen];
  return (
    <>
      {/* Outside the busy element, so a screen reader announces it. */}
      <output className="sr-only">Loading</output>
      <ListPageSkeleton
        title={spec.title}
        description={spec.description}
        columns={spec.columns}
        action={spec.action === true}
        exportAction={spec.exportAction === true}
        views={spec.views !== false}
        metrics={spec.metrics ?? 0}
        selectable={spec.selectable === true}
        density={spec.density ?? "comfortable"}
      />
    </>
  );
}
