import { describe, expect, it } from "vitest";

import { MAX_REDACTED_STRING_LENGTH } from "../../../shared/credential-redaction";
import { redactUrlsInText } from "../src/url-redaction";

describe(redactUrlsInText, () => {
    it("redacts each URL whole: query dropped, path credential masked", () => {
        expect.assertions(1);

        expect(redactUrlsInText("POST https://api.telegram.org/bot123:fake-token/sendMessage?chat_id=5 failed")).toBe(
            "POST https://api.telegram.org/bot<REDACTED>/sendMessage failed",
        );
    });

    it("scans no further than the redaction cap and marks the cut", () => {
        expect.assertions(1);

        const message = `${"x".repeat(MAX_REDACTED_STRING_LENGTH)} https://api.example.com/?q=1 ${"y".repeat(10_000)}`;

        expect(redactUrlsInText(message)).toBe(`${"x".repeat(MAX_REDACTED_STRING_LENGTH)}…[truncated]`);
    });
});
