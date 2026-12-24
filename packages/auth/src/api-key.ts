import { apiKey as betterAuthApiKey } from "@better-auth/api-key";

import type { ApiKeyConfigRecord } from "./api-key-config";
import { API_KEY_CONFIGS, DEFAULT_API_KEY_HEADER } from "./api-key-config";

type ApiKeyInput = Parameters<typeof betterAuthApiKey>[0];

const configRecords = (input: ApiKeyInput): ApiKeyConfigRecord[] =>
    (Array.isArray(input) ? input : [input]).map((config) => {
        return {
            configId: config?.configId,
            customKeyGetter: config?.customAPIKeyGetter !== undefined,
            headers: [config?.apiKeyHeaders ?? DEFAULT_API_KEY_HEADER].flat(),
            storage: config?.storage ?? "database",
        };
    });

/**
 * The better-auth `apiKey()` plugin, with each configuration's storage and key headers
 * recorded on the plugin, so `createAuthAdmin().deleteApiKey` can tell a key it can fully
 * revoke from one the plugin also holds in secondary or custom storage, and the worker's
 * identity memo can skip every request that carries a key.
 */
const apiKey = (...parameters: Parameters<typeof betterAuthApiKey>): ReturnType<typeof betterAuthApiKey> =>
    Object.assign(betterAuthApiKey(...parameters), { [API_KEY_CONFIGS]: configRecords(parameters[0]) });

export default apiKey;
