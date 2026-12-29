import { getBenchConfig } from "../../tools/get-bench-config";
import { driverAliases } from "./vitest.config";

export default getBenchConfig({ resolve: { alias: driverAliases } });
