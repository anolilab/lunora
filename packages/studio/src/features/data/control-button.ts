/** Toolbar button classes shared by the data feature; use the toggle variant for buttons with `aria-pressed`. */

/** A plain toolbar button — no pressed state. */
const CONTROL_BTN =
    "inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground outline-none transition-colors hover:bg-accent focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-50";

/** A toolbar button that carries `aria-pressed`, styled for its pressed state. */
const CONTROL_TOGGLE_BTN = `${CONTROL_BTN} aria-pressed:bg-accent aria-pressed:text-accent-foreground`;

export { CONTROL_BTN, CONTROL_TOGGLE_BTN };
