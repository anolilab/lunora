/** The statuses `Response.redirect` accepts; any other 3xx makes it throw a RangeError. */
export const REDIRECT_STATUS_CODES: ReadonlyArray<number> = [301, 302, 303, 307, 308];
