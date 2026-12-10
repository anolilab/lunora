/**
 * The default documentation link for an error: the code's section of the
 * generated reference at `/docs/errors`.
 *
 * Computed rather than tabulated so the browser client, which ships
 * `catalog.ts`, carries no per-code URL strings. Only the server-side
 * envelope builder and the renderers call this; a client reads the link the
 * server put on the wire.
 */
import { getCatalogEntry, isInternalCode } from "./catalog";

const ERROR_REFERENCE_URL = "https://lunora.sh/docs/errors";

/**
 * The link for `error`: its own `docsUrl` when it carries one, else the
 * reference section for a published catalog code, else `undefined`.
 *
 * Internal codes and codes outside the catalog get nothing because the
 * reference generator (`apps/docs/scripts/generate-error-reference.js`) writes
 * no section for them, so the anchor would land at the top of the page. The
 * anchor is the code lowercased: that is the github-slugger id Fumadocs gives a
 * `###` heading that holds the code in backticks, and `documentation-url.test.ts` checks it against the page.
 */
const resolveDocumentationUrl = (error: { code?: string; docsUrl?: unknown }): string | undefined => {
    // A JavaScript handler can throw any value in `docsUrl`; only a string fits the wire contract.
    if (typeof error.docsUrl === "string") {
        return error.docsUrl;
    }

    if (error.code === undefined || getCatalogEntry(error.code) === undefined || isInternalCode(error.code)) {
        return undefined;
    }

    return `${ERROR_REFERENCE_URL}#${error.code.toLowerCase()}`;
};

export { ERROR_REFERENCE_URL, resolveDocumentationUrl };
