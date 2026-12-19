/** The canvas's rules, which the server checks every event against and every page draws by. */

/**
 * The canvas is near infinite: a point is in CSS pixels from its centre, which sits at the centre of every page, and
 * each page shows whatever part of it fits. The server takes points up to this far out on each axis.
 */
export const EXTENT = 4000;
/** The pen widths the page offers as dots. A pen can be any whole number of CSS pixels wide from MIN_WIDTH to MAX_WIDTH. */
export const WIDTHS = [3, 8, 16] as const;
export const MIN_WIDTH = 1;
export const MAX_WIDTH = 20;
/** Whether `width` is a pen width, which the server checks every stroke and `width_changed` against, and pages too. */
export function isWidth(width: unknown): width is number {
    return Number.isInteger(width) && (width as number) >= MIN_WIDTH && (width as number) <= MAX_WIDTH;
}
export const COLOR_NAMES = ["ink", "brown", "red", "orange", "green", "blue", "purple"] as const;
export type ColorName = (typeof COLOR_NAMES)[number];
/** How long a stroke stays. The server deletes its events a few seconds after. */
export const LIFETIME_MS = 60_000;
/** Milliseconds between two `drag_moved` points. */
export const MOVE_EVERY_MS = 33;

export type DrawEventType = "clicked" | "drag_started" | "drag_moved" | "drag_ended" | "color_changed" | "width_changed" | "canvas_cleared";
export type EventData = Record<string, number | string>;
