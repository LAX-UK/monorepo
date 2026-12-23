import { LIST_SCREENS, type ListScreen, type ListScreenId } from "@/lib/list-screens";
import { ListLoadingSkeleton } from "@auction/staff-ui/server";

/**
 * A LAX Admin list while it loads, the `Suspense` fallback of its page: the page's real title and description, its summary strip and
 * primary action where it has them, then a table card of the final height with the page's own
 * column headers (`@/lib/list-screens`), so nothing moves when the rows arrive.
 *
 * A server component that takes the kit's skeleton from its `server` entry, which reaches no
 * client module: a loading screen must add no JavaScript to the route
 * (docs/design/motion-coverage.md, MC7). The kit skeleton hides for 150ms and then pulses, both in CSS.
 */
export function ListLoading({ screen }: { screen: ListScreenId }) {
  const spec: ListScreen = LIST_SCREENS[screen];
  return (
    <ListLoadingSkeleton
      title={spec.title}
      description={spec.description}
      columns={spec.columns}
      {...(spec.action ? { action: spec.action } : {})}
      {...(spec.controls ? { controls: spec.controls } : {})}
      {...(spec.phoneRow ? { phoneRow: spec.phoneRow } : {})}
      metrics={spec.metrics ?? 0}
      selectable={spec.selectable === true}
      density={spec.density ?? "comfortable"}
    />
  );
}
