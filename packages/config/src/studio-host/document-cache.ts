import { devVariablesStamp } from "./admin-token";
import type { WarnLogger } from "./types";

/**
 * Cache a studio host's rendered document, re-rendering it whenever `.dev.vars`
 * under `root` changes. The document embeds the admin token, which is edited
 * mid-session (rotation, the first `lunora dev` run writing it), so a document
 * cached past such an edit would hand the studio a token the worker rejects.
 *
 * Every call costs one `stat` ({@link devVariablesStamp}); `render` runs on the
 * first call and again only after the stamp moves. The stamp is taken before
 * `render` reads the file, so a write landing between the two is seen as a
 * change on the next call rather than cached under the newer stamp. Requests
 * arriving during a render share it, and a render that fails is not kept, so the
 * next request tries again. The failure, with its stack, goes to `logger.error`
 * (or `console.error` without one) once per render, since the requests that
 * shared it are answered with a bare `500`. Not `warnOnce`: Vite's drops a
 * message it has logged before, so a retry failing the same way would log nothing.
 *
 * `environment` is the wrangler environment the worker runs, when the host knows it; unset, the shell's
 * `CLOUDFLARE_ENV` decides which dev-vars file is watched.
 */
const createStudioDocumentCache = <T>(root: string, render: () => Promise<T>, logger?: WarnLogger, environment?: string): (() => Promise<T>) => {
    let document: Promise<T> | undefined;
    let documentStamp: string | undefined;

    return (): Promise<T> => {
        const stamp = devVariablesStamp(root, environment);

        if (document === undefined || stamp !== documentStamp) {
            // A renderer that throws before returning its promise still answers as a rejection.
            const rendering = (async () => render())();

            documentStamp = stamp;
            document = rendering;
            rendering.catch((error: unknown) => {
                if (document === rendering) {
                    document = undefined;
                }

                const message = `[lunora] studio document failed to render: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`;

                if (logger?.error === undefined) {
                    // eslint-disable-next-line no-console -- a host without a logger (Rsbuild) would otherwise show nothing beside a bare 500
                    console.error(message);
                } else {
                    logger.error(message);
                }
            });
        }

        return document;
    };
};

export default createStudioDocumentCache;
