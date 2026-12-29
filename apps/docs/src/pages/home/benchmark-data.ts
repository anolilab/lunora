/**
 * Results of the raw HTTP benchmark shown on the landing page.
 *
 * Every row comes from one run of one suite on one machine: replace the whole
 * file when it is rerun, never a single row. The slower Lunora rows stay in,
 * because a table that only lists wins tells a reader nothing.
 */

interface BenchmarkRow {
    /** Requests per second: a freshly serialized JSON object. */
    json: number;
    name: string;
    /** Requests per second: a path parameter and a query string, echoed as JSON. */
    params: number;
    /** Requests per second: a JSON body, parsed and echoed. */
    post: number;
    runtime: "Bun" | "Node";
    subject?: boolean;
}

const BENCHMARK_ROWS: BenchmarkRow[] = [
    { json: 315_391, name: "Hyper", params: 320_472, post: 239_696, runtime: "Bun" },
    { json: 308_082, name: "Elysia", params: 265_747, post: 204_336, runtime: "Bun" },
    { json: 235_287, name: "Hono", params: 232_215, post: 194_819, runtime: "Bun" },
    { json: 117_669, name: "Fastify", params: 143_106, post: 109_531, runtime: "Node" },
    { json: 104_942, name: "Express", params: 64_762, post: 67_528, runtime: "Node" },
    { json: 64_696, name: "Lunora", params: 60_038, post: 50_124, runtime: "Bun", subject: true },
    { json: 34_674, name: "Lunora", params: 32_638, post: 24_451, runtime: "Node", subject: true },
];

const BENCHMARK_METHOD =
    "Median of five 3-second runs, one server process, 64 connections. Bun 1.5.0 and Node 26.15.1 in a 6-core Linux container on an Apple M5 Max, 29 December 2026. Lunora runs as a self-hosted server here, not on Cloudflare.";

export type { BenchmarkRow };
export { BENCHMARK_METHOD, BENCHMARK_ROWS };
