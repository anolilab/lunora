/// Protocol-conformance suite: drives the Dart SDK against the shared golden
/// fixtures in `protocol/fixtures/`, the same files the TypeScript client and
/// every sibling port are tested against.
///
/// A plain `main()` rather than a `package:test` suite, matching the java and
/// kotlin legs. `package:test` is not in the SDK, so depending on it would make
/// this package's `dart pub get` reach pub.dev — and the transport is defined to
/// have no dependencies at all (see `pubspec.yaml`). The end of `main` is the
/// after-all hook the manifest check needs, which is the one thing XCTest and
/// libtest could not give the swift and rust ports.
///
/// The cases live beside this file, one module per area; this one is the runner.
///
/// Run it with `dart run test/conformance.dart`, or through `sdks/run-all.sh`.
library;

import 'dart:convert';
import 'dart:io';

import 'frame_cases.dart';
import 'frame_replay_cases.dart';
import 'harness.dart';
import 'key_cases.dart';
import 'model_cases.dart';
import 'offline_cases.dart';
import 'optimistic_cases.dart';
import 'pacing_cases.dart';
import 'replay_cases.dart';
import 'retry_cases.dart';
import 'rpc_cases.dart';
import 'socket_cases.dart';
import 'wire_cases.dart';

// ─── Entry point ─────────────────────────────────────────────────────────────

