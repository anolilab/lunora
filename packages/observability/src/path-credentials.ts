/** A credential path segment, ending where a URL in prose does. */
const PATH_SECRET = String.raw`[^/?#\s"'<>()[\]{}]+`;

/**
 * A URL's query and fragment, dropped with the credential. Dropped here rather
 * than left to `redactArgs`, which finds a URL in text up to the first `<` and
 * so would stop at the marker.
 */
const URL_QUERY = String.raw`(?:[?#][^\s"'<>()[\]{}]*)?`;

/** The path after the credential, kept as `$2`, then the dropped {@link URL_QUERY}. */
const URL_REST = String.raw`([^?#\s"'<>()[\]{}]*)${URL_QUERY}`;

/**
 * Services that carry the credential in the URL path rather than the query, each
 * as a pattern matching up to the secret as `$1` and the replacement that masks
 * it. Anchored on `//host` so the same patterns run on a bare URL and on a
 * `fetch` error message that quotes one, and only that exact host matches, never
 * a lookalike such as `api.telegram.org.example`.
 */
const PATH_CREDENTIALS: ReadonlyArray<readonly [RegExp, string]> = [
    // Bot API calls and file downloads: `/bot<token>/<method>`, `/file/bot<token>/<path>`.
    [new RegExp(String.raw`(\/\/api\.telegram\.org(?::\d+)?\/(?:file\/)?bot)${PATH_SECRET}${URL_REST}`, "gi"), "$1<REDACTED>$2"],
    // Incoming webhooks and workflow triggers: every segment after the first is the secret.
    [new RegExp(String.raw`(\/\/hooks\.slack\.com(?::\d+)?\/${PATH_SECRET}\/)[^?#\s"'<>()[\]{}]+${URL_QUERY}`, "gi"), "$1<REDACTED>"],
    // Webhooks and interaction callbacks: `/api[/v<n>]/(webhooks|interactions)/<id>/<token>`.
    [
        new RegExp(
            String.raw`(\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com(?::\d+)?\/api\/(?:v\d+\/)?(?:webhooks|interactions)\/${PATH_SECRET}\/)${PATH_SECRET}${URL_REST}`,
            "gi",
        ),
        "$1<REDACTED>$2",
    ],
];

/** Mask the path segment that is the credential on a {@link PATH_CREDENTIALS} host, wherever a URL to one appears in `text`. */
const maskPathCredentials = (text: string): string => {
    let masked = text;

    for (const [pattern, replacement] of PATH_CREDENTIALS) {
        masked = masked.replaceAll(pattern, replacement);
    }

    return masked;
};

// eslint-disable-next-line import/prefer-default-export -- named export by repo convention (no default exports)
export { maskPathCredentials };
