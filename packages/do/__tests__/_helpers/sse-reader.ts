/** One parsed SSE block: its `event:` name (`message` when it names none) and its JSON `data:`. */
export interface SseBlock<Data = unknown> {
    data: Data;
    event: string;
}

/**
 * Parse one SSE block. An empty block returns `undefined` (skip); a comment block comes back as `event: "comment"` with no data,
 * so a test can tell the opening keepalive from a frame.
 */
export const parseSseBlock = <Data = unknown>(block: string): SseBlock<Data | undefined> | undefined => {
    if (block.trim() === "") {
        return undefined;
    }

    if (block.startsWith(":")) {
        return { data: undefined, event: "comment" };
    }

    let event = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) {
            event = line.slice("event: ".length);
        } else if (line.startsWith("data: ")) {
            dataLines.push(line.slice("data: ".length));
        }
    }

    return { data: dataLines.length > 0 ? (JSON.parse(dataLines.join("\n")) as Data) : undefined, event };
};

/**
 * Reads complete SSE blocks (separated by `\n\n`) off a live response body. Runs in plain Node and in workerd, so it takes only
 * what both provide: a `Response` and the web stream APIs.
 */
export class SseReader<Data = unknown> {
    private buffer = "";

    private readonly decoder = new TextDecoder();

    private readonly reader: ReadableStreamDefaultReader<Uint8Array>;

    public constructor(response: Response) {
        const { body } = response;

        if (body === null) {
            throw new Error("live response had no body");
        }

        this.reader = body.getReader();
    }

    /** Stop reading and release the response body. */
    public cancel(): Promise<void> {
        return this.reader.cancel();
    }

    /**
     * Read the next SSE block. Comment blocks (`:…`) come back with `event: "comment"`; a closed stream returns `event: "eof"`.
     */
    public async next(): Promise<SseBlock<Data | undefined>> {
        for (;;) {
            const separator = this.buffer.indexOf("\n\n");

            if (separator === -1) {
                // eslint-disable-next-line no-await-in-loop -- sequential read off one stream
                const { done, value } = await this.reader.read();

                if (done) {
                    return { data: undefined, event: "eof" };
                }

                this.buffer += this.decoder.decode(value, { stream: true });

                continue;
            }

            const block = this.buffer.slice(0, separator);

            this.buffer = this.buffer.slice(separator + 2);

            const parsed = parseSseBlock<Data>(block);

            if (parsed !== undefined) {
                return parsed;
            }
        }
    }
}
