import { findLunoraSolution } from "@lunora/codegen";

import { overlayDocumentationUrlFor } from "./overlay-documentation-link";
import type { OverlayPluginOptions } from "./types";

/**
 * A `@visulima/vite-overlay` solution finder. Derived from the overlay's own
 * options type so the shape can't drift from the installed package. The overlay
 * runs every finder it's given (custom finders first, then its built-ins),
 * sorted by `priority` descending, and shows the first non-`undefined` result.
 *
 * Note: this type (and {@link Solution}) is re-exported from `@lunora/vite` and
 * intentionally tracks the installed `@visulima/vite-overlay` — if a future
 * overlay release changes the finder contract, that surfaces here as a compile
 * error rather than a silent drift.
 */
type SolutionFinder = NonNullable<OverlayPluginOptions["solutionFinders"]>[number];

/** What a finder may return: a Markdown-rendered `{ header?, body }`, or `undefined` to defer. */
type Solution = NonNullable<Awaited<ReturnType<SolutionFinder["handle"]>>>;

/**
 * The normalized error a finder receives. The overlay invokes finders
 * **server-side** with a flattened object — not the original `Error` — so the
 * class identity is gone by the time we see it (`error instanceof X` never
 * works here). Codegen/schema failures, which Lunora pushes through
 * `server.hot.send({ type: "error", … })`, arrive with `name === "Error"`, so
 * the class name is useless for matching: we match on the `message` text via
 * `@lunora/codegen`'s shared {@link findLunoraSolution} table. `message` is
 * typed `unknown` because the overlay's own contract passes the error as `any`.
 */
interface NormalizedError {
    message?: unknown;
}

/** A fence opener or closer: up to three spaces, then three or more backticks or tildes. */
const FENCE_MARKER = /^ {0,3}(?:`{3,}|~{3,})/u;

const LINE_BREAK = /\r?\n/u;

/**
 * Closes a fenced code block the Markdown leaves open. CommonMark ends an unclosed fence at the
 * end of the input, so text appended after it would render as code rather than as a link.
 */
const closeOpenFence = (markdown: string): string => {
    let open: string | undefined;

    for (const line of markdown.split(LINE_BREAK)) {
        const [fence = ""] = FENCE_MARKER.exec(line) ?? [];
        const marker = fence.trimStart();
        const rest = line.slice(fence.length);

        if (marker === "") {
            continue;
        }

        if (open === undefined) {
            // A backtick fence's info string cannot hold a backtick, so such a line opens nothing.
            open = marker.startsWith("`") && rest.includes("`") ? undefined : marker;
        } else if (marker[0] === open[0] && marker.length >= open.length && rest.trim() === "") {
            open = undefined;
        }
    }

    return open === undefined ? markdown : `${markdown}\n${open}`;
};

/**
 * Appends the docs link of the error the overlay is reporting to whatever fix `finder` returns.
 * The overlay shows only the first finder's answer, so a link left to its own finder would be
 * lost whenever a fix wins. The overlay's built-in finders are internal and stay undecorated.
 */
const withDocumentationLink = (finder: SolutionFinder): SolutionFinder => {
    return {
        handle: async (error: NormalizedError, file) => {
            // Looked up first: the lookup matches on `error.message`, which the finder may rewrite.
            const documentationUrl = overlayDocumentationUrlFor(error);
            // A plain-JS finder may answer synchronously, which the overlay's own `await` accepts too.
            const solution = await finder.handle(error, file);

            // `header` is named outright because a spread drops a class-based solution's prototype getter.
            return solution === undefined || documentationUrl === undefined
                ? solution
                : { body: `${closeOpenFence(solution.body)}\n\n**Docs:** <${documentationUrl}>`, header: solution.header };
        },
        // Read through rather than copied: a class-based finder's `name` and `priority` can be
        // prototype getters, which a spread drops, and the overlay sorts on `priority`.
        get name() {
            return finder.name;
        },
        get priority() {
            return finder.priority;
        },
    };
};

/**
 * Lunora's solution finder for the dev error overlay. A single finder that
 * delegates to `@lunora/codegen`'s shared rule table (the same table the
 * standalone `lunora dev` CLI prints to the terminal) and returns the first
 * match — so one `priority` slot covers every Lunora rule and the overlay's
 * built-in finders still run for anything we don't recognize (we return
 * `undefined`).
 *
 * Priority is high so a Lunora-specific hint wins over the overlay's generic
 * finder for the same error; a user's own finder can still outrank it with a
 * higher `priority`.
 */
const lunoraSolutionFinder: SolutionFinder = withDocumentationLink({
    // Synchronous body wrapped in `Promise.resolve` rather than `async`: the
    // overlay's `handle` contract is promise-returning, but `require-await` is on
    // for src and there's nothing to await here.
    handle: (error: NormalizedError): Promise<Solution | undefined> => {
        const message = typeof error.message === "string" ? error.message : "";
        const solution = findLunoraSolution(message);

        return Promise.resolve(solution ? { body: solution.body, header: solution.header } : undefined);
    },
    name: "lunora",
    priority: 100,
});

/**
 * Shows a Lunora error's docs link alone when no finder has a fix for it. Lowest possible
 * priority, and registered after a user's finders so it also loses their ties: the overlay stops
 * at the first answer and a link must not hide an actionable hint.
 */
const lunoraDocumentationFinder: SolutionFinder = {
    handle: (error: NormalizedError): Promise<Solution | undefined> => {
        const documentationUrl = overlayDocumentationUrlFor(error);

        return Promise.resolve(documentationUrl === undefined ? undefined : { body: `**Docs:** <${documentationUrl}>` });
    },
    name: "lunora-docs",
    priority: Number.NEGATIVE_INFINITY,
};

/** The finders Lunora injects into the overlay by default. */
const lunoraSolutionFinders: ReadonlyArray<SolutionFinder> = [lunoraSolutionFinder, lunoraDocumentationFinder];

export type { Solution, SolutionFinder };
export { lunoraDocumentationFinder, lunoraSolutionFinder, lunoraSolutionFinders, withDocumentationLink };
