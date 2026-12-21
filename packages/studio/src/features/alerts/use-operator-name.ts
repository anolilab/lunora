import { useClientQuery } from "../../hooks/use-admin-query";
import useStudioClient from "../../hooks/use-studio-client";

/**
 * Who the person at this Studio is, as far as the deployment says: the name of the named admin token they signed in with.
 * Sent as `updatedBy` so an incident and the audit entry name the person's credential, not only the environment bearer the
 * request was authorised by. The root token and an `adminGate` grant carry no name, so they send none; neither does a click
 * before the read lands, which is no reason to hold the action. Shares its cache entry with the header's token details.
 */
const useOperatorName = (): string | undefined => {
    const client = useStudioClient();
    const { data } = useClientQuery(["lunora-admin-token-identity"], async () => client.getAdminTokenIdentity(), { staleTime: Number.POSITIVE_INFINITY });

    return data?.kind === "named" ? data.name : undefined;
};

export default useOperatorName;
