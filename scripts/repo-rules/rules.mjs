import { adminFetchWithoutAssertOpen } from "./admin-client-rules.mjs";
import { ciFilterOmitsCheckerInput } from "./ci-rules.mjs";
import { docFlagNotInCommand } from "./cli-docs-rules.mjs";
import { quotedKeyBlindLookup } from "./codegen-rules.mjs";
import { unclosedCodeFence } from "./docs-fence-rules.mjs";
import {
    agentsWithoutClaudeLink,
    anyRejection,
    cachedRejection,
    detachedJsdoc,
    disableWithoutReason,
    fetchWithoutDeadline,
    isSource,
    longAgentsItem,
    pipeToQuietGrep,
    privatePlanPath,
} from "./general-rules.mjs";
import { guessableTempFile, localeSortInOutput, paymentWithoutIdempotencyKey, unwiredCheckScript } from "./lunora-rules.mjs";
import { sdkWithoutFixture } from "./sdk-rules.mjs";
import { lockfileSplitsContextPackage, unpinnedBuildInput } from "./supply-rules.mjs";
import { fakeTimersNotRestored, tempDirectoryNotRemoved } from "./test-rules.mjs";
import { liveRegionMountedWithMessage } from "./web-rules.mjs";

/** Every rule of this repository. A new one needs a case in `rules.test.mjs`; `check.mjs --update` records what it finds today. */
export default [
    adminFetchWithoutAssertOpen,
    agentsWithoutClaudeLink,
    anyRejection,
    cachedRejection,
    ciFilterOmitsCheckerInput,
    detachedJsdoc,
    disableWithoutReason,
    docFlagNotInCommand,
    fakeTimersNotRestored,
    fetchWithoutDeadline(
        (path) => isSource(path) && !/\.[jt]sx$|(?:^|\/)(?:client|components|e2e|examples|features|pages|routes|scripts|templates|tools)\//u.test(path),
    ),
    guessableTempFile,
    liveRegionMountedWithMessage,
    localeSortInOutput,
    lockfileSplitsContextPackage,
    longAgentsItem,
    paymentWithoutIdempotencyKey,
    pipeToQuietGrep,
    privatePlanPath("lunora"),
    quotedKeyBlindLookup,
    sdkWithoutFixture,
    tempDirectoryNotRemoved,
    unclosedCodeFence,
    unpinnedBuildInput,
    unwiredCheckScript,
];
