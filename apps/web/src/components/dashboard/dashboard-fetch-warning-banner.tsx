import { Notice } from "@auction/ui/lax/notice";

type DashboardFetchWarningBannerProps = {
  title: string;
  message: string;
};

/** Non-blocking warning when secondary layout data failed to load. */
export function DashboardFetchWarningBanner({ title, message }: DashboardFetchWarningBannerProps) {
  return (
    <Notice tone="warning" alert aria-live="polite" title={title}>
      {message}
    </Notice>
  );
}
