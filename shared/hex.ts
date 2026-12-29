/** Lowercase hex encoding of a byte buffer. */
export const toHex = (bytes: ArrayBuffer | Uint8Array): string => {
    let out = "";

    for (const byte of new Uint8Array(bytes)) {
        out += byte.toString(16).padStart(2, "0");
    }

    return out;
};

/** SHA-256 of `text` as lowercase hex, through `crypto.subtle` (Workers and Node 22+). */
export const sha256Hex = async (text: string): Promise<string> => toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
