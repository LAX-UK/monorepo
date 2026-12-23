"use client";

import { useDeferredModule } from "@/hooks/use-deferred-module";
import { SortButton } from "@auction/ui/lax/sort-button";
import { type KeyboardEvent, useState } from "react";

const loadSort = () =>
  import("@/components/sections/saleroom/saleroom-catalog-sort").then(
    (module) => module.SaleroomCatalogSort,
  );

/**
 * The sort menu and its list library are fetched once the page has hydrated, not with its first
 * scripts. Until then (as before hydration) the current choice is shown on the kit sort button,
 * which the menu draws too, so nothing moves when it arrives, and which keyboard users can reach.
 * Once fetched, it is drawn at once on later visits within the session. If the fetch failed,
 * pointing at, focusing or pressing the button (click, Enter or Space) fetches it again; if the
 * button had focus, the menu takes focus when it arrives. Pressing the button before the menu has
 * arrived is not lost: the menu opens as soon as it replaces the button. The press is not
 * forgotten if the fetch fails, so the menu opens whenever a retry finally succeeds.
 */
export function LazySaleroomCatalogSort({ sortLabel }: { sortLabel: string }) {
  const loaded = useDeferredModule(loadSort, true);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  if (loaded.status === "ready") return <loaded.value autoFocus={focused} autoOpen={pressed} />;
  const retryIfFailed = () => {
    if (loaded.status === "failed") loaded.retry();
  };
  const press = () => {
    setPressed(true);
    retryIfFailed();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    press();
  };
  return (
    <SortButton
      label={sortLabel}
      onPointerEnter={retryIfFailed}
      onPointerDown={retryIfFailed}
      onClick={press}
      onKeyDown={onKeyDown}
      onFocus={() => {
        setFocused(true);
        retryIfFailed();
      }}
      onBlur={() => setFocused(false)}
    />
  );
}
