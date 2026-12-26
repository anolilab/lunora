import { encodeWire } from "@lunora/wire";

/** The most an error's `data` may weigh on a live frame, in bytes of its JSON: a refusal's detail, not a payload. */
const MAX_ERROR_DATA_BYTES = 4096;

/**
 * An error's `data` for a subscription frame or the relay hop: wire-encoded, and left out when the codec refuses it or it
 * outweighs {@link MAX_ERROR_DATA_BYTES}. The error itself still goes out; a frame must not fail for the detail it carries.
 * Passed to `toErrorBody` as its `encodeData`.
 */
const encodeFrameErrorData = (data: unknown): unknown => {
    try {
        const encoded = encodeWire(data);

        return new TextEncoder().encode(JSON.stringify(encoded)).byteLength <= MAX_ERROR_DATA_BYTES ? encoded : undefined;
    } catch {
        return undefined;
    }
};

export { encodeFrameErrorData, MAX_ERROR_DATA_BYTES };
