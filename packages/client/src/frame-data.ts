import { decodeWire } from "@lunora/wire";

/** `{ data }` for a server error frame that carried `data` the codec reads, decoded; `{}` when it carried none or the codec refuses it. */
const frameDataOption = (value: unknown): { data?: unknown } => {
    if (value === undefined) {
        return {};
    }

    try {
        return { data: decodeWire(value) };
    } catch {
        return {};
    }
};

export default frameDataOption;