Future<void> main() async {
  // Red until proven green, because Dart's failure mode here is silence: an
  // abandoned `main()` — a case awaiting a future nothing completes — drains the
  // event loop and exits 0 having printed nothing, which is exactly how this
  // suite once reported PASS with 16 of its 69 cases run. `exitCode` is the
  // status the VM uses when it falls off the end, so setting it here means every
  // path that does not reach the bottom of this function is a failure.
  exitCode = 1;

  await run(caseWireCodecRoundTrip);
  await run(caseUndefinedIsDistinctFromNull);
  await run(caseOverLongBigIntRejected);
  await run(caseMalformedValuesRejected);
  await run(caseDepthCapEnforced);
  await run(caseExactIntegerRangeEnforced);
  await run(caseStableWireKeyFixtures);
  await run(caseFormatNumberMatchesEcmaScript);
  await run(caseKeyOrderMatchesUtf16);
  await run(caseStringEscapingMatchesJsonStringify);
  await run(caseErrorCauseRoundTrips);
  await run(caseEmptyShardKeyIsOmitted);
  await run(caseRpcRequestBodies);
  await run(caseRpcResponses);
  await run(caseNon2xxWithoutErrorEnvelopeFails);
  await run(caseClientFrameBuilders);
  await run(caseServerFrameConsumer);
  await run(casePageDeltaFramesMergeIntoTheBase);
  await run(caseUnmergeableRowDeltaKeepsThePreviousValue);
  await run(casePoisonedSubscriptionFreezesTheResumeCursor);
  await run(casePageDeltaRunIsHeldUntilItsLastFrame);
  await run(caseUndecodableRunFrameFreezesTheSubscription);
  await run(caseIdentityChangeEvictsTheBaseAndThePoison);
  await run(casePoisonedSubscriptionStaysFrozenWhenTheResendCannotRun);
  await run(casePoisonedSubscriptionStaysFrozenWhenTheResendThrows);
  await run(caseSubscriptionStreamYieldsFrameValuesInOrder);
  await run(caseShapeSubscribeFrame);
  await run(caseShapeSubscriptionsResendAfterReconnect);
  await run(caseDetachedSubscriptionIsHeldUntilReattach);
  await run(caseRefusedPayloadReachesTheSubscriptionNotTheReadLoop);
  await run(casePokeSequenceMaterialisesRows);
  await run(casePokePartsDoNotApplyBeforePokeEnd);
  await run(caseResetPokeReplacesTheView);
  await run(caseIdentitySwitchBlanksTheDisplayedQueryValue);
  await run(caseIdentitySwitchDropsThePendingLayers);
  await run(caseIdentitySwitchEvictsEverythingEvenWhenAShapeCallbackThrows);
  await run(caseShapeDeletesKeepSurvivorOrder);
  await run(casePendingPokeBuffersAreBounded);
  await run(caseWireValuePassesModelJsonThrough);
  await run(caseWatchStreamUnsubscribesOnCancel);
  await run(caseWatchSupportsManyListenersAndReListening);
  await run(caseCallsAfterCloseFailFast);
  await run(caseReplayCarriesTheIssuingClientId);
  await run(caseRestoredWriteKeepsItsOriginalClientId);
  await run(caseHydrateAfterConnectingStillReplays);
  await run(caseCloseDuringAFlushSettlesDrainedWrites);
  await run(caseRestoredWriteVerdictsReachTheObserver);

  await run(caseSubscriptionRetryFiresOneColdResubscribeAtTheHint);
  await run(caseSubscriptionRetryLeavesTheErrorCallbackAsBefore);
  await run(caseSubscriptionRetryLaterHintReplacesThePendingOne);
  await run(caseSubscriptionRetryCancelledByAnsweringFrames);
  await run(caseSubscriptionRetryIgnoresFramesWithoutAValidHint);
  await run(caseSubscriptionRetryCancelledByUnsubscribeSocketAndClose);
  await run(caseSubscribeRefusedForRateIsRetriedAtTheHint);
  await run(caseSubscriptionRetryClampedToMaxRetryAfter);
  await run(caseSubscriptionRetryFailedWriteKeepsUnsentRetriesDue);
  await run(caseSubscriptionRetryCancelledByAnOwedLeaveIsNotSent);
  await run(caseSubscriptionRetryCallDuringTheOwedFlushLeavesTheDueRetryToIt);
  await run(caseSubscriptionRetryDetachMidBatchStopsRetries);
  await run(caseSubscriptionRetryDeadlineIsOnThePublicClock);
  await run(caseSubscriptionRetryKeptByAnUndecodableDelta);
  await run(caseSubscriptionRetryKeptByASettledThatCutsOffARun);
  await run(caseSubscriptionRetryLateHintAfterDetachOrCloseSchedulesNothing);

  await run(casePacingOnlyTheWindowGoesOutUntilAReplyArrives);
  await run(casePacingAnyFrameBearingTheIdLetsTheNextOneOut);
  await run(casePacingEverySubscriptionGoesOutOnceInSubscribeOrder);
  await run(casePacingUnsubscribeSkipsAQueuedOneAndFreesAnOutstandingOne);
  await run(casePacingAnUnansweredOneStopsHoldingItsSlotAfterTheTimeout);
  await run(casePacingAReconnectMidDrainStartsAFreshWindow);
  await run(casePacingAQueuedOneCarriesTheCursorItHasWhenItGoesOut);
  await run(casePacingAFailedPacedSendFromAFrameDoesNotThrow);
  await run(casePacingAFailedSendPutsTheUnsentOnesBackInLine);
  await run(casePacingAFailedUnsubscribeWriteStillSendsTheBatchItFreed);
  await run(casePacingARetryAcrossASocketSwapLeavesTheNewQueueAlone);
  await run(casePacingAQueuedOneWhoseArgsNoLongerEncodeDoesNotStallTheRest);
  await run(casePacingTheCallersResendThrowsForArgsThatNoLongerEncode);
  await run(casePacingShapeSubscriptionsAreNotPaced);
  await run(casePacingAQueuedOneStaysFrozenWhileAnEarlierOneIsWritten);
  await run(casePacingAReplyDuringTheFirstWindowDoesNotJumpTheQueue);
  await run(casePacingASocketReplacedMidWindowGetsNoMoreOfIt);
  await run(casePacingAReplacedSocketsLateFrameIsIgnored);
  await run(casePacingAFrameIsAppliedBeforeThePumpItFreedCanReplaceTheSocket);
  await run(casePacingShapesDoNotFollowAQueryWriteThatReplacedTheSocket);

  await run(caseFrameReplayMatchesReference);

  // The shared golden scenarios in protocol/fixtures/offline-optimistic.json,
  // which every port asserts the same values from — the manifest names below
  // are covered here.
  await run(caseGoldenOptimisticRebase);
  await run(caseGoldenOptimisticCommitCursorDrop);
  await run(caseGoldenOptimisticSettledFrameDrop);
  await run(caseGoldenOptimisticDecliningLayerSkipped);
  await run(caseGoldenOptimisticConfirmWithoutCursor);
  await run(caseGoldenOptimisticConstantMask);
  await run(caseGoldenOptimisticRollback);
  await run(caseGoldenOptimisticCursorlessFrame);
  await run(caseGoldenOfflineQueueFifo);
  await run(caseGoldenOfflineQueueShardDrain);
  await run(caseGoldenOfflineFlushBatchesMultipleWrites);
  await run(caseGoldenBatchEntryCapMatchesProtocol);
  await run(caseGoldenOfflineQueueRequeue);
  await run(caseGoldenOfflineQueueClear);
  await run(caseGoldenOfflineQueueOverflow);
  await run(caseGoldenOfflineQueuePrecondition);
  await run(caseGoldenOfflineQueueHydrate);
  await run(caseGoldenOfflineQueueHydrateOverflow);
  await run(caseGoldenOfflineQueueHydrateStale);
  await run(caseGoldenOfflineQueueIdentityGate);
  await run(caseGoldenOfflineFlushReplay);
  await run(caseGoldenOfflineFlushUnencodableWrite);
  await run(caseTypedArgsSurviveASerialisingStore);
  await run(caseUndecodableRecordSettlesRejected);
  await run(caseBatchSplitsOnPayloadTooLarge);
  await run(caseThrowingObserverStillCompletesAwaiter);
  await run(caseLoneQueuedWriteSurvivesAnEnvelopeLess502);
  await run(caseRateLimitedReplayRequeuesAndDefers);
  await run(caseRateLimitedBatchSlotIsTransient);
  await run(caseTransientRefusalOnAHealthySocketIsRetried);
  await run(caseRetryFlushIsGatedOnTheToken);
  await run(caseRetryTimerIsCancelledOnDisconnectAndClose);
  await run(caseCancelledRetryDoesNotSkipTheRateLimitWindow);
  await run(caseEmptyShardKeyRoutesToDefault);
  await run(caseUndecodableResultSettlesCommitted);
  await run(caseReplayClassifiesSingleAndBatchAlike);
  await run(caseBatchSplitsOnEnvelopelessPayloadTooLarge);
  await run(caseHeldWriteReplaysAfterTokenRefresh);
  await run(caseTokenChangeGatesHeldWrites);
  await run(caseTokenSwappedMidFlushDoesNotCarryTheRest);
  await run(caseHeldWritesAreReported);
  await run(caseUnexpectedFailureRequeuesUnsettledWrites);
  await run(caseShapePokeWithUndecodableRowIsRefusedWhole);
  await run(caseMalformedFramesAreIgnoredWithoutRaising);
  await run(caseRpcUnreadableSuccessBodyRaisesSdkError);
  await run(caseSubscriptionStreamEndsOnClose);
  await run(caseIdentityChangeEvictsPreviousSession);
  await run(caseAuthTokenRedactedWhenPrinted);

  await run(caseOptimisticLayerRebasesOntoAServerFrame);
  await run(caseOptimisticLayerDropsOnItsCommitCursor);
  await run(caseSettledFrameDropsAConfirmedLayer);
  await run(caseOptimisticLayerRollsBackOnFailure);
  await run(caseOptimisticUpdatePatchesManyQueries);
  await run(caseThrowingOptimisticUpdateUnwindsOnlyItsOwnWrites);
  await run(caseFirstNullValueIsDelivered);

  await run(caseQueuedWritesReplayInOrderOnReconnect);
  await run(caseQueuedWriteKeepsItsOverlayUntilReplay);
  await run(caseQueueOverflowDropsTheOldest);
  await run(caseTransportFailureRequeuesTheRestInOrder);
  await run(caseCodedErrorIsTerminal);
  await run(caseBatchSlotsAreClassifiedIndependently);
  await run(caseBatchMissingSlotIsRetried);
  await run(caseWholeBatchRejectionIsTerminal);
  await run(casePreconditionFailureDiscardsBeforeReplay);
  await run(caseOnlineOnlyRefusedWhenDisconnected);
  await run(caseOnlineOnlyRefusedWhenDisconnectedInCallback);
  await run(caseOnlineOnlySendsWhenConnected);
  await run(caseOnlineOnlyTransportFailureRefused);
  await run(caseOnlineOnlyLeavesNormalWritesQueued);
  await run(caseHydrateRestoresAheadOfThisSession);
  await run(caseIdentityChangeDiscardsQueuedWrites);
  await run(caseTokenWithoutIdentityIsRefused);
  await run(caseReconnectDuringAFlushIsNotLost);
  await run(caseCloseRejectsPendingWrites);

  await run(caseConnectFrameFirstAndCarriesSessionToken);
  await run(caseWsUrlCarriesOnlyTheAdminTicket);
  await run(caseAttachSocketCarriesConnectionContext);
  await run(caseCloseCodesDriveTokenExpiry);
  await run(caseWhisperFramesJoinSendAndDeliver);
  await run(caseWhisperTopicsRejoinAfterReconnect);
  await run(caseClosedRoomRefusesSends);
  await run(caseTopicRefusalReachesOnlyThatTopicsOnError);
  await run(caseTopicRefusalReachesALaterListenerUntilTheTopicIsLeft);
  await run(caseFailedJoinTakesItsRegistrationWithIt);
  await run(caseFailedJoinThatReachedTheSocketIsLeft);
  await run(caseRefusalSkipsARegistrationAnEarlierCallbackClosed);
  await run(caseRefusalSkipsRegistrationsOfAClientAnEarlierCallbackClosed);
  await run(caseDeferredJoinFailureSkipsARegistrationAnEarlierCallbackClosed);
  await run(caseDeferredJoinFailureSkipsARegistrationOpenedAfterIt);
  await run(caseFailedJoinLeavesTheTopicAReplacementRejoined);
  await run(caseFailedLeaveAfterAFailedJoinRethrowsTheJoinError);
  await run(caseOwedLeaveIsWrittenBeforeTheNextFrameOnTheSocket);
  await run(caseJoinSupersedesAnOwedLeave);
  await run(caseJoinMadeWhileAnOwedLeaveIsWrittenFollowsIt);
  await run(caseOwedFlushDueDuringADrainKeepsItsDeadline);
  await run(caseNewSocketDropsTheOwedLeaves);
  await run(caseEachFrameWritesOneOwedLeaveInTurn);
  await run(caseFrameWhoseOwedLeaveReplacedTheSocketIsNotWrittenOnIt);
  await run(caseFrameWrittenFromInsideAnOwedLeaveFollowsIt);
  await run(caseReplacementSocketWritesItsOwnOwedLeaveWhileTheOldOneWrites);
  await run(caseRoomClosedBehindItsQueuedJoinIsLeftAfterIt);
  await run(caseQueuedJoinThatThrowsCountsAsFailed);
  await run(caseQueuedFramesStopAtARetiredSocket);
  await run(caseQueuedLeaveThatThrowsForAClosedRoomIsOwed);
  await run(caseQueuedQuerySubscribeThatThrowsIsDueForRetry);
  await run(caseWhisperWrittenDuringAnOwedLeaveIsReportedUnsent);
  await run(caseQueuedLeaveThatThrowsIsWrittenAgainBeforeTheNextQueuedJoin);
  await run(caseShapeClosedBehindItsQueuedSubscribeIsNotSubscribed);
  await run(caseQueuedResendKeepsItsQueryFrozen);
  await run(caseQueuedResendThatThrowsIsRetried);
  await run(caseResendBehindAnOwedLeaveKeepsItsCursor);
  await run(caseOldStreamFramesLeaveAReplayHeldBehindAnOwedLeaveAlone);
  await run(caseReplayThatThrowsAfterAnOldStreamFrameWasDroppedKeepsItsQueryFrozen);
  await run(caseReplayThatThrowsAfterAnOldStreamDeltaAppliedAsksForASnapshot);
  await run(caseHeldReplayThatThrowsAfterAnIdentityChangeIsRebuiltCold);
  await run(caseReplayThatThrowsAfterASnapshotKeepsTheSnapshotsCursor);
  await run(caseReplayThatThrowsAfterAnIdentityChangeIsRebuiltCold);
  await run(caseQueuedReplayThatThrowsAfterAnOldStreamFrameWasDroppedKeepsItsQueryFrozen);
  await run(caseReplayThatThrowsAfterItsCleanupDroppedAFrameIsWrittenAtTheRetryDeadline);
  await run(caseFrameForAQueuedResendKeepsItsSlot);
  await run(caseQueuedShapeSubscribeThatThrowsReachesItsErrorCallback);
  await run(caseQueuedUnsubscribeThatThrowsIsWrittenFirst);
  await run(caseQueuedResendKeepsItsSlotPastItsAckDeadline);
  await run(caseOwedUnsubscribeThatReplacesTheSocketKeepsTheFrameOffIt);
  await run(caseDrainWritesAnOwedUnsubscribeBeforeAQueuedSubscribe);
  await run(caseQueuedResendStaysFrozenWhileAnOwedUnsubscribeGoesAhead);
  await run(caseResendBehindAnOwedUnsubscribeStaysFrozen);
  await run(caseOwedUnsubscribeGoesOutAtItsRetryDeadline);
  await run(caseOwedLeaveThatThrowsAtItsRetryDeadlineIsTriedAgain);
  await run(caseFrameForAQueuedResendThatThrewKeepsItsSlot);
  await run(caseOwedFlushThatReplacesTheSocketLeavesTheReplacementsRetry);
  await run(caseOwedFramePaidByALaterFrameTakesItsDeadlineWithIt);
  await run(caseOwedFrameOnAReplacementSocketGetsAFreshDeadline);
  await run(caseQueuedJoinFailureStopsAtAReplacedSocket);
  await run(caseRefusalFromAReplacedSocketReachesNobody);
  await run(caseFailedJoinIsRetriedForAListenerThatJoinedDuringIt);
  await run(caseListenerJoiningDuringTheCompensatingLeaveEndsTheTopicJoined);
  await run(caseListenerClosedDuringTheCorrectiveJoinEndsTheTopicLeft);
  await run(caseFailedDeferredJoinIsReportedAndRetriedByTheNextListener);
  await run(caseRoomSendDoesNotOvertakeAJoinWaitingForALeave);
  await run(caseRetriedJoinDoesNotReplayTheFailedAttemptsRefusal);
  await run(caseRefusalOfARetriedJoinIsHeardOnce);
  await run(caseJoinFailureOnAReplacedSocketIsNotReported);
  await run(caseFailedLeaveLeavesTheTopicToBeJoinedAgain);
  await run(caseOnlyNotImplementedIsATopicVerdict);
  await run(caseTopicCapRefusalReachesEveryTopicUntilItIsLeft);
  await run(caseThrowingOnErrorDoesNotStopTheCapRefusalOrTheNextFrame);
  await run(caseThrowingWhisperListenerDoesNotEndDispatch);
  await run(caseFailedConnectLeavesTheClientOffline);
  await run(caseSupersededAttachWritesNoMoreJoins);
  await run(caseTopicRegisteredDuringConnectIsJoined);
  await run(caseCloseDuringConnectLeavesTheClientClosed);

  // The after-all hook. Adding a name to protocol/conformance-cases.json turns
  // this leg red until a case actually executes under it — the evidence is the
  // `covers` call inside the case, never a list of names this file claims.
  final manifest = jsonDecode(File('${protocolDirectory.path}/conformance-cases.json').readAsStringSync()) as Map<String, Object?>;
  final required = (manifest['required'] as List<Object?>).cast<String>();

  check(required.isNotEmpty, 'the manifest must list at least one required case');

  for (final name in required) {
    check(covered.contains(name), 'protocol/conformance-cases.json requires case $name, which this run did not exercise');
  }

  if (failures.isEmpty) {
    exitCode = 0;
    stdout.writeln('PASS  $executed cases, covering all ${required.length} in the shared manifest');
    await stdout.flush();
    // Explicitly, rather than falling off the end: a case that leaves a client
    // connected with a write the server keeps refusing leaves its retry timer
    // armed, exactly as it would in an app, and a live Timer keeps the VM up.
    exit(0);
  }

  for (final failure in failures) {
    stderr.writeln('FAIL  $failure');
  }

  exit(1);
}
