import { HOME_PAGE_FRAME, HomeSkeleton } from "@/components/sections/home/skeletons/home-skeleton";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

/** Home's route loading screen: the skeleton in the page's own frame, announced once. */
export default function HomeLoading() {
  return (
    <div className={HOME_PAGE_FRAME}>
      <PageSkeleton label="Loading lax bid">
        <HomeSkeleton />
      </PageSkeleton>
    </div>
  );
}
