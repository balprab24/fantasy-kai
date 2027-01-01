/**
 * What a button, a field and a link look like, as class names. The codebase styles with utilities in
 * place; these are the few looks every page shares, so an action looks the same wherever it appears.
 *
 * Colours fade only while the pointer is on the thing (`hover:transition-colors`). A plain
 * `transition-colors` also ran on a page's first load, from the browser's own colours to ours.
 *
 * One filled button per view, at most: light means "the one thing to do" the way it means points.
 * Everything else is an outline or a link. All of them are 44px tall, the least a thumb can hit, and `lap:`
 * is their size on a laptop, for a mouse.
 */
const BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap hover:transition-colors disabled:cursor-not-allowed disabled:opacity-50";

const LIT = "bg-fill font-semibold text-on-fill hover:bg-fill-hover";

export const BUTTON_PRIMARY = `${BASE} ${LIT} h-11 rounded-segment px-5 text-[16px] lap:h-control lap:px-3.5 lap:text-note`;

/** The end of a form that is the whole page: sign in, join. */
export const BUTTON_JOIN = `${BASE} ${LIT} h-[58px] rounded-[10px] px-8 text-[18px]`;

/** The landing page's ask, "Join the Kai". */
export const BUTTON_LANDING = `${BASE} ${LIT} h-14 rounded-[10px] px-7 text-[18px]`;

/** Everything else you press: retry, show more, cancel. */
export const BUTTON_SECONDARY = `${BASE} h-11 rounded-control border border-edge px-4 text-[15.5px] font-[540] lap:h-control lap:px-3 lap:text-note hover:border-lit hover:text-lit`;

/** A square button that holds only an icon: close, previous, next. */
export const BUTTON_ICON =
  "inline-flex size-11 lap:size-control shrink-0 items-center justify-center rounded-control text-soft hover:transition-colors hover:text-lit disabled:pointer-events-none disabled:opacity-40";

/** A word you press on a line of its own: 44px to a thumb. */
export const TALL = "min-h-11 lap:min-h-press";

/** A link inside text: underlined, lit under the pointer. */
export const LINK_QUIET = "underline decoration-edge hover:transition-colors hover:text-lit";

/** Something you type into. 16px on a phone: iOS zooms the page into any smaller field. */
export const FIELD =
  "h-11 min-w-0 rounded-control border border-edge bg-field px-3.5 text-[16px] hover:transition-colors placeholder:text-mute hover:border-soft disabled:cursor-not-allowed disabled:opacity-50 md:text-[15px] lap:h-control lap:px-2.5 lap:text-note";

/** The same, at the size of a form that is the whole page: sign in, join. */
export const FIELD_LARGE =
  "block h-14 w-full min-w-0 rounded-[10px] border border-edge bg-field px-4 text-[18px] lap:h-control lap:rounded-control lap:px-2.5 lap:text-note font-[480] text-text hover:transition-colors placeholder:text-mute hover:border-soft disabled:cursor-not-allowed disabled:opacity-60";
