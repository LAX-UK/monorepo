import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { cn } from "@auction/ui/lib/utils";

export default function DepartmentLoading() {
  return (
    <div aria-busy="true" aria-label="Loading department" className="lax-skeleton">
      <div className={cn(MARKETING_PAGE_SHELL, "flex flex-col items-center gap-4 py-16")}>
        <div className="h-4 w-32 rounded bg-surface-container-high" />
        <div className="h-12 w-64 rounded bg-surface-container-high" />
      </div>
      <div className={cn(MARKETING_PAGE_SHELL, "space-y-6")}>
        <div className="h-10 w-80 max-w-full rounded bg-surface-container-high" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            <div key={index} className="aspect-[4/5] rounded bg-surface-container-high" />
          ))}
        </div>
      </div>
    </div>
  );
}
