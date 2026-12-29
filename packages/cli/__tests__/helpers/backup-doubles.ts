import { createHash } from "node:crypto";

import { decodeWire } from "@lunora/wire";

import type { Logger } from "../../src/util/logger";

export const capturingLogger = (): { logger: Logger; logs: string[] } => {
    const logs: string[] = [];

    return {
        logger: {
            error: (message) => logs.push(`error: ${message}`),
            info: (message) => logs.push(`info: ${message}`),
            success: (message) => logs.push(`success: ${message}`),
            warn: (message) => logs.push(`warn: ${message}`),
        },
        logs,
    };
};

export const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

export const stream = (bytes: Buffer): ReadableStream<Uint8Array> =>
    new ReadableStream<Uint8Array>({
        start(controller) {
            controller.enqueue(new Uint8Array(bytes));
            controller.close();
        },
    });

/** Every document the import endpoint received, decoded back out of the wire form. */
export const importedDocuments = (imported: ReadonlyArray<string>): unknown[] =>
    imported
        .flatMap((body) => body.split("\n"))
        .filter((line) => line.trim().length > 0)
        .map((line) => (decodeWire(JSON.parse(line)) as { doc: unknown }).doc);
