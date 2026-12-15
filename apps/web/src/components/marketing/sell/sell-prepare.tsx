import { MarketingSection } from "@/components/marketing/marketing-section";

type Props = {
  /** What the department asks for, in the department's own words. */
  bullets: readonly string[];
  /** One line on how the desk works. */
  description: string;
};

/** What to prepare: the department's own list, as hairline rows. */
export function SellPrepare({ bullets, description }: Props) {
  return (
    <MarketingSection
      id="department-prepare"
      size="compact"
      heading="What to prepare"
      subtitle={description}
    >
      <ul className="grid gap-x-10 md:grid-cols-2">
        {bullets.map((item) => (
          <li
            key={item}
            className="border-t border-border-hairline py-4 font-body text-base leading-relaxed text-on-surface"
          >
            {item}
          </li>
        ))}
      </ul>
    </MarketingSection>
  );
}
