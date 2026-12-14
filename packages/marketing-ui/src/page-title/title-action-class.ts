/**
 * Classes for a button or link placed in a title's `actions`, so it reads on every look. Pass them
 * as the `className` of the kit's `ButtonLink`. While a photo is on screen the primary action is
 * white with the cover's ink text and the other is outlined in white; on a plain title or an object cover they keep the
 * kit's own colours. When the photo cannot load the band turns plain and the kit's colours return.
 */

export const TITLE_ACTION_CLASS = {
  primary:
    "group-has-[[data-title-picture=cover]]/title:[--lax-focus:white] group-has-[[data-title-picture=cover]]/title:border-transparent group-has-[[data-title-picture=cover]]/title:bg-white group-has-[[data-title-picture=cover]]/title:text-[#181a1a] group-has-[[data-title-picture=cover]]/title:hover:bg-[#ececec] group-has-[[data-title-picture=cover]]/title:active:bg-[#dddddd]",
  outline:
    "group-has-[[data-title-picture=cover]]/title:[--lax-focus:white] group-has-[[data-title-picture=cover]]/title:border-white/70 group-has-[[data-title-picture=cover]]/title:bg-transparent group-has-[[data-title-picture=cover]]/title:bg-none group-has-[[data-title-picture=cover]]/title:shadow-none group-has-[[data-title-picture=cover]]/title:text-white group-has-[[data-title-picture=cover]]/title:hover:bg-white/15",
} as const;
