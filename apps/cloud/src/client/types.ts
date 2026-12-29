import type { Id } from "../../lunora/_generated/dataModel";

/** Shared id aliases so the client components don't repeat the generic. */
export type OrgId = Id<"organizations">;
export type ProjectId = Id<"projects">;
export type DeploymentId = Id<"deployments">;
export type CellId = Id<"cells">;
export type BoxId = Id<"boxes">;
export type CloudflareAccountId = Id<"cloudflareAccounts">;
