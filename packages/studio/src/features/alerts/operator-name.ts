import type useStudioClient from "../../hooks/use-studio-client";

/**
 * Who the person at this Studio is, as far as the deployment says: the name of the named admin token they signed in with.
 * Sent as `updatedBy` so an incident names the person's credential, not only the environment bearer the request was
 * authorised by. The root token and an `adminGate` grant carry no name, so they send none.
 *
 * Read when the person acts, not cached: an embedding can change the credential on a client it keeps, and a name read earlier
 * would then be written beside the new credential. A read that fails sends none, which is no reason to hold the action.
 */
const readOperatorName = async (client: ReturnType<typeof useStudioClient>): Promise<string | undefined> => {
    try {
        const identity = await client.getAdminTokenIdentity();

        return identity.kind === "named" ? identity.name : undefined;
    } catch {
        return undefined;
    }
};

export default readOperatorName;
