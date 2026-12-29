/** Identifies what an archive read was made for, so rows fetched under one selection never show under another. */
export const archiveContextKey = (context: { deploymentId: string; errorOnly: boolean; from: number; to: number }): string =>
    [context.deploymentId, context.errorOnly, context.from, context.to].join(":");
