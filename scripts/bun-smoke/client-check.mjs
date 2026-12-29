/**
 * Talk to a running Lunora server as an app does, with the scaffold's installed `@lunora/client`: a mutation and a query over HTTP,
 * and a subscription that has to receive the write over its WebSocket.
 */
const messages = { list: { __lunoraRef: "messages:list" }, send: { __lunoraRef: "messages:send" } };

export const expectEqual = (actual, expected, what) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }

    console.log("    ok: %s", what);
};

/** What `messages:list` returns for `channelId`, asked for without a client. */
export const listMessages = async (url, channelId) => {
    const response = await fetch(`${url}/_lunora/rpc`, {
        body: JSON.stringify({ args: { channelId }, functionPath: "messages:list" }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

    return (await response.json()).result;
};

/** Whether a WebSocket frame is a subscription's result holding the message `text`. The channel's name holds it too. */
const deliversMessage = (frame, text) => {
    const { data, type } = JSON.parse(frame);

    return type === "data" && data.messages.some((message) => message.text === text);
};

/** Resolves with the texts in `channelId` once `text` is among them. */
const received = (client, channelId, text) =>
    new Promise((resolve, reject) => {
        client.subscribe(
            messages.list,
            { channelId },
            (value) => {
                const texts = value.messages.map((message) => message.text);

                if (texts.includes(text)) {
                    resolve(texts);
                }
            },
            { onError: reject },
        );
    });

export const checkClient = async (project, url, text) => {
    const { LunoraClient } = await import(Bun.resolveSync("@lunora/client", project));
    // Counted on the socket itself, so an answer the client polled over HTTP does not pass.
    let pushes = 0;

    class CountingWebSocket extends WebSocket {
        constructor(...parameters) {
            super(...parameters);
            this.addEventListener("message", (event) => {
                pushes += deliversMessage(event.data, text) ? 1 : 0;
            });
        }
    }

    const writer = new LunoraClient({ url });
    const reader = new LunoraClient({ url, WebSocket: CountingWebSocket });
    const channelId = `smoke-${text}`;

    try {
        const pushed = received(reader, channelId, text);

        await writer.mutation(messages.send, { channelId, text });
        expectEqual(
            (await writer.query(messages.list, { channelId })).messages.map((message) => message.text),
            [text],
            "a mutation, read back by a query over HTTP",
        );
        expectEqual(await pushed, [text], "a subscription received the write");

        if (pushes === 0) {
            throw new Error("the subscription's data did not arrive over a WebSocket");
        }

        console.log("    ok: it came over the WebSocket");
    } finally {
        writer.close();
        reader.close();
    }
};
