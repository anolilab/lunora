import type { CachedQuery, PersistenceEncryption } from "../src/types";

export const generateKey = async (): Promise<CryptoKey> => crypto.subtle.generateKey({ length: 256, name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

export const encryptionWith = (key: CryptoKey): PersistenceEncryption => {
    return { getKey: async () => key };
};

export const entry = (overrides: Partial<CachedQuery> = {}): CachedQuery => {
    return {
        identity: "subj:alice",
        serverCursor: 7,
        ts: 1000,
        value: { rows: [{ secret: "private row", when: new Date("2026-01-02T03:04:05Z") }] },
        ...overrides,
    };
};

export const CACHE_KEY = 'notes:list::{"owner":"alice"}::';
