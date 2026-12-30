import { BasketAddedPanel } from "@/components/artwork/basket-added-panel.client";
import { createRoot } from "react-dom/client";

const PICTURE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='500'><rect width='400' height='500' fill='%23b9a58a'/><rect x='60' y='70' width='280' height='360' fill='%23e9e2d4'/></svg>";

function Harness() {
  return (
    <div style={{ minHeight: "100vh", padding: 24 }}>
      <p>Artwork page content sits here; the page stays usable beside the panel.</p>
      <BasketAddedPanel
        open
        onOpenChange={() => undefined}
        onClosed={() => undefined}
        item={{
          title: "Harbour at Dusk",
          artistName: "Iris Calder",
          imageUrl: PICTURE,
          editionLine: "Edition 12 of 50",
          priceLabel: "£1,200.00",
          framingName: "Oak frame",
        }}
      />
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<Harness />);
