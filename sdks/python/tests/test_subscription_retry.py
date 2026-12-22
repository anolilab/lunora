"""A subscription error's ``retryAfterMs`` schedules one cold re-subscribe, pulled by the caller.

Driven through the port's own calls against ``subscriptionRetry`` in
``protocol/fixtures/ws-frames.json``. The timer that calls
``retry_due_subscriptions`` on a live socket is covered in ``test_connect_and_run.py``.
"""

from __future__ import annotations

import json
import os
import sys
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from lunora.client import LunoraClient, SubscriptionError, build_subscribe_frame, build_unsubscribe_frame, build_whisper_unsubscribe_frame
from lunora.wire import TAG
from tests._fixtures import load
from tests._manifest import covers
from tests.test_socket_session import _ReleaseHookedLock

RETRY = load("ws-frames.json")["subscriptionRetry"]
LIMITED = load("ws-frames.json")["rateLimitRetry"]
SHAPE = load("ws-frames.json")["shape"]
FAR_FUTURE = 3600.0
# Bounds every wait on another thread, so a regression fails the test instead of hanging the suite.
WAIT = 5.0


def _open():
    """An attached client holding one live ``messages:list`` subscription that has received ``seedFrame``."""

    sent: list = []
    errors: list = []
    client = LunoraClient("https://app.example", client_id="client-test")
    client.attach_socket(sent.append)
    unsubscribe = client.subscribe("messages:list", {"channel": "general"}, lambda _value: None, errors.append)
    client.handle_frame(RETRY["seedFrame"])
    sent.clear()
    return client, sent, errors, unsubscribe


def _subscribes(sent: list) -> list:
    return [frame for frame in sent if frame.get("type") == "subscribe"]


