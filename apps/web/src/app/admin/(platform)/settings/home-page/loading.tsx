import { SectionsPageSkeleton } from "@auction/staff-ui";

export default function Loading() {
  return (
    <SectionsPageSkeleton
      title="Home page"
      description="What the home page shows now, and choices that belong to no sale. Covers, featured lots and pins are set on each sale."
      sections={[
        {
          title: "What the home page shows now",
          description:
            "Built from the same data as the public page. Featured lots and pins are set on each sale's Cover tab.",
          action: true,
          body: "list",
          rows: 12,
        },
        { title: "Selling picture", body: "picker", rows: 1 },
      ]}
    />
  );
}
