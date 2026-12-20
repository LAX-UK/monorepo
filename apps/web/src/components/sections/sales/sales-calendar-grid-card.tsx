import { SaleLifecycleBadge } from "@/components/marketing/sale-lifecycle-badge";
import { SaleTypeBadge } from "@/components/marketing/sale-type-badge";
import { SaleCardActions } from "@/components/sections/sales/card/sale-card-actions";
import { SaleCardMedia } from "@/components/sections/sales/card/sale-card-media";
import { SaleCardShell } from "@/components/sections/sales/card/sale-card-shell";
import { SaleCardTitle } from "@/components/sections/sales/card/sale-card-title";
import type { SaleAction } from "@/components/sections/sales/card/types";
import type { CalendarGridCardVM } from "@/components/sections/sales/sales-view-models";
import { MarketingCardReveal } from "@auction/marketing-ui/motion/index";
import { MarkerChip } from "@auction/ui/lax/marker-chip";
import { cn } from "@auction/ui/lib/utils";

type Props = {
  vm: CalendarGridCardVM;
  index?: number;
};

export function SalesCalendarGridCard({ vm, index = 0 }: Props) {
  const isLive = vm.status === "active";

  const actions: SaleAction[] = [];
  if (vm.showRegisterButton) {
    actions.push({
      id: "register",
      label: "Register",
      href: "/register",
      variant: "outline",
      ariaLabel: "Register to bid",
    });
  }
  actions.push({
    id: "lots",
    label: "View lots",
    href: vm.lotsHref,
    variant: "cta",
  });

  const metaLine = [vm.locationLabel?.trim(), vm.itemsLabel].filter(Boolean).join(" · ");

  return (
    <li className="h-full min-w-0">
      <MarketingCardReveal index={index} className="block h-full min-w-0">
        <SaleCardShell className="flex h-full min-h-0 flex-col gap-2 p-3 md:gap-3 md:p-4 lg:gap-3">
          <SaleCardMedia
            href={vm.href}
            coverImageUrl={vm.coverImageUrl}
            coverImageAlt={vm.coverImageAlt}
            status={vm.status}
            deliveryMode={vm.deliveryMode}
            isLive={isLive}
            {...(vm.statePill ? { statePill: vm.statePill } : {})}
            linkMode="area"
            layout="featured"
            imageRoundedClassName="rounded"
            scrimClassName="rounded bg-lax-media-scrim/30"
            sizes="(max-width: 768px) 50vw, (max-width: 1280px) 50vw, 33vw"
            {...(vm.endTimeIso != null ? { endTimeIso: vm.endTimeIso } : {})}
            {...(vm.countdownEndIso != null ? { countdownEndIso: vm.countdownEndIso } : {})}
          />

          <div className="flex min-w-0 flex-1 flex-col gap-1.5 md:gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {isLive ? null : <SaleLifecycleBadge status={vm.status} />}
              <SaleTypeBadge deliveryMode={vm.deliveryMode} />
              <span className="min-w-0 max-w-full break-words font-body text-xs font-normal leading-snug text-on-surface-variant md:border-l md:border-on-surface-variant md:pl-2 md:text-xs">
                {vm.dateLabel}
              </span>
            </div>

            <SaleCardTitle
              href={vm.href}
              title={vm.title}
              className={cn("line-clamp-2 block text-xs sm:text-sm md:text-base md:leading-snug")}
            />

            {metaLine ? (
              <p className="line-clamp-2 min-w-0 max-w-full break-words font-body text-xs leading-snug text-on-surface-variant md:text-xs">
                {metaLine}
              </p>
            ) : null}
            {vm.platformMarker ? <MarkerChip outbound>{vm.platformMarker}</MarkerChip> : null}
          </div>

          <div className="mt-auto hidden w-full md:block">
            <SaleCardActions
              actions={actions}
              className="mt-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-stretch sm:gap-2"
            />
          </div>
        </SaleCardShell>
      </MarketingCardReveal>
    </li>
  );
}
