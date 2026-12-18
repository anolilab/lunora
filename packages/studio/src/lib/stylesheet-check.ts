/** Custom property `styles.css` defines on `:root` (not `theme.css`, which ships alone), so its presence means the full studio stylesheet is applied. */
const STYLESHEET_MARKER = "--lunora-studio-styles";

let warned = false;

const stylesheetLoaded = (): boolean => getComputedStyle(document.documentElement).getPropertyValue(STYLESHEET_MARKER).trim() !== "";

const check = (): void => {
    if (warned || stylesheetLoaded()) {
        return;
    }

    warned = true;
    // eslint-disable-next-line no-console -- a one-time dev diagnostic: an unstyled embedded studio gives no other sign of the cause
    console.warn('@lunora/studio: its stylesheet is not loaded, so the studio renders unstyled. Add `import "@lunora/studio/styles.css"` to the host app.');
};

/**
 * Warn once when the host has not loaded `@lunora/studio/styles.css`. A stylesheet still loading would read as
 * missing, so a page that has not finished loading is checked after its `load` event.
 * @returns a cleanup that removes a still-pending `load` listener, so a Studio that unmounts first neither warns
 * afterwards nor uses up the one-time warning for a later mount
 */
const warnIfStylesheetMissing = (): (() => void) => {
    if (typeof document === "undefined") {
        return () => undefined;
    }

    if (document.readyState === "complete") {
        check();

        return () => undefined;
    }

    // A listener of its own: the window would keep one copy of a shared `check`, so one Studio's cleanup would
    // cancel the check another mounted Studio still waits on.
    const onLoad = (): void => {
        check();
    };

    window.addEventListener("load", onLoad, { once: true });

    return () => {
        window.removeEventListener("load", onLoad);
    };
};

/** Forget the one-time warning, so a test can exercise it again. */
const resetStylesheetWarning = (): void => {
    warned = false;
};

export { resetStylesheetWarning, warnIfStylesheetMissing };
