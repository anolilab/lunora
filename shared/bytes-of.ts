/** The bytes of a byte value (an `ArrayBuffer` or a view of one), or `undefined` for anything else. */
export const bytesOf = (value: unknown): Uint8Array | undefined => {
    if (value instanceof ArrayBuffer) {
        return new Uint8Array(value);
    }

    return ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : undefined;
};
