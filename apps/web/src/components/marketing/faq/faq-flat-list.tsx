import type { FaqGroup, FaqItem } from "@/components/marketing/faq/faq-data";
import { InfoSection } from "@/components/marketing/info/info-section";

function FaqEntry({ item }: { item: FaqItem }) {
  return (
    <section aria-labelledby={`faq-${item.id}`} className="flex flex-col gap-2">
      <h3
        id={`faq-${item.id}`}
        className="font-headline text-xl font-medium leading-snug tracking-tight text-on-surface"
      >
        {item.title}
      </h3>
      {item.bodyNode ? <div>{item.bodyNode}</div> : <p>{item.body}</p>}
    </section>
  );
}

/** The questions, group by group, each group a titled section the page's jump links point to. */
export function FaqFlatList({ groups }: { groups: readonly FaqGroup[] }) {
  return (
    <div className="flex flex-col gap-12">
      {groups.map((group) => (
        <InfoSection key={group.id} id={`faq-group-${group.id}`} title={group.title}>
          <div className="flex flex-col gap-8">
            {group.items.map((item) => (
              <FaqEntry key={item.id} item={item} />
            ))}
          </div>
        </InfoSection>
      ))}
    </div>
  );
}
