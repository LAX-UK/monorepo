import { buildSaleroomHeroStats } from "@/components/sections/saleroom/hero/saleroom-hero-copy";
import type { SaleHeroVM } from "@/components/sections/saleroom/view-models";

type Props = {
  hero: SaleHeroVM;
};

export function SaleroomHeroStatsRow({ hero }: Props) {
  const stats = buildSaleroomHeroStats(hero);
  if (stats.length === 0) return null;

  return (
    <dl className="fade-up-d4 flex flex-wrap gap-8 md:gap-10">
      {stats.map(([label, value, note]) => (
        <div key={label}>
          <dt className="mb-1 font-label text-xs font-medium text-on-surface-variant">{label}</dt>
          <dd className="font-headline text-xl font-semibold text-on-surface">
            {value}
            {note ? (
              <span className="ml-2 font-label text-xs font-medium text-on-surface-variant">
                {note}
              </span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