class TestSubscriptionRetry(unittest.TestCase):
    def test_re_subscribes_once_cold_at_the_hint(self):
        covers("subscription_retry_hint_resubscribes_once")
        client, sent, _errors, _unsubscribe = _open()

        t0 = time.monotonic()
        client.handle_frame(RETRY["hintFrame"])
        t1 = time.monotonic()
        d = client.next_subscription_retry_at()

        self.assertIsNotNone(d)
        self.assertTrue(t0 + 5 <= d <= t1 + 5)
        self.assertEqual(client.retry_due_subscriptions(d - 0.001), 0)
        self.assertEqual(sent, [], "nothing is sent before the hint has elapsed")

        self.assertEqual(client.retry_due_subscriptions(d), 1)
        self.assertEqual(sent, [RETRY["retryFrame"]])

        self.assertEqual(client.retry_due_subscriptions(d + 60), 0, "the retry fires once")
        self.assertIsNone(client.next_subscription_retry_at())

    def test_the_error_still_reaches_the_callback_and_reports_the_hint(self):
        client, _sent, errors, _unsubscribe = _open()

        descriptor = client.handle_frame(RETRY["hintFrame"])

        self.assertEqual(len(errors), 1)
        self.assertIsInstance(errors[0], SubscriptionError)
        self.assertEqual(errors[0].code, "SUBSCRIPTION_REFRESH_FAILED")
        self.assertEqual(descriptor["retryAfterMs"], RETRY["retryAfterMs"])

    def test_a_later_hint_replaces_the_pending_one(self):
        client, sent, _errors, _unsubscribe = _open()

        client.handle_frame(RETRY["hintFrame"])
        d1 = client.next_subscription_retry_at()
        client.handle_frame(RETRY["laterHintFrame"])
        d2 = client.next_subscription_retry_at()

        self.assertGreater(d2, d1)
        self.assertEqual(client.retry_due_subscriptions(d1), 0, "the earlier deadline was replaced")
        self.assertEqual(client.retry_due_subscriptions(d2), 1)
        self.assertEqual(sent, [RETRY["retryFrame"]])

    def test_each_cancel_frame_cancels(self):
        for case in RETRY["cancelFrames"]:
            with self.subTest(case=case["name"]):
                client, sent, _errors, _unsubscribe = _open()
                client.handle_frame(RETRY["hintFrame"])

                client.handle_frame(case["frame"])

                self.assertIsNone(client.next_subscription_retry_at())
                self.assertEqual(client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE), 0)
                self.assertEqual(_subscribes(sent), [])

    def test_no_retry_frames_schedule_nothing(self):
        for case in RETRY["noRetryFrames"]:
            with self.subTest(case=case["name"]):
                client, sent, _errors, _unsubscribe = _open()

                client.handle_frame(case["frame"])

                self.assertIsNone(client.next_subscription_retry_at())
                self.assertEqual(client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE), 0)
                self.assertEqual(_subscribes(sent), [])

    def test_unsubscribe_cancels(self):
        client, sent, _errors, unsubscribe = _open()
        client.handle_frame(RETRY["hintFrame"])

        unsubscribe()

        self.assertIsNone(client.next_subscription_retry_at())
        self.assertEqual(client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE), 0)
        self.assertEqual(_subscribes(sent), [])

    def test_detach_cancels(self):
        client, _sent, _errors, _unsubscribe = _open()
        client.handle_frame(RETRY["hintFrame"])

        client.detach_socket()

        self.assertIsNone(client.next_subscription_retry_at())

    def test_attach_cancels(self):
        client, _sent, _errors, _unsubscribe = _open()
        client.handle_frame(RETRY["hintFrame"])
        second: list = []

        client.attach_socket(second.append)

        self.assertIsNone(client.next_subscription_retry_at())
        self.assertEqual(client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE), 0)
        self.assertEqual(_subscribes(second), [])

    def test_a_hint_after_detach_or_close_schedules_nothing(self):
        detached, _sent, _errors, _unsubscribe = _open()
        detached.detach_socket()
        detached.handle_frame(RETRY["hintFrame"])
        self.assertIsNone(detached.next_subscription_retry_at(), "a hint arriving after detach must not arm a retry")

        closed, _sent, _errors, _unsubscribe = _open()
        closed.close()
        closed.handle_frame(RETRY["hintFrame"])
        self.assertIsNone(closed.next_subscription_retry_at(), "a hint arriving after close must not arm a retry")

    def test_close_cancels(self):
        client, _sent, _errors, _unsubscribe = _open()
        client.handle_frame(RETRY["hintFrame"])

        client.close()

        self.assertIsNone(client.next_subscription_retry_at())

    def test_the_hint_is_clamped(self):
        client, _sent, _errors, _unsubscribe = _open()
        frame = json.loads(json.dumps(RETRY["hintFrame"]))
        frame["error"]["retryAfterMs"] = 3600000

        client.handle_frame(frame)
        t1 = time.monotonic()
        d = client.next_subscription_retry_at()

        self.assertLessEqual(d, t1 + 60)

    def test_an_oversized_integer_hint_still_reports_the_error(self):
        client, _sent, errors, _unsubscribe = _open()
        frame = json.loads(json.dumps(RETRY["hintFrame"]))
        frame["error"]["retryAfterMs"] = 10**400

        client.handle_frame(frame)
        t1 = time.monotonic()

        self.assertEqual(len(errors), 1)
        self.assertLessEqual(client.next_subscription_retry_at(), t1 + 60)

    def test_a_data_frame_that_cannot_be_applied_keeps_the_retry(self):
        client, _sent, _errors, _unsubscribe = _open()
        client.handle_frame(RETRY["hintFrame"])

        client.handle_frame({"id": RETRY["subscriptionId"], "type": "data", "cursor": 13, "data": [TAG, "bigint", "not-a-number"]})

        self.assertIsNotNone(client.next_subscription_retry_at())

    def test_a_settled_that_cuts_off_a_run_keeps_the_retry(self):
        client, _sent, _errors, _unsubscribe = _open()
        client.handle_frame({"id": RETRY["subscriptionId"], "type": "data", "data": [{"_id": "m1"}], "cursor": 13, "epoch": "e1"})
        client.handle_frame(RETRY["hintFrame"])
        row = {"key": "m2", "op": "insert", "table": "messages", "row": {"_id": "m2"}}
        client.handle_frame({"id": RETRY["subscriptionId"], "type": "delta", "delta": row, "more": True})

        # The settled freezes the subscription, so the retry's snapshot is the only thing that recovers it.
        client.handle_frame({"id": RETRY["subscriptionId"], "type": "settled", "cursor": 14, "epoch": "e1"})
        self.assertIsNotNone(client.next_subscription_retry_at())

        # A frozen subscription ignores a resume too, so it answers nothing either.
        client.handle_frame({"id": RETRY["subscriptionId"], "type": "resume", "cursor": 14, "epoch": "e1"})
        self.assertIsNotNone(client.next_subscription_retry_at())

    def test_an_unsubscribe_that_overtakes_the_retry_is_followed_by_another(self):
        sent: list = []
        client = LunoraClient("https://app.example", client_id="client-test")
        unsubscribe_ref: list = []

        def sender(frame: dict) -> None:
            # Another thread unsubscribes after the retry was selected but before its frame is written.
            if frame.get("type") == "subscribe" and unsubscribe_ref:
                unsubscribe_ref.pop()()
            sent.append(frame)

        client.attach_socket(sender)
        unsubscribe_ref.append(client.subscribe("messages:list", {"channel": "general"}, lambda _value: None))
        client.handle_frame(RETRY["seedFrame"])
        unsubscribe = unsubscribe_ref.pop()
        client.handle_frame(RETRY["hintFrame"])
        d = client.next_subscription_retry_at()
        sent.clear()
        unsubscribe_ref.append(unsubscribe)

        client.retry_due_subscriptions(d)

        self.assertEqual([frame["type"] for frame in sent], ["unsubscribe", "subscribe", "unsubscribe"])

    def test_a_retry_call_during_the_owed_flush_leaves_the_due_retry_to_it(self):
        """A retry call made while another writes what is owed (here from its sender) leaves the due
        retries to it: the replies that write hears decide them."""

        sent: list = []
        inner: list = []
        client = LunoraClient("https://app.example", client_id="client-test")
        gone = build_unsubscribe_frame("gone")

        def sender(frame: dict) -> None:
            sent.append(frame)
            if frame == gone:
                inner.append(client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE))
                client.handle_frame(next(case["frame"] for case in RETRY["cancelFrames"] if case["name"] == "ack"))

        client.attach_socket(sender)
        client.subscribe("messages:list", {"channel": "general"}, lambda _value: None)
        client.handle_frame(RETRY["seedFrame"])
        client.handle_frame(RETRY["hintFrame"])
        client._owed_unsubscribes["gone"] = gone
        client.next_subscription_retry_at()
        sent.clear()

        self.assertEqual(client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE), 0)
        self.assertEqual(inner, [0], "the overlapping call sends nothing")
        self.assertEqual(_subscribes(sent), [], "the ack decides the retry")

    def test_a_retry_call_overtaken_by_an_owed_flush_leaves_the_due_retry_to_it(self):
        """A call that found nothing owed yet, paused before it takes the due retries while another
        thread starts writing what is owed, leaves them to that write: the newer hint it hears wins."""

        sent: list = []
        results: dict = {}
        client = LunoraClient("https://app.example", client_id="client-test")
        gone = build_unsubscribe_frame("gone")
        lock = _ReleaseHookedLock()
        paused = threading.Event()
        resume = threading.Event()
        first = threading.Thread(target=lambda: results.update(first=client.retry_due_subscriptions(now)), daemon=True)

        def pause_first() -> None:
            # The first release is its look at the owed deadline, before it takes the due retries.
            if threading.current_thread() is first and not paused.is_set():
                paused.set()
                resume.wait(WAIT)

        def sender(frame: dict) -> None:
            sent.append(frame)
            if frame == gone:
                resume.set()
                first.join(WAIT)
                client.handle_frame({**RETRY["hintFrame"], "error": {**RETRY["hintFrame"]["error"], "retryAfterMs": 3_600_000}})

        client.attach_socket(sender)
        client.subscribe("messages:list", {"channel": "general"}, lambda _value: None)
        client.handle_frame(RETRY["seedFrame"])
        client.handle_frame(RETRY["hintFrame"])
        # Due for both calls; what is owed is due only for the second.
        # Read off the real clock: the hint is clamped to a minute from it, and a runner booted moments
        # ago reads a small monotonic clock.
        now = time.monotonic()
        client._retries.deadlines["sub_1"] = 0.0
        client._owed_unsubscribes["gone"] = gone
        client._owed_flush_at = now + 1
        sent.clear()
        client._lock = lock
        lock.after_release = pause_first
        first.start()
        try:
            self.assertTrue(paused.wait(WAIT), "the first call pauses before it takes the due retries")
            self.assertEqual(client.retry_due_subscriptions(now + 2), 0)
        finally:
            # Released whether or not the second call wrote the owed unsubscribe that releases it.
            resume.set()
            first.join(WAIT)
        self.assertFalse(first.is_alive(), "the overtaken call returns")
        self.assertEqual(results, {"first": 0}, "the overtaken call sends nothing")
        self.assertEqual(_subscribes(sent), [], "the newer hint defers the retry")

    def test_an_interrupt_as_the_owed_flush_is_claimed_leaves_later_retries_working(self):
        sent: list = []
        client = LunoraClient("https://app.example", client_id="client-test")
        client.attach_socket(sent.append)
        sent.clear()
        gone = build_unsubscribe_frame("gone")
        client._owed_unsubscribes["gone"] = gone
        client._owed_flush_at = 100.0
        lock = _ReleaseHookedLock()
        client._lock = lock

        def interrupt() -> None:
            # The release that publishes the claim, in the critical section that takes the deadline.
            if client._owed_flush_at is None and client._owed_unsubscribes:
                lock.after_release = None
                raise KeyboardInterrupt

        lock.after_release = interrupt
        with self.assertRaises(KeyboardInterrupt):
            client.retry_due_subscriptions(200.0)
        client.next_subscription_retry_at()

        client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE)

        self.assertEqual(sent, [gone], "the next call writes what is still owed")

    def test_an_interrupt_as_the_idle_drain_is_claimed_leaves_the_socket_writable(self):
        class _InterruptingLeaves(dict):
            armed = False

            def __iter__(self):
                if self.armed:
                    self.armed = False
                    raise KeyboardInterrupt
                return super().__iter__()

        sent: list = []
        client = LunoraClient("https://app.example", client_id="client-test")
        client.attach_socket(sent.append)
        sent.clear()
        gone = build_unsubscribe_frame("gone")
        client._owed_unsubscribes["gone"] = gone
        leaves = client._owed_whisper_leaves = _InterruptingLeaves()
        client._owed_flush_at = 100.0
        # The snapshot of the owed leaves, taken as the drain is claimed.
        leaves.armed = True

        with self.assertRaises(KeyboardInterrupt):
            client.retry_due_subscriptions(200.0)
        client.subscribe("messages:list", {"channel": "general"}, lambda _value: None)

        self.assertEqual([frame["type"] for frame in sent], ["unsubscribe", "subscribe"], "a later frame is written, not queued")

    def test_an_interrupted_owed_flush_leaves_what_it_did_not_reach_due(self):
        """A cancellation cut the flush short: the debts it did not reach keep the deadline that came due."""

        first = build_unsubscribe_frame("first")
        second = build_unsubscribe_frame("second")

        def send(frame: dict) -> None:
            if frame == first:
                raise KeyboardInterrupt

        client = LunoraClient("https://app.example", client_id="client-test")
        client.attach_socket(send)
        client._owed_unsubscribes["first"] = first
        client._owed_unsubscribes["second"] = second
        client._owed_flush_at = 100.0

        with self.assertRaises(KeyboardInterrupt):
            client.retry_due_subscriptions(200.0)

        self.assertEqual(set(client._owed_unsubscribes), {"first", "second"}, "both are still owed")
        self.assertEqual(client.next_subscription_retry_at(), 100.0, "still due, not a fresh ack window away")

    def test_a_write_while_an_owed_unsubscribe_is_written_does_not_send_it_again(self):
        """The owed unsubscribe stays owed until written, so a second writer meanwhile must queue."""

        gone = build_unsubscribe_frame("gone")
        sent: list = []
        entered = threading.Event()
        release = threading.Event()

        def send(frame: dict) -> None:
            sent.append(frame)
            if frame == gone and not entered.is_set():
                entered.set()
                release.wait(WAIT)

        client = LunoraClient("https://app.example", client_id="client-test")
        client.attach_socket(send)
        client._owed_unsubscribes["gone"] = gone
        writer = threading.Thread(target=client.subscribe, args=("messages:list", {"channel": "a"}, lambda _value: None), daemon=True)
        writer.start()
        try:
            self.assertTrue(entered.wait(WAIT), "the first write carries the owed unsubscribe")
            client.subscribe("messages:list", {"channel": "b"}, lambda _value: None)
        finally:
            release.set()
            writer.join(WAIT)
        self.assertFalse(writer.is_alive(), "the first write returns")

        self.assertEqual(sent.count(gone), 1, "the owed unsubscribe goes out once")
        self.assertEqual(len(_subscribes(sent)), 2, "both subscribes go out")

    def test_an_interrupt_while_the_due_retries_are_built_leaves_them_all_due(self):
        sent: list = []
        client = LunoraClient("https://app.example", client_id="client-test")
        client.attach_socket(sent.append)
        client.subscribe("messages:list", {"channel": "a"}, lambda _value: None)
        client.subscribe("messages:list", {"channel": "b"}, lambda _value: None)
        for sub_id in client._subs:
            client._retries.deadlines[sub_id] = 0.0
        sent.clear()
        built: list = []

        def build(*args, **kwargs):
            built.append(None)
            if len(built) == 2:
                raise KeyboardInterrupt
            return build_subscribe_frame(*args, **kwargs)

        with mock.patch("lunora.client.build_subscribe_frame", build), self.assertRaises(KeyboardInterrupt):
            client.retry_due_subscriptions(time.monotonic())

        self.assertEqual(sent, [], "the interrupt lands before any retry is written")
        self.assertEqual(set(client._retries.deadlines), set(client._subs), "every retry taken is due again")

    def test_an_expired_owed_deadline_is_not_due_while_a_drain_holds_the_flush(self):
        """A retry call skips the flush while another thread drains, so the deadline must not read as due."""

        entered = threading.Event()
        release = threading.Event()
        leave = build_whisper_unsubscribe_frame("cursors")

        def send(frame: dict) -> None:
            if frame == leave and not entered.is_set():
                entered.set()
                release.wait(WAIT)

        client = LunoraClient("https://app.example", client_id="client-test")
        client.attach_socket(send)
        client._owed_whisper_leaves["cursors"] = None
        client._owed_whisper_leaves["other"] = None
        client._owed_flush_at = time.monotonic() - 1
        drainer = threading.Thread(target=client.whisper, args=("typing", "hi"), daemon=True)
        drainer.start()
        try:
            self.assertTrue(entered.wait(WAIT), "the drain writes the owed leave")
            now = time.monotonic()
            due = client.next_subscription_retry_at()
        finally:
            release.set()
            drainer.join(WAIT)
        self.assertFalse(drainer.is_alive(), "the drain ends")

        self.assertGreater(due, now, "the timer polls instead of spinning on the expired deadline")

    def test_an_interrupt_as_the_due_retries_are_taken_leaves_them_due(self):
        client, sent, _errors, _unsubscribe = _open()
        client._retries.deadlines["sub_1"] = 0.0
        lock = _ReleaseHookedLock()
        client._lock = lock

        def interrupt() -> None:
            # The release of the critical section that took the due retries, before any is written.
            if "sub_1" not in client._retries.deadlines:
                lock.after_release = None
                raise KeyboardInterrupt

        lock.after_release = interrupt
        with self.assertRaises(KeyboardInterrupt):
            client.retry_due_subscriptions(time.monotonic())
        self.assertEqual(sent, [], "the interrupt lands before any retry is written")
        self.assertIsNotNone(client.next_subscription_retry_at(), "the retry is still due")

        client.retry_due_subscriptions(time.monotonic())

        self.assertEqual(_subscribes(sent), [RETRY["retryFrame"]])

    def test_a_replacement_socket_retries_while_the_old_one_is_stuck_writing_what_it_owed(self):
        new_sent: list = []
        entered = threading.Event()
        release = threading.Event()
        client = LunoraClient("https://app.example", client_id="client-test")
        gone = build_unsubscribe_frame("gone")

        def old_sender(frame: dict) -> None:
            if frame == gone:
                entered.set()
                release.wait(WAIT)

        client.attach_socket(old_sender)
        client.subscribe("messages:list", {"channel": "general"}, lambda _value: None)
        client._owed_unsubscribes["gone"] = gone
        client._owed_flush_at = 100.0
        stuck = threading.Thread(target=client.retry_due_subscriptions, args=(200.0,), daemon=True)
        stuck.start()
        try:
            self.assertTrue(entered.wait(WAIT), "the old socket's flush is stuck writing")
            client.attach_socket(new_sent.append)
            client.handle_frame(RETRY["seedFrame"])
            client.handle_frame(RETRY["hintFrame"])
            new_sent.clear()
            client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE)
        finally:
            release.set()
            stuck.join(WAIT)
        self.assertFalse(stuck.is_alive(), "the old socket's flush returns once released")

        self.assertEqual(_subscribes(new_sent), [RETRY["retryFrame"]], "the old socket's stuck write holds up nothing")

    def test_a_sender_that_raises_keeps_the_retry_pending(self):
        sent: list = []
        failing: list = []
        client = LunoraClient("https://app.example", client_id="client-test")

        def sender(frame: dict) -> None:
            if failing and frame.get("type") == "subscribe":
                raise OSError("socket write failed")
            sent.append(frame)

        client.attach_socket(sender)
        client.subscribe("messages:list", {"channel": "general"}, lambda _value: None)
        client.handle_frame(RETRY["seedFrame"])
        client.handle_frame(RETRY["hintFrame"])
        d = client.next_subscription_retry_at()
        failing.append(True)

        with self.assertRaises(OSError):
            client.retry_due_subscriptions(d)

        self.assertEqual(client.next_subscription_retry_at(), d, "the unsent retry is still pending")
        failing.clear()
        sent.clear()
        self.assertEqual(client.retry_due_subscriptions(d), 1)
        self.assertEqual(sent, [RETRY["retryFrame"]])


