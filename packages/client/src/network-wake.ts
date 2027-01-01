/**
 * Call `listener` when the browser regains its network (`online`) or a hidden tab becomes visible, naming which.
 * A reconnect timer armed before a laptop slept or a phone lost its signal says nothing about the network now, so
 * every reconnect loop shortens its wait through this. Browser lifecycle events only: a runtime without a
 * `document` installs nothing. Returns the remover, which is safe to call twice.
 */
const onNetworkWake = (listener: (event: "online" | "visible") => void): (() => void) => {
    const target = globalThis as {
        addEventListener?: EventTarget["addEventListener"];
        document?: EventTarget & { visibilityState?: string };
        removeEventListener?: EventTarget["removeEventListener"];
    };
    const page = target.document;

    if (page === undefined || typeof page.addEventListener !== "function" || typeof target.addEventListener !== "function") {
        return () => undefined;
    }

    const onVisibilityChange = (): void => {
        if (page.visibilityState !== "hidden") {
            listener("visible");
        }
    };
    const onOnline = (): void => {
        listener("online");
    };

    target.addEventListener("online", onOnline);
    page.addEventListener("visibilitychange", onVisibilityChange);

    return (): void => {
        target.removeEventListener?.("online", onOnline);
        page.removeEventListener("visibilitychange", onVisibilityChange);
    };
};

export default onNetworkWake;
