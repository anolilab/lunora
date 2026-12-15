/**
 * Reads back the PNGs the renderer writes (8-bit RGB or RGBA, not interlaced), so a test can assert on pixels
 * rather than only on the signature. `DecompressionStream` keeps it runnable on Node and workerd alike.
 */
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

interface DecodedPng {
    channels: number;
    height: number;
    pixels: Uint8Array;
    width: number;
}

const inflate = async (bytes: Uint8Array): Promise<Uint8Array> => {
    const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate"));

    return new Uint8Array(await new Response(stream).arrayBuffer());
};

const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);

    if (pa <= pb && pa <= pc) {
        return a;
    }

    return pb <= pc ? b : c;
};

const isPng = (bytes: Uint8Array): boolean => SIGNATURE.every((byte, index) => bytes[index] === byte);

interface Header {
    channels: number;
    height: number;
    width: number;
}

const readHeader = (data: Uint8Array): Header => {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const colorType = data[9];

    if (data[8] !== 8 || (colorType !== 2 && colorType !== 6) || data[12] !== 0) {
        throw new Error(`unsupported PNG layout: depth ${String(data[8])}, colour type ${String(colorType)}`);
    }

    return { channels: colorType === 6 ? 4 : 3, height: view.getUint32(4), width: view.getUint32(0) };
};

const readChunks = (bytes: Uint8Array): { data: Uint8Array; header: Header } => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const idat: Uint8Array[] = [];
    let header: Header | undefined;

    for (let offset = 8; offset < bytes.length;) {
        const length = view.getUint32(offset);
        const type = String.fromCodePoint(...bytes.subarray(offset + 4, offset + 8));
        const data = bytes.subarray(offset + 8, offset + 8 + length);

        if (type === "IHDR") {
            header = readHeader(data);
        } else if (type === "IDAT") {
            idat.push(data);
        }

        offset += 12 + length;
    }

    if (!header) {
        throw new Error("PNG has no IHDR chunk");
    }

    const joined = new Uint8Array(idat.reduce((total, chunk) => total + chunk.length, 0));
    let cursor = 0;

    for (const chunk of idat) {
        joined.set(chunk, cursor);
        cursor += chunk.length;
    }

    return { data: joined, header };
};

const predict = (
    pixels: Uint8Array,
    { channels, filter, stride, x, y }: { channels: number; filter: number; stride: number; x: number; y: number },
): number => {
    const left = x >= channels ? pixels[y * stride + x - channels]! : 0;
    const up = y > 0 ? pixels[(y - 1) * stride + x]! : 0;
    const upLeft = y > 0 && x >= channels ? pixels[(y - 1) * stride + x - channels]! : 0;
    const predictor = [0, left, up, Math.floor((left + up) / 2), paeth(left, up, upLeft)][filter];

    if (predictor === undefined) {
        throw new Error(`unknown PNG filter ${String(filter)}`);
    }

    return predictor;
};

const unfilter = (raw: Uint8Array, { channels, height, width }: Header): Uint8Array => {
    const stride = width * channels;
    const pixels = new Uint8Array(stride * height);

    for (let y = 0; y < height; y += 1) {
        const filter = raw[y * (stride + 1)]!;
        const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));

        for (let x = 0; x < stride; x += 1) {
            pixels[y * stride + x] = (line[x]! + predict(pixels, { channels, filter, stride, x, y })) % 256;
        }
    }

    return pixels;
};

const decodePng = async (bytes: Uint8Array): Promise<DecodedPng> => {
    if (!isPng(bytes)) {
        throw new Error("not a PNG");
    }

    const { data, header } = readChunks(bytes);

    return { ...header, pixels: unfilter(await inflate(data), header) };
};

const pixelAt = (png: DecodedPng, x: number, y: number): number[] => {
    const start = (y * png.width + x) * png.channels;

    return [...png.pixels.subarray(start, start + 3)];
};

/** Pixels whose red channel is over half: on a black card, the ones a light-coloured glyph covered. */
const countLightPixels = (png: DecodedPng): number => {
    let light = 0;

    for (let index = 0; index < png.pixels.length; index += png.channels) {
        if (png.pixels[index]! > 128) {
            light += 1;
        }
    }

    return light;
};

export { countLightPixels, decodePng, isPng, pixelAt };
export type { DecodedPng };
