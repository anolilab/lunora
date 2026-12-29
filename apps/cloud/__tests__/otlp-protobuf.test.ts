import { describe, expect, it } from "vitest";

import { decodeLogRecords, decodeMetricPoints, decodeObservations } from "../src/telemetry/otlp";
import { decodeLogsPayloadProto, decodeMetricsPayloadProto, decodeTracePayloadProto } from "../src/telemetry/otlp-protobuf";

// ── A minimal protobuf encoder, just enough to build OTLP fixtures ────────────

const varint = (value: number): number[] => {
    const out: number[] = [];
    let remaining = value;

    do {
        // Low 7 bits, plus the continuation flag while more groups follow —
        // written arithmetically to mirror the decoder it feeds.
        const group = remaining % 0x80;

        remaining = Math.floor(remaining / 0x80);
        out.push(remaining > 0 ? group + 0x80 : group);
    } while (remaining > 0);

    return out;
};

const tag = (field: number, wire: number): number[] => varint(field * 8 + wire);

/** Length-delimited (wire 2): tag, length, bytes. */
const lenField = (field: number, bytes: number[]): number[] => [...tag(field, 2), ...varint(bytes.length), ...bytes];

const stringField = (field: number, value: string): number[] => lenField(field, [...new TextEncoder().encode(value)]);

const varintField = (field: number, value: number): number[] => [...tag(field, 0), ...varint(value)];

const fixed64Field = (field: number, value: bigint): number[] => {
    const buffer = new Uint8Array(8);
    new DataView(buffer.buffer).setBigUint64(0, value, true);

    return [...tag(field, 1), ...buffer];
};

const doubleField = (field: number, value: number): number[] => {
    const buffer = new Uint8Array(8);
    new DataView(buffer.buffer).setFloat64(0, value, true);

    return [...tag(field, 1), ...buffer];
};

/** A KeyValue with a string AnyValue. */
const stringAttribute = (key: string, value: string): number[] => lenField(9, [...stringField(1, key), ...lenField(2, stringField(1, value))]);

describe(decodeTracePayloadProto, () => {
    it("round-trips a worker span through the wire decoder into an observation", () => {
        const traceId = Array.from({ length: 16 }, (_unused, index) => index + 1); // 0102…10
        const spanId = [0xaa, 0xbb, 0xcc, 0xdd, 0x11, 0x22, 0x33, 0x44];

        const span = [
            ...lenField(1, traceId), // trace_id (bytes)
            ...lenField(2, spanId), // span_id (bytes)
            ...stringField(5, "messages:send"), // name
            ...fixed64Field(7, 1_700_000_000_000_000_000n), // start_time_unix_nano
            ...fixed64Field(8, 1_700_000_000_100_000_000n), // end_time_unix_nano
            ...stringAttribute("lunora.function_path", "messages:send"),
            ...lenField(15, varintField(3, 1)), // status { code = 1 }
        ];

        const scopeSpans = [...lenField(1, stringField(1, "@lunora/runtime")), ...lenField(2, span)];
        const resourceSpans = [...lenField(2, scopeSpans)];
        const payload = new Uint8Array(lenField(1, resourceSpans));

        const decoded = decodeTracePayloadProto(payload);
        const [observation] = decodeObservations(decoded);

        expect(observation).toMatchObject({
            durationMs: 100,
            endedAt: 1_700_000_000_100,
            functionPath: "messages:send",
            kind: "worker",
            level: "info",
            spanId: "aabbccdd11223344",
            startedAt: 1_700_000_000_000,
            traceId: "0102030405060708090a0b0c0d0e0f10",
        });
    });

    /**
     * Guards the arithmetic form of the varint reader. Every field so far fits in
     * a single 7-bit group, so a decoder that mishandled continuation bytes would
     * still pass the round-trip above. A name past 127 bytes forces the
     * length prefix into two groups, and the trace/span ids prove the hex
     * encoding survives bytes on both sides of 0x0f.
     */
    it("decodes a multi-group varint length and both hex nibble ranges", () => {
        const longName = "n".repeat(300);
        // A repeating low/high nibble pair: covers both halves of the byte
        // without a high-entropy literal in the expectation below.
        const traceId = Array.from({ length: 16 }, (_unused, index) => (index % 2 === 0 ? 0x0f : 0xf0));
        const spanId = [0x0f, 0xf0, 0x01, 0x10, 0x7f, 0x80, 0x00, 0xff];

        const span = [
            ...lenField(1, traceId),
            ...lenField(2, spanId),
            ...stringField(5, longName),
            ...fixed64Field(7, 1_700_000_000_000_000_000n),
            ...fixed64Field(8, 1_700_000_000_000_000_000n),
        ];
        const payload = new Uint8Array(lenField(1, lenField(2, [...lenField(1, stringField(1, "@lunora/runtime")), ...lenField(2, span)])));

        const [observation] = decodeObservations(decodeTracePayloadProto(payload));

        expect(observation?.name).toBe(longName);
        expect(observation?.spanId).toBe("0ff001107f8000ff");
        expect(observation?.traceId).toBe("0ff0".repeat(8));
    });

    it("decodes a negative int64 attribute as a negative, not as its unsigned two's complement", () => {
        // A protobuf `int64` writes a negative as the ten-byte varint of its 64-bit two's complement.
        const int64Varint = (value: bigint): number[] => {
            const out: number[] = [];
            let remaining = BigInt.asUintN(64, value);

            do {
                const group = Number(remaining % 0x80n);

                remaining /= 0x80n;
                out.push(remaining > 0n ? group + 0x80 : group);
            } while (remaining > 0n);

            return out;
        };
        const intAttribute = (key: string, value: bigint): number[] =>
            lenField(9, [...stringField(1, key), ...lenField(2, [...tag(3, 0), ...int64Varint(value)])]);

        const span = [
            ...lenField(1, Array.from<number>({ length: 16 }).fill(1)),
            ...lenField(2, Array.from<number>({ length: 8 }).fill(2)),
            ...intAttribute("minus.one", -1n),
            ...intAttribute("min.int64", -(2n ** 63n)),
            ...intAttribute("positive", 42n),
        ];
        const payload = new Uint8Array(lenField(1, lenField(2, lenField(2, span))));

        const [resourceSpans] = decodeTracePayloadProto(payload).resourceSpans ?? [];
        const attributes = resourceSpans?.scopeSpans?.[0]?.spans?.[0]?.attributes ?? [];

        expect(attributes.map((attribute) => [attribute.key, attribute.value?.intValue])).toStrictEqual([
            ["minus.one", "-1"],
            ["min.int64", "-9223372036854775808"],
            ["positive", "42"],
        ]);
    });
});

