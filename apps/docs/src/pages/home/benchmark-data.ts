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
    { json: 194_772, name: "Hyper", params: 182_221, post: 155_733, runtime: "Bun" },
    { json: 187_691, name: "Elysia", params: 165_114, post: 140_659, runtime: "Bun" },
    { json: 178_272, name: "Hono", params: 162_541, post: 142_879, runtime: "Bun" },
    { json: 125_168, name: "Fastify", params: 118_767, post: 92_060, runtime: "Node" },
    { json: 86_214, name: "Express", params: 78_021, post: 55_988, runtime: "Node" },
    { json: 74_701, name: "Lunora", params: 69_658, post: 48_020, runtime: "Bun", subject: true },
    { json: 25_816, name: "Lunora", params: 21_207, post: 17_499, runtime: "Node", subject: true },
];

const BENCHMARK_METHOD =
    "Median of five 5-second runs, one server process, 64 connections. Bun 1.5.0 and Node 26.13.1 on an idle Linux machine with an AMD Ryzen 5 7500F, 29 December 2026. Lunora runs as a self-hosted server here, not on Cloudflare.";

export type { BenchmarkRow };
export { BENCHMARK_METHOD, BENCHMARK_ROWS };
