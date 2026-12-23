Screenshots for "Bid admin: feature a lot on the home page from the lots list, sale and lot page".

Taken on a local stack (seeded local database, signed in as the seeded local admin). Sale "Winter Evening" holds 14 lots.

- lots-list-menu: lots list, 3 lots featured, menu open on a lot that is not featured
- lots-list-menu-featured: the same list, menu open on a featured lot (Remove from home)
- sale-lots-tab: the sale's Lots tab, badge and menu
- lot-page: lot page header badge beside the status, and the overflow menu item
- full: 12 of 14 lots featured; Feature on home is disabled with the reason
- feature-toast: the real change, with the badge shown and the Undo toast
- conflict: the action answered with the API's 409 (featured_lots_changed); the badge is put back and the toast offers Reload

Sizes: 1440 light and dark, 375 light. The lots list menu and the sale Lots tab also have 375 dark.

At 375 the sale Lots tab shows "Featured #n" as a muted segment on the line under the title ("Carolina Price · Featured #3"), as the lots list does.