describe(decodeMetricsPayloadProto, () => {
    it("round-trips a sum metric through the wire decoder into a metric point", () => {
        // NumberDataPoint { as_double = 4 (fixed64 double), time_unix_nano = 3 }
        const dataPoint = [...doubleField(4, 42.5), ...fixed64Field(3, 1_700_000_000_000_000_000n)];
        // Sum { data_points = 1 }
        const sum = lenField(1, dataPoint);
        // Metric { name = 1, sum = 7 }
        const metric = [...stringField(1, "queue.depth"), ...lenField(7, sum)];
        const scopeMetrics = lenField(2, metric);
        const resourceMetrics = lenField(2, scopeMetrics);
        const payload = new Uint8Array(lenField(1, resourceMetrics));

        const [point] = decodeMetricPoints(decodeMetricsPayloadProto(payload));

        expect(point).toMatchObject({ kind: "sum", name: "queue.depth", value: 42.5 });
    });
});

describe(decodeLogsPayloadProto, () => {
    const logEntry = (record: number[]) => decodeLogRecords(decodeLogsPayloadProto(new Uint8Array(lenField(1, lenField(2, lenField(2, record))))))[0];

    it("dates a record that only carries its observed time by it, as the JSON path does", () => {
        const body = lenField(5, stringField(1, "hello"));
        const observed = fixed64Field(11, 1_700_000_000_123_000_000n);

        expect(logEntry([...body, ...observed])).toMatchObject({ createdAt: 1_700_000_000_123 });
        // The event's own time wins when both are there.
        expect(logEntry([...fixed64Field(1, 1_600_000_000_000_000_000n), ...body, ...observed])).toMatchObject({ createdAt: 1_600_000_000_000 });
    });
});

describe("protobuf decoder hardening", () => {
    it("throws (→ 400) on an unterminated varint instead of consuming the whole buffer", () => {
        // A body of all-0xFF bytes is one never-terminating varint — the 10-byte
        // cap must reject it rather than build an O(n²) BigInt (CPU-exhaustion DoS).
        const bomb = new Uint8Array(1024).fill(0xff);

        // This message is ours and asserted deliberately: it is the varint bomb guard.
        expect(() => decodeTracePayloadProto(bomb)).toThrow(/malformed OTLP protobuf/u);
    });

    it("throws (→ 400) on a body cut short inside a length-delimited field, so its sender retries", () => {
        const resourceSpans = lenField(1, [...lenField(2, [...stringField(1, "span-name")])]);
        const truncated = new Uint8Array(resourceSpans.slice(0, -3));

        expect(() => decodeTracePayloadProto(truncated)).toThrow(/runs past end/u);
    });

    it("throws on a fixed-width field cut short", () => {
        expect(() => decodeTracePayloadProto(new Uint8Array([...tag(9, 1), 1, 2]))).toThrow(/runs past end/u);
    });

    it("decodes an empty body to an empty payload", () => {
        expect(decodeTracePayloadProto(new Uint8Array())).toStrictEqual({ resourceSpans: [] });
    });
});
