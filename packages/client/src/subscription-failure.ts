import { getCatalogEntry, LunoraError } from "@lunora/errors";

import frameDocumentationUrlOption from "./frame-documentation-url";
import frameHintOption from "./frame-hint";
import type { SubscriptionError } from "./subscription";

/**
 * The error a framework binding exposes for a subscription's refusal: a `LunoraError` of the frame's code, with the
 * `data`, `hint`, `docsUrl` and `why` it carried, or a bare `Error` when the frame has no code.
 * The wire carries no status; passing one keeps this rebuild from warning about the code.
 */
const subscriptionFailure = (error: SubscriptionError): Error & { why?: string } => {
    const rebuilt =
        error.code === undefined
            ? new Error(error.message)
            : new LunoraError(error.code, error.message, {
                  data: error.data,
                  ...frameHintOption(error.hint),
                  ...frameDocumentationUrlOption(error.docsUrl),
                  status: getCatalogEntry(error.code)?.status ?? 500,
              });

    return error.why === undefined ? rebuilt : Object.assign(rebuilt, { why: error.why });
};

export default subscriptionFailure;
