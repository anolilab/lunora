import { MAX_REDACTED_STRING_LENGTH } from "../../../shared/credential-redaction";

/**
 * Services that carry the credential in the URL path rather than the query: a
 * pattern over `scheme://host/path` matching up to the secret as `$1`, and the
 * replacement that masks it. A host may end in the trailing dot of a fully
 * qualified name, which resolves to the same service; any other suffix
 * (`api.telegram.org.example`) is a different host and does not match.
 */
const PATH_CREDENTIALS: ReadonlyArray<readonly [RegExp, string]> = [
    // Bot API calls and file downloads: `/bot<token>/<method>`, `/file/bot<token>/<path>`.
    [/^(https?:\/\/api\.telegram\.org\.?(?::\d+)?\/(?:file\/)?bot)[^/]+/, "$1<REDACTED>"],
    // Incoming webhooks and workflow triggers: every segment after the first is the secret.
    [/^(https?:\/\/hooks\.slack\.com\.?(?::\d+)?\/[^/]+\/).+/, "$1<REDACTED>"],
    // Webhooks and interaction callbacks: `/api[/v<n>]/(webhooks|interactions)/<id>/<token>`.
    [/^(https?:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\.?(?::\d+)?\/api\/(?:v\d+\/)?(?:webhooks|interactions)\/[^/]+\/)[^/]+/, "$1<REDACTED>"],
];

/**
 * Redact an outbound URL for a span attribute: scheme, host, and path, with the
 * query string and userinfo dropped and a path credential masked.
 *
 * `url.full` is the OTel-conventional attribute, but a query string routinely
 * carries API keys, signed-URL signatures, and session tokens, and some services
 * (Telegram bots, Slack and Discord webhooks) put the secret in the path itself.
 * A span is exactly the thing that gets shipped to a third-party collector and
 * kept for months. The rest of the path answers "which endpoint was slow"; the
 * secret answers nothing worth that risk.
 */
const redactUrl = (raw: string): string => {
    try {
        const url = new URL(raw);
        let redacted = `${url.protocol}//${url.host}${url.pathname}`;

        for (const [pattern, replacement] of PATH_CREDENTIALS) {
            redacted = redacted.replace(pattern, replacement);
        }

        return redacted;
    } catch {
        // Not absolute (a relative path, or a malformed string) — nothing to strip.
        return raw;
    }
};

/** The same shape as the URL finder in `redactArgs`, so every URL it would strip is redacted here first. */
const URL_IN_TEXT = /\b[a-z][\d+.a-z-]{1,15}:\/\/[^\s"'<>()[\]{}]+/gi;

/**
 * Replace every URL in `text` with its {@link redactUrl} form. Run before
 * `redactArgs`: a path credential masked on its own would end the URL that
 * `redactArgs` finds at the marker's `<`, and the rest of that URL, query
 * included, would be left as plain text.
 *
 * Only the first {@link MAX_REDACTED_STRING_LENGTH} characters are scanned, the
 * most `redactArgs` keeps, so a huge rejection message costs no more here than
 * it does there.
 */
const redactUrlsInText = (text: string): string => {
    const redacted = text.slice(0, MAX_REDACTED_STRING_LENGTH).replaceAll(URL_IN_TEXT, (url) => redactUrl(url));

    return text.length > MAX_REDACTED_STRING_LENGTH ? `${redacted}…[truncated]` : redacted;
};

export { redactUrl, redactUrlsInText };
