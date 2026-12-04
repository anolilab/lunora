import { LunoraPaymentError } from "./errors";
import type { CustomerRef } from "./types";

/**
 * The provider's customer-create call refuses a blank email with an opaque error, so refuse it
 * here first, before any request, with a message that says what to pass.
 */
const requireCustomerEmail = (provider: string, ref: CustomerRef): string => {
    if (ref.email === undefined || ref.email.trim() === "") {
        throw new LunoraPaymentError(
            "VALIDATION_ERROR",
            `${provider} needs an email on a reference's first checkout (pass \`email\` for reference "${ref.referenceId}")`,
        );
    }

    return ref.email;
};

export default requireCustomerEmail;
