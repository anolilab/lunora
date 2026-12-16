import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// The page and the Lunora worker share one origin through this proxy, so the socket needs no CORS setup.
export default {
    root: here,
    server: {
        port: 5180,
        strictPort: true,
        proxy: {
            "/_lunora": { target: "http://localhost:8787", changeOrigin: true, ws: true },
        },
    },
};
