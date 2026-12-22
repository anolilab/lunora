/**
 * Tells the chrome that outlives a screen — a banner in the app shell — that the
 * session it read on mount may belong to someone else now.
 *
 * Module-level like `toast.ts`, because the card that swaps the session and the
 * banner that has to notice can sit under different providers. Subscribe from
 * the browser only: on a server the set is shared by every request.
 */
const listeners = new Set<() => void>();

const announceSessionChange = (): void => {
    for (const listener of listeners) {
        listener();
    }
};

const subscribeSessionChange = (listener: () => void): (() => void) => {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
};

export { announceSessionChange, subscribeSessionChange };