def _open_limited(kind: str, *, resume: bool = False):
    """An attached client holding ``sub_1`` (``kind == "query"``) or ``shape_1`` (``"shape"``), nothing yet sent."""

    sent: list = []
    errors: list = []
    client = LunoraClient("https://app.example", client_id="client-test")
    client.attach_socket(sent.append)
    if kind == "query":
        client.subscribe("messages:list", {"channel": "general"}, lambda _value: None, errors.append)
    else:
        client.subscribe_shape("roomMessages", {"room": "general"}, lambda _rows: None, errors.append)
        if resume:
            for frame in SHAPE["pokeSequence"]:
                client.handle_frame(frame)
    sent.clear()
    return client, sent, errors


def _refusal(kind: str) -> dict:
    return LIMITED["queryRefusalFrame"] if kind == "query" else LIMITED["shapeRefusalFrame"]


def _retry_frame(kind: str, *, resume: bool = False) -> dict:
    if kind == "query":
        return LIMITED["queryRetryFrame"]
    return LIMITED["shapeResumeRetryFrame"] if resume else LIMITED["shapeColdRetryFrame"]


class TestRateLimitRetry(unittest.TestCase):
    def test_a_refused_subscribe_is_re_sent_once_at_the_hint(self):
        covers("subscribe_refused_for_rate_is_retried_at_the_hint")
        for kind, resume in (("query", False), ("shape", False), ("shape", True)):
            with self.subTest(kind=kind, resume=resume):
                client, sent, errors = _open_limited(kind, resume=resume)

                t0 = time.monotonic()
                client.handle_frame(_refusal(kind))
                t1 = time.monotonic()
                d = client.next_subscription_retry_at()

                self.assertEqual(len(errors), 1, "the refusal still reaches the subscriber")
                self.assertEqual(errors[0].code, "TOO_MANY_FRAMES")
                self.assertIsNotNone(d)
                self.assertTrue(t0 + LIMITED["retryAfterMs"] / 1000 <= d <= t1 + LIMITED["retryAfterMs"] / 1000)
                self.assertEqual(client.retry_due_subscriptions(d - 0.001), 0)
                self.assertEqual(sent, [], "nothing is sent before the hint has elapsed")

                self.assertEqual(client.retry_due_subscriptions(d), 1)
                self.assertEqual(sent, [_retry_frame(kind, resume=resume)])
                self.assertEqual(client.retry_due_subscriptions(d + 60), 0, "the retry fires once")
                self.assertIsNone(client.next_subscription_retry_at())

    def test_the_retries_are_bounded_and_the_last_refusal_stays_reported(self):
        covers("subscribe_refused_for_rate_is_retried_at_the_hint")
        for kind in ("query", "shape"):
            with self.subTest(kind=kind):
                client, sent, errors = _open_limited(kind)

                for _ in range(LIMITED["maxAttempts"]):
                    client.handle_frame(_refusal(kind))
                    d = client.next_subscription_retry_at()
                    self.assertIsNotNone(d)
                    self.assertEqual(client.retry_due_subscriptions(d), 1)

                self.assertEqual(sent, [_retry_frame(kind)] * LIMITED["maxAttempts"])

                client.handle_frame(_refusal(kind))

                self.assertIsNone(client.next_subscription_retry_at(), "past the bound nothing is scheduled")
                self.assertEqual(client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE), 0)
                self.assertEqual(len(sent), LIMITED["maxAttempts"])
                self.assertEqual(len(errors), LIMITED["maxAttempts"] + 1, "every refusal was reported")

    def test_an_app_level_rate_limit_is_not_counted_as_a_frame_refusal(self):
        covers("subscribe_refused_for_rate_is_retried_at_the_hint")
        for kind in ("query", "shape"):
            with self.subTest(kind=kind):
                client, sent, errors = _open_limited(kind)
                refusal = LIMITED["queryAppRefusalFrame"] if kind == "query" else LIMITED["shapeAppRefusalFrame"]
                attempts = LIMITED["maxAttempts"] + 2

                for _ in range(attempts):
                    client.handle_frame(refusal)
                    d = client.next_subscription_retry_at()
                    self.assertIsNotNone(d, "the app's own limiter's hint is a refresh hint, never ended by the bound")
                    self.assertEqual(client.retry_due_subscriptions(d), 1)

                self.assertEqual(sent, [_retry_frame(kind)] * attempts)
                self.assertEqual([e.code for e in errors], ["TOO_MANY_REQUESTS"] * attempts)

    def test_an_app_level_rate_limit_without_a_hint_is_reported_once(self):
        covers("subscribe_refused_for_rate_is_retried_at_the_hint")
        for kind in ("query", "shape"):
            with self.subTest(kind=kind):
                client, sent, errors = _open_limited(kind)
                client.handle_frame(LIMITED["queryAppSeedRefusalFrame"] if kind == "query" else LIMITED["shapeAppSeedRefusalFrame"])

                self.assertIsNone(client.next_subscription_retry_at(), "a hint-less refusal schedules nothing")
                self.assertEqual(client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE), 0)
                self.assertEqual(sent, [])
                self.assertEqual([e.code for e in errors], ["TOO_MANY_REQUESTS"])

    def test_a_refresh_failure_hint_is_never_bounded(self):
        covers("subscribe_refused_for_rate_is_retried_at_the_hint")
        client, _sent, _errors = _open_limited("query")

        for _ in range(LIMITED["maxAttempts"] + 2):
            client.handle_frame(RETRY["hintFrame"])

            self.assertIsNotNone(client.next_subscription_retry_at(), "only a rate-limit refusal is counted")

    def test_an_answer_restarts_the_count(self):
        covers("subscribe_refused_for_rate_is_retried_at_the_hint")
        for reset in LIMITED["resetFrames"]:
            kind = reset["kind"]
            with self.subTest(answer=reset["name"]):
                client, sent, _errors = _open_limited(kind)
                if kind == "query":
                    # `delta`, `resume` and `settled` only apply to a subscription that holds a base.
                    client.handle_frame(LIMITED["querySeedFrame"])

                for _ in range(LIMITED["maxAttempts"]):
                    client.handle_frame(_refusal(kind))
                    client.retry_due_subscriptions(client.next_subscription_retry_at())
                client.handle_frame(reset["frame"])
                sent.clear()

                for _ in range(LIMITED["maxAttempts"]):
                    client.handle_frame(_refusal(kind))
                    d = client.next_subscription_retry_at()
                    self.assertIsNotNone(d, "the count started over")
                    client.retry_due_subscriptions(d)

                self.assertEqual(len(sent), LIMITED["maxAttempts"])

    def test_a_socket_change_restarts_the_count(self):
        covers("subscribe_refused_for_rate_is_retried_at_the_hint")
        for kind in ("query", "shape"):
            for change in ("detach", "attach"):
                with self.subTest(kind=kind, change=change):
                    client, _sent, _errors = _open_limited(kind)

                    for _ in range(LIMITED["maxAttempts"]):
                        client.handle_frame(_refusal(kind))
                        client.retry_due_subscriptions(client.next_subscription_retry_at())
                    client.handle_frame(_refusal(kind))
                    self.assertIsNone(client.next_subscription_retry_at(), "the bound is spent")

                    if change == "detach":
                        client.detach_socket()
                    client.attach_socket(lambda _frame: None)
                    client.handle_frame(_refusal(kind))

                    self.assertIsNotNone(client.next_subscription_retry_at(), "a new socket owes its retries afresh")

    def test_unsubscribe_cancels_a_pending_shape_retry(self):
        covers("subscribe_refused_for_rate_is_retried_at_the_hint")
        sent: list = []
        client = LunoraClient("https://app.example", client_id="client-test")
        client.attach_socket(sent.append)
        unsubscribe = client.subscribe_shape("roomMessages", {"room": "general"}, lambda _rows: None, lambda _error: None)
        client.handle_frame(LIMITED["shapeRefusalFrame"])
        sent.clear()

        unsubscribe()

        self.assertIsNone(client.next_subscription_retry_at())
        self.assertEqual(client.retry_due_subscriptions(time.monotonic() + FAR_FUTURE), 0)
        self.assertEqual(sent, [{"id": "shape_1", "type": "shape_unsubscribe"}])

    def test_detach_cancels_a_pending_shape_retry(self):
        covers("subscribe_refused_for_rate_is_retried_at_the_hint")
        client, _sent, _errors = _open_limited("shape")
        client.handle_frame(LIMITED["shapeRefusalFrame"])

        client.detach_socket()

        self.assertIsNone(client.next_subscription_retry_at())


if __name__ == "__main__":
    unittest.main()
