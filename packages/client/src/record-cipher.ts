import { LunoraError } from "@lunora/errors";

import { fromBase64, toBase64 } from "../../../shared/base64";
import type { PersistenceEncryption, SealedEnvelope } from "./types";

/** The envelope's format marker; also the first element of every record's authenticated data. */
const ENVELOPE_FORMAT = "lunora.enc.v1";

/** What a sealed record is: the offline write queue, the read cache, or the `@lunora/db` outbox. Bound into the authenticated data so a record cannot move between stores. */
type SealScope = "mutation" | "outbox" | "query";

/** AES-GCM's recommended 96-bit IV. */
const IV_BYTES = 12;

// Built where used, never at module load: a host without these globals must still be able to import the
// client and run it without `encryption`.
const utf8 = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

/**
 * The authenticated data of one record: the format, the store, the key the record is stored under and
 * the `persistenceVersion` stamped on it. JSON of a tuple, so no field can bleed into its neighbour, and an absent version differs from any stamp.
 *
 * The version is the RECORD'S OWN stamp, not the client's current one: a record written under an older
 * `persistenceVersion` must still open, so the stale-version path can report it with its function and
 * arguments. The stamp stays in the clear beside the envelope, and a record relabelled with another
 * stamp fails authentication.
 */
const additionalData = (scope: SealScope, storageKey: string, version: string | undefined): Uint8Array<ArrayBuffer> =>
    utf8(JSON.stringify([ENVELOPE_FORMAT, scope, storageKey, ...(version === undefined ? [] : [version])]));

const subtleCrypto = (): SubtleCrypto => {
    const webCrypto = globalThis.crypto as { getRandomValues?: unknown; subtle?: SubtleCrypto } | undefined;
    const subtle = webCrypto?.subtle;

    if (subtle === undefined || typeof webCrypto?.getRandomValues !== "function") {
        throw new LunoraError(
            "INTERNAL",
            "encryption: this runtime has no Web Crypto (`crypto.subtle`, `crypto.getRandomValues`), so persisted records cannot be encrypted. Nothing is written in the clear instead.",
        );
    }

    return subtle;
};

/** Fail at construction, where the app is still being wired, when encryption is configured on a runtime that cannot honour it. */
const assertEncryptionSupported = (encryption: PersistenceEncryption): void => {
    if (typeof encryption.getKey !== "function") {
        throw new TypeError("encryption: `getKey` must be a function returning an AES-GCM CryptoKey");
    }

    subtleCrypto();
};

/**
 * Ask the app's provider for the key. A provider that throws synchronously, rejects, or returns
 * something that is not an AES-GCM encrypt+decrypt key all end the same way: a rejection the caller
 * turns into a dropped record, never into a plaintext write.
 */
const resolveEncryptionKey = async (encryption: PersistenceEncryption): Promise<CryptoKey> => {
    const key = await encryption.getKey();
    const candidate = key as Partial<CryptoKey> | undefined;

    // A key that can only encrypt would seal every write and then fail to open all of them on the next boot.
    if (candidate?.algorithm?.name !== "AES-GCM" || !candidate.usages?.includes("encrypt") || !candidate.usages.includes("decrypt")) {
        throw new LunoraError("INTERNAL", "encryption: `getKey` must resolve to an AES-GCM CryptoKey (usages `encrypt` and `decrypt`)");
    }

    return key;
};

/** Whether a stored value is an envelope this module wrote. Anything else under an encrypted store is a legacy plaintext record. */
const isSealedEnvelope = (value: unknown): value is SealedEnvelope => {
    const candidate = value as Partial<SealedEnvelope> | null | undefined;

    return (
        typeof candidate === "object" &&
        candidate !== null &&
        candidate.fmt === ENVELOPE_FORMAT &&
        typeof candidate.iv === "string" &&
        typeof candidate.ct === "string"
    );
};

/** Encrypt `plaintext` under a fresh random IV, binding it to `(scope, storageKey, version)`. */
const sealText = async (key: CryptoKey, plaintext: string, scope: SealScope, storageKey: string, version: string | undefined): Promise<SealedEnvelope> => {
    const subtle = subtleCrypto();
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const ciphertext = await subtle.encrypt(
        { additionalData: additionalData(scope, storageKey, version), iv, name: "AES-GCM", tagLength: 128 },
        key,
        utf8(plaintext),
    );

    return { ct: toBase64(new Uint8Array(ciphertext)), fmt: ENVELOPE_FORMAT, iv: toBase64(iv) };
};

/** Decrypt an envelope. Rejects when the key is wrong, the ciphertext was altered, or the record was moved to another key, store or version. */
const openText = async (key: CryptoKey, envelope: SealedEnvelope, scope: SealScope, storageKey: string, version: string | undefined): Promise<string> => {
    const subtle = subtleCrypto();
    const plaintext = await subtle.decrypt(
        { additionalData: additionalData(scope, storageKey, version), iv: fromBase64(envelope.iv), name: "AES-GCM", tagLength: 128 },
        key,
        fromBase64(envelope.ct),
    );

    return new TextDecoder().decode(plaintext);
};

/**
 * An opener for the records of one load or listing: the app's key is asked for once, the first time a sealed record
 * needs it, and every record after that shares the answer, a rejection included, so a locked keystore is asked once
 * for a boot listing and not once per row. A value that is not an envelope is refused without asking at all.
 */
const createRecordOpener = (
    encryption: PersistenceEncryption,
): ((record: unknown, scope: SealScope, storageKey: string, version: string | undefined) => Promise<string>) => {
    let key: Promise<CryptoKey> | undefined;

    return async (record, scope, storageKey, version) => {
        if (!isSealedEnvelope(record)) {
            throw new Error("not sealed");
        }

        key ??= resolveEncryptionKey(encryption);

        return openText(await key, record, scope, storageKey, version);
    };
};

/**
 * A storage key that does not spell out what it indexes. The read cache is keyed by function path and
 * arguments; stored under that key the cache would leak exactly what the ciphertext hides. The digest is
 * unkeyed, so it hides the key from a reader but lets one who already guesses a path and arguments
 * confirm the guess.
 */
const digestStorageKey = async (storageKey: string): Promise<string> => {
    const digest = await subtleCrypto().digest("SHA-256", utf8(storageKey));

    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export { assertEncryptionSupported, createRecordOpener, digestStorageKey, ENVELOPE_FORMAT, isSealedEnvelope, openText, resolveEncryptionKey, sealText };
export type { SealScope };
