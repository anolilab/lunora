"""Socket session behaviour: the connect frame, the close codes, whispers and rooms.

Driven through the port's own calls (``attach_socket``, ``detach_socket``,
``handle_frame``, ``whisper_subscribe``) against the shared goldens in
``protocol/fixtures/ws-frames.json``. The live loop that reads a close frame off a
real socket is covered in ``test_connect_and_run.py``.
"""

from __future__ import annotations

import asyncio
import gc
import json
import os
import sys
import threading
import time
import traceback
import unittest
import weakref
from functools import partial
from typing import Callable, Optional
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from lunora.client import (
    LunoraClient,
    SubscriptionError,
    build_connect_frame,
    build_unsubscribe_frame,
    build_whisper_frame,
    build_whisper_subscribe_frame,
    build_whisper_unsubscribe_frame,
)
from lunora.wire import UNDEFINED, encode_wire
from tests._fixtures import load
from tests._manifest import covers

FRAMES = load("ws-frames.json")
# Bounds every wait on another thread, so a regression fails the test instead of hanging the suite.
WAIT = 5.0
CLIENT_FRAMES = FRAMES["clientFrames"]
# This port announces `pageDelta` (only), so every connect golden it emits carries the token.
PAGE_DELTA = {"caps": ["pageDelta"]}


def _client(**options) -> LunoraClient:
    return LunoraClient("https://app.example", client_id="client-test", **options)


class _ReleaseHookedLock:
    """A client lock that calls ``after_release`` each time it is released, the lock free."""

    def __init__(self) -> None:
        self._inner = threading.Lock()
        self.after_release: Optional[Callable[[], None]] = None

    def __enter__(self) -> _ReleaseHookedLock:
        self._inner.acquire()
        return self

    def __exit__(self, *_exc: object) -> None:
        self._inner.release()
        if self.after_release is not None:
            self.after_release()


class TestSocketSession(unittest.TestCase):
    def test_connect_frame_first_and_carries_session_token(self):
        covers("connect_frame_first_and_carries_session_token")

        client = _client(ws_token="session-token", identity="user-1", auth_token="rpc-bearer")
        client.subscribe("messages:list", {"channel": "general"}, lambda _value: None)
        client.whisper_subscribe("room:general", lambda _value: None)
        sent: list = []
        client.attach_socket(sent.append)

        self.assertEqual(sent[0], {**CLIENT_FRAMES["connect-with-token"], **PAGE_DELTA})
        self.assertEqual(sent[1], CLIENT_FRAMES["whisper-subscribe"])
        self.assertEqual(build_connect_frame("client-test", None, "session-token"), {**CLIENT_FRAMES["connect-with-token"], **PAGE_DELTA})
        # The RPC bearer is never a socket credential, and neither credential rides the URL.
        self.assertNotIn("rpc-bearer", json.dumps(sent[0]))
        self.assertNotIn("session-token", client.ws_url_for(None, None))
        self.assertNotIn("rpc-bearer", client.ws_url_for(None, None))

        bare: list = []
        _client().attach_socket(bare.append)
        self.assertEqual(bare[0], {**CLIENT_FRAMES["connect"], **PAGE_DELTA})
        self.assertNotIn("token", bare[0])

    def test_ws_url_carries_only_the_admin_ticket(self):
        covers("ws_url_carries_only_the_admin_ticket")

        client = _client(ws_token="session-token", identity="user-1", auth_token="rpc-bearer")
        self.assertEqual(client.ws_url_for(None, None), client.ws_url)
        self.assertNotIn("token", parse_qs(urlsplit(client.ws_url_for("shard-a", None)).query))
        self.assertEqual(parse_qs(urlsplit(client.ws_url_for(None, "ticket-1")).query), {"token": ["ticket-1"]})
        for url in (client.ws_url_for(None, "ticket-1"), client.ws_url_for("shard-a", None)):
            self.assertNotIn("session-token", url)
            self.assertNotIn("rpc-bearer", url)

    def test_attach_socket_carries_connection_context(self):
        covers("attach_socket_carries_connection_context")
        context = {"roomId": "general"}

        sent: list = []
        _client(ws_token="session-token").attach_socket(sent.append, context=context)
        self.assertEqual(sent[0], {**FRAMES["clientFrames"]["connect-with-token-and-context"], **PAGE_DELTA})

        bare: list = []
        _client().attach_socket(bare.append, context=context)
        self.assertEqual(bare[0], {**CLIENT_FRAMES["connect-with-context"], **PAGE_DELTA})

        omitted: list = []
        _client().attach_socket(omitted.append)
        self.assertNotIn("context", omitted[0])
        self.assertEqual(omitted[0], {**CLIENT_FRAMES["connect"], **PAGE_DELTA})

    def test_close_codes_drive_token_expiry(self):
        covers("close_codes_drive_token_expiry")
        cases = FRAMES["closeSequences"]["cases"]
        self.assertIn("superseded_socket_refusal_is_not_notified", [case["name"] for case in cases])

        for case in cases:
            with self.subTest(case=case["name"]):
                client = _client(ws_token="session-0")
                notified: list = []
                client.on_token_expired(partial(notified.append, None))
                errors: list = []
                client.subscribe("messages:list", {}, lambda _value: None, errors.append)
                self.assertEqual(list(client._subs), ["sub_1"])

                credential = 0
                for step in case["steps"]:
                    if "attach" in step:
                        client.attach_socket(lambda _frame: None)
                    elif "close" in step:
                        client.detach_socket(step["close"]["code"], step["close"]["reason"])
                        self.assertFalse(client.online)
                    elif "frame" in step:
                        client.handle_frame(step["frame"])
                    elif "credentialChange" in step:
                        credential += 1
                        client.ws_token = f"session-{credential}"
                    else:
                        self.fail(f"unknown closeSequences step: {step}")

                self.assertEqual(len(notified), case["tokenExpiredNotifications"])
                if "subscriptionErrors" in case:
                    self.assertEqual(len(errors), case["subscriptionErrors"])

    def test_whisper_frames_join_send_and_deliver(self):
        covers("whisper_frames_join_send_and_deliver")
        whisper = FRAMES["whisperFrames"]

        self.assertEqual(build_whisper_subscribe_frame("room:general"), CLIENT_FRAMES["whisper-subscribe"])
        self.assertEqual(build_whisper_unsubscribe_frame("room:general"), CLIENT_FRAMES["whisper-unsubscribe"])
        self.assertEqual(build_whisper_frame("room:general", encode_wire({"text": "hi"})), CLIENT_FRAMES["whisper-send"])

        sent: list = []
        client = _client()
        client.attach_socket(sent.append)
        leave = client.whisper_subscribe("room:general", lambda _value: None)
        self.assertEqual(sent[-1], CLIENT_FRAMES["whisper-subscribe"])
        self.assertTrue(client.whisper("room:general", {"text": "hi"}))
        self.assertEqual(sent[-1], CLIENT_FRAMES["whisper-send"])
        leave()
        self.assertEqual(sent[-1], CLIENT_FRAMES["whisper-unsubscribe"])

        for case in whisper["serverFrames"]:
            with self.subTest(case=case["name"]):
                delivered: list = []
                receiver = _client()
                receiver.whisper_subscribe("room:general", delivered.append)
                receiver.handle_frame(case["frame"])
                expected = [item["value"] for item in case["delivered"] if item["topic"] == "room:general"]
                self.assertEqual(delivered, expected)

    def test_whisper_topics_rejoin_after_reconnect(self):
        covers("whisper_topics_rejoin_after_reconnect")
        rejoin = FRAMES["whisperFrames"]["rejoinOnReconnect"]

        client = _client(ws_token="session-token")
        for topic in rejoin:
            client.whisper_subscribe(topic, lambda _value: None)

        for attach in range(2):
            with self.subTest(attach=attach):
                sent: list = []
                client.attach_socket(sent.append)
                self.assertEqual(sent[0]["type"], "connect")
                self.assertEqual(sent[1:], [{"topic": topic, "type": "whisper_subscribe"} for topic in rejoin])
                client.detach_socket()


class TestSocketSessionBehaviour(unittest.TestCase):
    def test_a_whisper_sent_while_detached_is_refused_not_queued(self):
        client = _client()
        self.assertFalse(client.whisper("room:general", {"text": "hi"}))

        sent: list = []
        client.attach_socket(sent.append)
        self.assertEqual([frame["type"] for frame in sent], ["connect"])

    def test_one_join_per_topic_and_the_last_leave_sends_unsubscribe(self):
        sent: list = []
        client = _client()
        client.attach_socket(sent.append)

        first = client.whisper_subscribe("room:general", lambda _value: None)
        second = client.whisper_subscribe("room:general", lambda _value: None)
        self.assertEqual(sum(frame["type"] == "whisper_subscribe" for frame in sent), 1)

        first()
        self.assertNotIn(CLIENT_FRAMES["whisper-unsubscribe"], sent)
        second()
        self.assertEqual(sent[-1], CLIENT_FRAMES["whisper-unsubscribe"])
        first()  # an unsubscribe is idempotent: it removes its own registration only
        self.assertEqual(sum(frame["type"] == "whisper_unsubscribe" for frame in sent), 1)

    def test_a_topic_refusal_reaches_only_that_topics_on_error(self):
        client = _client()
        cursor_errors: list = []
        typing_errors: list = []
        client.whisper_subscribe("cursors", lambda _value: None, cursor_errors.append)
        client.whisper_subscribe("typing", lambda _value: None, typing_errors.append)

        client.handle_frame(
            {
                "code": "NOT_IMPLEMENTED",
                "error": {"code": "NOT_IMPLEMENTED", "docsUrl": "https://lunora.sh/docs/errors#not_implemented", "message": "unsupported"},
                "topic": "cursors",
                "type": "error",
            }
        )

        self.assertEqual(
            [(error.code, error.message, error.docs_url) for error in cursor_errors],
            [("NOT_IMPLEMENTED", "unsupported", "https://lunora.sh/docs/errors#not_implemented")],
        )
        self.assertEqual(typing_errors, [])

    def test_a_topic_refusal_keeps_its_detail_for_a_later_listener(self):
        # The stored refusal is copied for each late listener: the wire `undefined` in its data must survive
        # the copy by identity, and the copy shares no mutable part with the original.
        client = _client()
        client.whisper_subscribe("cursors", lambda _value: None, lambda _error: None)
        client.handle_frame(
            {
                "type": "error",
                "topic": "cursors",
                "error": {
                    "code": "NOT_IMPLEMENTED",
                    "message": "unsupported",
                    "data": {"gone": ["$lunora.wire$", "undefined"], "tags": ["a"]},
                    "hint": ["Use rooms.", "Not whispers."],
                    "why": "No relay here.",
                    "docsUrl": "https://lunora.sh/docs/errors#not_implemented",
                },
            }
        )
        heard: list = []
        client.whisper_subscribe("cursors", lambda _value: None, heard.append)
        heard[0].data["tags"].append("b")
        again: list = []
        client.whisper_subscribe("cursors", lambda _value: None, again.append)

        self.assertIs(heard[0].data["gone"], UNDEFINED)
        self.assertEqual(again[0].data["tags"], ["a"])
        self.assertEqual(
            (again[0].hint, again[0].why, again[0].docs_url), ("Use rooms.\nNot whispers.", "No relay here.", "https://lunora.sh/docs/errors#not_implemented")
        )

    def test_a_topic_refusal_reaches_a_later_listener_until_the_topic_is_left(self):
        client = _client()
        first_errors: list = []
        second_errors: list = []
        rejoined_errors: list = []
        leave_first = client.whisper_subscribe("cursors", lambda _value: None, first_errors.append)

        client.handle_frame({"code": "NOT_IMPLEMENTED", "error": {"code": "NOT_IMPLEMENTED", "message": "unsupported"}, "topic": "cursors", "type": "error"})
        # A second listener sends no join of its own, so it hears the verdict the topic already got.
        leave_second = client.whisper_subscribe("cursors", lambda _value: None, second_errors.append)

        self.assertEqual([error.code for error in first_errors], ["NOT_IMPLEMENTED"])
        self.assertEqual([error.code for error in second_errors], ["NOT_IMPLEMENTED"])

        leave_first()
        leave_second()
        # The topic is joined afresh, so neither its first listener nor a later one hears the old verdict.
        client.whisper_subscribe("cursors", lambda _value: None, rejoined_errors.append)
        client.whisper_subscribe("cursors", lambda _value: None, rejoined_errors.append)
        self.assertEqual(rejoined_errors, [])

    def test_a_join_that_raises_takes_its_registration_with_it(self):
        client = _client()
        failed_errors: list = []
        joined_errors: list = []
        failures = [OSError("socket closed")]

        def send(frame: dict) -> None:
            if frame["type"] == "whisper_subscribe" and failures:
                raise failures.pop()

        client.attach_socket(send)
        with self.assertRaises(OSError):
            client.whisper_subscribe("cursors", lambda _value: None, failed_errors.append)
        client.whisper_subscribe("cursors", lambda _value: None, joined_errors.append)

        client.handle_frame({"code": "NOT_IMPLEMENTED", "error": {"code": "NOT_IMPLEMENTED", "message": "unsupported"}, "topic": "cursors", "type": "error"})

        self.assertEqual(failed_errors, [])
        self.assertEqual([error.code for error in joined_errors], ["NOT_IMPLEMENTED"])

    def test_a_join_that_raises_after_reaching_the_socket_is_left(self):
        client = _client()
        written: list = []

        def send(frame: dict) -> None:
            written.append(frame)
            if frame["type"] == "whisper_subscribe":
                raise OSError("write timed out")

        client.attach_socket(send)
        with self.assertRaises(OSError):
            client.whisper_subscribe("cursors", lambda _value: None)

        self.assertEqual(written[-1], {"topic": "cursors", "type": "whisper_unsubscribe"})

    def test_a_refusal_skips_a_listener_an_earlier_callback_closed(self):
        client = _client()
        heard: list = []
        leaves: list = []
        client.whisper_subscribe("cursors", lambda _value: None, lambda _error: leaves[0]())
        leaves.append(client.whisper_subscribe("cursors", lambda _value: None, heard.append))

        client.handle_frame({"code": "NOT_IMPLEMENTED", "error": {"code": "NOT_IMPLEMENTED", "message": "unsupported"}, "topic": "cursors", "type": "error"})

        self.assertEqual(heard, [])

    def test_a_refusal_read_from_a_replaced_socket_reaches_nobody(self):
        for code in ("NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS"):
            with self.subTest(code=code):
                client = _client()
                heard: list = []
                client.whisper_subscribe("cursors", lambda _value: None, heard.append)
                old_socket = client.attach_socket(lambda _frame: None)
                client.attach_socket(lambda _frame: None)

                old_socket({"error": {"code": code, "message": "refused"}, "topic": "cursors", "type": "error"})
                client.whisper_subscribe("cursors", lambda _value: None, heard.append)

                self.assertEqual(heard, [])

    def test_only_not_implemented_is_a_topic_verdict(self):
        client = _client()
        cursor_errors: list = []
        typing_errors: list = []
        late_errors: list = []
        client.whisper_subscribe("cursors", lambda _value: None, cursor_errors.append)
        client.whisper_subscribe("typing", lambda _value: None, typing_errors.append)

        client.handle_frame({"error": {"code": "INTERNAL", "message": "boom"}, "topic": "cursors", "type": "error"})
        client.whisper_subscribe("cursors", lambda _value: None, late_errors.append)
        client.handle_frame({"error": {"code": "TOO_MANY_WHISPER_TOPICS", "message": "cap reached"}, "topic": "cursors", "type": "error"})
        client.whisper_subscribe("cursors", lambda _value: None, late_errors.append)

        self.assertEqual([error.code for error in cursor_errors], ["TOO_MANY_WHISPER_TOPICS"])
        self.assertEqual([error.code for error in typing_errors], ["TOO_MANY_WHISPER_TOPICS"])
        self.assertEqual([error.code for error in late_errors], ["TOO_MANY_WHISPER_TOPICS"])

    def test_an_on_error_that_edits_its_refusal_changes_no_other_listeners(self):
        client = _client()
        heard: list = []

        def editing(error) -> None:
            error.code = "EDITED"
            error.message = "edited"

        client.whisper_subscribe("cursors", lambda _value: None, editing)
        client.whisper_subscribe("cursors", lambda _value: None, lambda error: heard.append((error.code, error.message)))
        client.handle_frame({"code": "NOT_IMPLEMENTED", "error": {"code": "NOT_IMPLEMENTED", "message": "unsupported"}, "topic": "cursors", "type": "error"})
        client.whisper_subscribe("cursors", lambda _value: None, editing)
        client.whisper_subscribe("cursors", lambda _value: None, lambda error: heard.append((error.code, error.message)))

        self.assertEqual(heard, [("NOT_IMPLEMENTED", "unsupported"), ("NOT_IMPLEMENTED", "unsupported")])

    def test_a_failed_join_leaves_the_topic_a_replacement_socket_rejoined(self):
        client = _client()
        replacement: list = []

        def failing(frame: dict) -> None:
            if frame["type"] == "whisper_subscribe":
                client.attach_socket(replacement.append)
                raise OSError("socket closed")

        client.attach_socket(failing)
        with self.assertRaises(OSError):
            client.whisper_subscribe("cursors", lambda _value: None)

        self.assertEqual([frame["type"] for frame in replacement], ["connect", "whisper_subscribe", "whisper_unsubscribe"])
        self.assertEqual(replacement[-1], {"topic": "cursors", "type": "whisper_unsubscribe"})

    def test_a_failed_join_rejoins_a_topic_joined_again_before_its_leave_was_written(self):
        client = _client()
        replacement: list = []

        def replacing(frame: dict) -> None:
            # Another listener joins after the failed join rolled back and before its leave is written.
            if frame["type"] == "whisper_unsubscribe" and not any(sent["type"] == "whisper_unsubscribe" for sent in replacement):
                client.whisper_subscribe("cursors", lambda _value: None)
            replacement.append(frame)

        def failing(frame: dict) -> None:
            if frame["type"] == "whisper_subscribe":
                client.attach_socket(replacing)
                raise OSError("socket closed")

        client.attach_socket(failing)
        with self.assertRaises(OSError):
            client.whisper_subscribe("cursors", lambda _value: None)

        # The new listener's join waits for the leave in flight, so it is written after it.
        self.assertEqual([frame["type"] for frame in replacement], ["connect", "whisper_subscribe", "whisper_unsubscribe", "whisper_subscribe"])
        self.assertEqual(replacement[-1], {"topic": "cursors", "type": "whisper_subscribe"})

    def test_a_listener_joining_while_the_compensating_leave_is_written_ends_the_topic_joined(self):
        client = _client()
        replacement: list = []

        def replacing(frame: dict) -> None:
            replacement.append(frame)
            # The leave is on the wire when the listener joins, so its join must follow it.
            if frame["type"] == "whisper_unsubscribe" and len(replacement) == 3:
                client.whisper_subscribe("cursors", lambda _value: None)

        def failing(frame: dict) -> None:
            if frame["type"] == "whisper_subscribe":
                client.attach_socket(replacing)
                raise OSError("socket closed")

        client.attach_socket(failing)
        with self.assertRaises(OSError):
            client.whisper_subscribe("cursors", lambda _value: None)

        self.assertEqual([frame["type"] for frame in replacement], ["connect", "whisper_subscribe", "whisper_unsubscribe", "whisper_subscribe"])
        self.assertEqual(replacement[-1], {"topic": "cursors", "type": "whisper_subscribe"})

    def test_a_listener_closed_inside_the_corrective_join_ends_the_topic_left(self):
        client = _client()
        written: list = []
        leaves: list = []

        def send(frame: dict) -> None:
            if frame["type"] == "whisper_subscribe" and len(written) == 1:
                # A second listener joins while the first join is written, and that join fails.
                leaves.append(client.whisper_subscribe("cursors", lambda _value: None))
                written.append(frame)
                raise OSError("socket closed")
            if frame["type"] == "whisper_subscribe" and leaves:
                # It leaves while the join made on its behalf is written, before that join lands.
                leaves.pop()()
            written.append(frame)

        client.attach_socket(send)
        with self.assertRaises(OSError):
            client.whisper_subscribe("cursors", lambda _value: None)

        self.assertEqual(written[-1], {"topic": "cursors", "type": "whisper_unsubscribe"})
        self.assertEqual([frame["type"] for frame in written], ["connect", "whisper_subscribe", "whisper_subscribe", "whisper_unsubscribe"])

    def test_a_failed_leave_after_a_failed_join_raises_the_join_error(self):
        client = _client()

        def replacing(frame: dict) -> None:
            if frame["type"] == "whisper_unsubscribe":
                raise ValueError("leave failed")

        def failing(frame: dict) -> None:
            if frame["type"] == "whisper_subscribe":
                client.attach_socket(replacing)
                raise OSError("join failed")

        client.attach_socket(failing)
        try:
            client.whisper_subscribe("cursors", lambda _value: None)
        except OSError as raised:
            # Its own traceback, down to the sender that raised it.
            self.assertEqual(str(raised), "join failed")
            self.assertEqual(traceback.extract_tb(raised.__traceback__)[-1].name, "failing")
        else:
            self.fail("the failed join must reach the caller")

    def _owing_client(self, written: list, leave_failures: int = 1, on_write: Optional[Callable[[LunoraClient, dict], None]] = None) -> LunoraClient:
        """A client whose ``cursors`` join raised after it was sent, and whose corrective leave raised."""

        client = _client()
        failures = {"whisper_subscribe": 1, "whisper_unsubscribe": leave_failures}

        def send(frame: dict) -> None:
            written.append(frame)
            if failures.get(frame["type"]):
                failures[frame["type"]] -= 1
                raise OSError(frame["type"] + " failed")
            if on_write is not None:
                on_write(client, frame)

        client.attach_socket(send)
        with self.assertRaises(OSError) as raised:
            client.whisper_subscribe("cursors", lambda _value: None)
        self.assertEqual(str(raised.exception), "whisper_subscribe failed", "the caller hears its join's error")
        self.assertEqual([frame["type"] for frame in written], ["connect", "whisper_subscribe", "whisper_unsubscribe"])
        del written[:]
        return client

    def test_an_owed_leave_is_written_before_the_next_frame_on_the_socket(self):
        written: list = []
        client = self._owing_client(written, leave_failures=2)

        # The owed leave raises again: it stays owed, and the frame is written anyway.
        self.assertTrue(client.whisper("typing", "first"))
        self.assertTrue(client.whisper("typing", "second"))
        client.whisper("typing", "third")

        leave = build_whisper_unsubscribe_frame("cursors")
        self.assertEqual(
            written,
            [
                leave,
                build_whisper_frame("typing", encode_wire("first")),
                leave,
                build_whisper_frame("typing", encode_wire("second")),
                build_whisper_frame("typing", encode_wire("third")),
            ],
        )

    def test_a_join_supersedes_an_owed_leave(self):
        written: list = []
        client = self._owing_client(written)

        client.whisper_subscribe("cursors", lambda _value: None)
        client.whisper("typing", "hi")

        self.assertEqual(written, [build_whisper_subscribe_frame("cursors"), build_whisper_frame("typing", encode_wire("hi"))])

    def test_a_join_made_while_an_owed_leave_is_written_follows_it(self):
        client = _client()
        written: list = []
        failures = {"whisper_subscribe": 1, "whisper_unsubscribe": 1}

        def send(frame: dict) -> None:
            written.append(frame)
            if failures.get(frame["type"]):
                failures[frame["type"]] -= 1
                raise OSError(frame["type"] + " failed")
            if frame["type"] == "whisper_unsubscribe":
                client.whisper_subscribe("cursors", lambda _value: None)

        client.attach_socket(send)
        with self.assertRaises(OSError):
            client.whisper_subscribe("cursors", lambda _value: None)
        del written[:]

        client.whisper("typing", "hi")

        self.assertEqual(
            written,
            [build_whisper_unsubscribe_frame("cursors"), build_whisper_subscribe_frame("cursors"), build_whisper_frame("typing", encode_wire("hi"))],
        )

    def test_a_new_socket_drops_the_owed_leaves(self):
        written: list = []
        client = self._owing_client(written)
        replacement: list = []

        client.attach_socket(replacement.append)
        client.whisper("typing", "hi")

        self.assertEqual([frame["type"] for frame in replacement], ["connect", "whisper"])
        self.assertEqual(written, [])

    def test_each_frame_writes_one_owed_leave_and_every_owed_leave_gets_its_turn(self):
        client = _client()
        written: list = []

        def send(frame: dict) -> None:
            written.append(frame)
            # Every join, and every leave of the three topics, keeps raising.
            if frame["type"] in ("whisper_subscribe", "whisper_unsubscribe"):
                raise OSError(frame["type"] + " failed")

        client.attach_socket(send)
        for topic in ("a", "b", "c"):
            with self.assertRaises(OSError):
                client.whisper_subscribe(topic, lambda _value: None)
        del written[:]

        for word in ("one", "two", "three"):
            client.whisper("typing", word)

        self.assertEqual([frame["type"] for frame in written], ["whisper_unsubscribe", "whisper"] * 3, "one owed leave per frame")
        self.assertEqual(sorted(frame["topic"] for frame in written[0::2]), ["a", "b", "c"], "a leave that raises goes to the back")

    def test_a_frame_whose_owed_leave_replaced_the_socket_is_not_written_on_the_retired_one(self):
        written: list = []
        replacement: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame["type"] == "whisper_unsubscribe":
                client.attach_socket(replacement.append)

        client = self._owing_client(written, on_write=on_write)

        self.assertFalse(client.whisper("typing", "hi"), "the frame was not written")

        self.assertEqual(written, [build_whisper_unsubscribe_frame("cursors")])
        self.assertEqual([frame["type"] for frame in replacement], ["connect"])

    def test_a_frame_written_from_inside_an_owed_leave_follows_it(self):
        written: list = []
        events: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            events.append(("written", frame["type"]))
            if frame["type"] == "whisper_unsubscribe":
                # The shard caps a socket's topics: the leave may hold the slot this join needs.
                client.whisper_subscribe("room:b", lambda _value: None)
            events.append(("returned", frame["type"]))

        client = self._owing_client(written, on_write=on_write)
        del events[:]

        client.whisper("typing", "hi")

        self.assertEqual(
            events,
            [
                ("written", "whisper_unsubscribe"),
                ("returned", "whisper_unsubscribe"),
                ("written", "whisper"),
                ("returned", "whisper"),
                ("written", "whisper_subscribe"),
                ("returned", "whisper_subscribe"),
            ],
        )

    def test_a_room_closed_behind_its_queued_join_is_left_after_it(self):
        written: list = []
        rooms: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                rooms.append(client.whisper_subscribe("room:b", lambda _value: None))
            elif frame["type"] == "whisper" and rooms:
                rooms.pop()()

        client = self._owing_client(written, on_write=on_write)

        client.whisper("typing", "hi")

        self.assertEqual(
            written,
            [
                build_whisper_unsubscribe_frame("cursors"),
                build_whisper_frame("typing", encode_wire("hi")),
                build_whisper_subscribe_frame("room:b"),
                build_whisper_unsubscribe_frame("room:b"),
            ],
            "the leave follows the join it undoes",
        )

    def test_a_queued_join_that_raises_counts_as_failed_and_the_next_listener_writes_it_again(self):
        written: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.whisper_subscribe("room:b", lambda _value: None)

        client = self._owing_client(written, on_write=on_write)
        self._raise_once(client, written, lambda frame: frame == build_whisper_subscribe_frame("room:b"))
        client.whisper("typing", "hi")

        self.assertFalse(client.whisper("room:b", "x"), "the room is not joined")
        del written[:]
        client.whisper_subscribe("room:b", lambda _value: None)
        self.assertEqual(written, [build_whisper_subscribe_frame("room:b")], "the next listener writes the join again")
        self.assertTrue(client.whisper("room:b", "x"))

    def _raise_once(self, client: LunoraClient, written: list, failing: Callable[[dict], bool]) -> None:
        """Make the attached socket raise, once, on the first frame ``failing`` picks."""

        attachment = client._send.args[0]
        original = attachment.send
        armed = [True]

        def send(frame: dict) -> None:
            if armed[0] and failing(frame):
                armed[0] = False
                written.append(frame)
                raise OSError(frame["type"] + " failed")
            original(frame)

        attachment.send = send

    def test_a_queued_leave_that_raises_for_a_closed_room_is_owed(self):
        written: list = []
        rooms: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                rooms.append(client.whisper_subscribe("room:b", lambda _value: None))
            elif frame["type"] == "whisper" and rooms:
                rooms.pop()()

        client = self._owing_client(written, on_write=on_write)
        self._raise_once(client, written, lambda frame: frame == build_whisper_unsubscribe_frame("room:b"))
        client.whisper("typing", "hi")
        del written[:]

        client.whisper("typing", "again")

        self.assertEqual(written, [build_whisper_unsubscribe_frame("room:b"), build_whisper_frame("typing", encode_wire("again"))])

    def test_a_queued_query_subscribe_that_raises_is_due_for_retry(self):
        written: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.subscribe("messages:list", {}, lambda _value: None)

        client = self._owing_client(written, on_write=on_write)
        self._raise_once(client, written, lambda frame: frame["type"] == "subscribe")
        client.whisper("typing", "hi")
        del written[:]

        self.assertEqual(client.retry_due_subscriptions(), 1)
        self.assertEqual([frame["type"] for frame in written], ["subscribe"], "the query is subscribed again")

    def test_queued_frames_stop_at_a_socket_the_frame_before_them_retired(self):
        for retiring in ("whisper", "whisper_subscribe"):
            with self.subTest(retired_by=retiring):
                written: list = []
                replacement: list = []

                def on_write(client: LunoraClient, frame: dict, retiring: str = retiring, replacement: list = replacement) -> None:
                    if frame == build_whisper_unsubscribe_frame("cursors"):
                        client.whisper_subscribe("room:b", lambda _value: None)
                        client.whisper("typing", "queued")
                    elif frame["type"] == retiring and not replacement:
                        client.attach_socket(replacement.append)

                client = self._owing_client(written, on_write=on_write)

                client.whisper("typing", "hi")

                kept = written.index(build_whisper_subscribe_frame("room:b")) + 1 if retiring == "whisper_subscribe" else 2
                self.assertEqual(len(written), kept, "nothing after the retiring frame reaches the old socket")
                self.assertNotIn(build_whisper_frame("typing", encode_wire("queued")), written)
                self.assertIn(build_whisper_subscribe_frame("room:b"), replacement, "the new socket joins the room itself")

    def test_a_join_another_thread_makes_during_an_owed_leave_queues_behind_it(self):
        written: list = []
        events: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            events.append(("written", frame["type"]))
            if frame["type"] == "whisper_unsubscribe":
                # The leave's sender waits for a worker's call into the client, which must not wait for
                # the leave in turn.
                worker = threading.Thread(target=lambda: client.whisper_subscribe("room:b", lambda _value: None))
                worker.start()
                worker.join()
            events.append(("returned", frame["type"]))

        client = self._owing_client(written, on_write=on_write)
        del events[:]

        client.whisper("typing", "hi")

        self.assertEqual(
            events,
            [
                ("written", "whisper_unsubscribe"),
                ("returned", "whisper_unsubscribe"),
                ("written", "whisper"),
                ("returned", "whisper"),
                ("written", "whisper_subscribe"),
                ("returned", "whisper_subscribe"),
            ],
        )

    def test_a_whisper_written_during_an_owed_leave_is_reported_unsent(self):
        written: list = []
        results: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                results.append(client.whisper("typing", "inside"))

        client = self._owing_client(written, on_write=on_write)

        client.whisper("typing", "hi")

        self.assertEqual(results, [False])
        self.assertNotIn(build_whisper_frame("typing", encode_wire("inside")), written)

    def test_a_queued_leave_that_raises_is_written_again_before_the_next_queued_join(self):
        written: list = []
        rooms: dict = {}

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                # At the shard's cap, room:x's leave frees the slot room:y's join needs.
                rooms.pop("x")()
                client.whisper_subscribe("room:y", lambda _value: None)

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        rooms["x"] = client.whisper_subscribe("room:x", lambda _value: None)
        self._raise_once(client, written, lambda frame: frame == build_whisper_unsubscribe_frame("room:x"))
        del written[:]

        client.whisper("typing", "hi")

        self.assertEqual(
            written,
            [
                build_whisper_unsubscribe_frame("cursors"),
                build_whisper_frame("typing", encode_wire("hi")),
                build_whisper_unsubscribe_frame("room:x"),
                build_whisper_unsubscribe_frame("room:x"),
                build_whisper_subscribe_frame("room:y"),
            ],
        )

    def test_a_shape_closed_behind_its_queued_subscribe_is_not_subscribed(self):
        written: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.subscribe_shape("messages", {}, lambda _rows: None)()

        client = self._owing_client(written, on_write=on_write)

        client.whisper("typing", "hi")

        self.assertNotIn("shape_subscribe", [frame["type"] for frame in written])

    def test_a_refusal_never_reaches_a_listener_after_another_thread_closed_it(self):
        lock = _ReleaseHookedLock()
        client = _client()
        client._lock = lock
        client.attach_socket(lambda _frame: None)
        closer_moved = threading.Event()
        closed = threading.Event()
        heard_after_close: list = []

        def close_from_another_thread() -> None:
            lock.after_release = None
            closer.start()
            # Until the unsubscribe has returned, or is waiting for the delivery under way.
            closer_moved.wait()

        def close_second() -> None:
            leave_second()
            closed.set()
            closer_moved.set()

        closer = threading.Thread(target=close_second)

        def arm(_error: object) -> None:
            # The next release of the client lock is the second listener's check that it is still open.
            lock.after_release = close_from_another_thread

        client.whisper_subscribe("cursors", lambda _value: None, arm)
        leave_second = client.whisper_subscribe("cursors", lambda _value: None, lambda _error: heard_after_close.append(closed.is_set()))
        client._whisper_leave_awaiting_refusal = closer_moved.set

        client.handle_frame({"code": "NOT_IMPLEMENTED", "error": {"code": "NOT_IMPLEMENTED", "message": "unsupported"}, "topic": "cursors", "type": "error"})
        closer.join()

        self.assertNotIn(True, heard_after_close, "the callback started after the unsubscribe returned")

    def test_a_queued_resend_that_raises_is_sent_again_at_the_retry_deadline(self):
        written: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.resend_subscriptions()

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        client.subscribe("messages:list", {}, lambda _value: None)
        self._raise_once(client, written, lambda frame: frame["type"] == "subscribe")
        client.whisper("typing", "hi")

        deadline = client.next_subscription_retry_at()
        self.assertIsNotNone(deadline, "the failed re-subscribe reports when to try again")
        del written[:]
        client.retry_due_subscriptions(deadline)

        self.assertEqual([frame["type"] for frame in written], ["subscribe"])

    def test_a_subscribe_made_as_the_drain_finds_its_queue_empty_is_written(self):
        written: list = []
        lock = _ReleaseHookedLock()

        def subscribe_from_another_thread() -> None:
            lock.after_release = None
            worker = threading.Thread(target=lambda: client.subscribe("messages:list", {}, lambda _value: None))
            worker.start()
            worker.join()

        def on_write(_client: LunoraClient, frame: dict) -> None:
            if frame["type"] == "whisper":
                # The next release of the client lock is the drain's look at its queue.
                lock.after_release = subscribe_from_another_thread

        client = self._owing_client(written, on_write=on_write)
        client._lock = lock
        del written[:]

        client.whisper("typing", "hi")

        self.assertIn("subscribe", [frame["type"] for frame in written], "the subscribe reached the socket")

    def test_refusal_callbacks_closing_each_others_rooms_on_two_threads_both_finish(self):
        client = _client()
        client.attach_socket(lambda _frame: None)
        a_in = threading.Event()
        b_in = threading.Event()
        leaves: dict = {}

        def on_a(_error: object) -> None:
            a_in.set()
            b_in.wait()
            leaves["b"]()

        def on_b(_error: object) -> None:
            b_in.set()
            a_in.wait()
            leaves["a"]()

        leaves["a"] = client.whisper_subscribe("room:a", lambda _value: None, on_a)
        leaves["b"] = client.whisper_subscribe("room:b", lambda _value: None, on_b)
        threads = [threading.Thread(target=self._refuse, args=(client, topic)) for topic in ("room:a", "room:b")]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        self.assertEqual(client._whisper_listeners, {}, "both rooms closed and both deliveries returned")

    def test_a_refusal_callback_waiting_on_another_refusal_of_its_client_finishes(self):
        client = _client()
        client.attach_socket(lambda _frame: None)
        heard: list = []

        def on_a(_error: object) -> None:
            heard.append("a")
            worker = threading.Thread(target=self._refuse, args=(client, "room:b"))
            worker.start()
            worker.join()

        client.whisper_subscribe("room:a", lambda _value: None, on_a)
        client.whisper_subscribe("room:b", lambda _value: None, lambda _error: heard.append("b"))

        self._refuse(client, "room:a")

        self.assertEqual(heard, ["a", "b"])

    def test_a_refusal_callback_waiting_on_a_refusal_of_the_same_listener_finishes(self):
        client = _client()
        client.attach_socket(lambda _frame: None)
        heard: list = []

        def on_error(error: SubscriptionError) -> None:
            heard.append(error.code)
            if len(heard) == 1:
                worker = threading.Thread(target=client.handle_frame, args=({"error": {"code": "TOO_MANY_WHISPER_TOPICS", "message": "cap"}, "type": "error"},))
                worker.start()
                worker.join()

        client.whisper_subscribe("room:a", lambda _value: None, on_error)

        self._refuse(client, "room:a")

        self.assertEqual(heard, ["NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS"])

    def test_a_refusal_never_reaches_a_listener_after_its_socket_was_replaced(self):
        client = _client()
        client.attach_socket(lambda _frame: None)
        heard: list = []
        client.whisper_subscribe("room:a", lambda _value: None, lambda _error: client.attach_socket(lambda _frame: None))
        client.whisper_subscribe("room:a", lambda _value: None, heard.append)

        self._refuse(client, "room:a")

        self.assertEqual(heard, [], "the second listener has joined again on the replacement")

    @staticmethod
    def _refuse(client: LunoraClient, topic: str) -> None:
        client.handle_frame({"code": "NOT_IMPLEMENTED", "error": {"code": "NOT_IMPLEMENTED", "message": "unsupported"}, "topic": topic, "type": "error"})

    def test_a_resend_written_behind_an_owed_leave_keeps_its_cursor_when_it_raises(self):
        case = load("ws-frames.json")["pageDeltaPoisonCases"][0]
        written: list = []
        settled: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors") and settled:
                # The re-subscribe waits behind this leave: the old stream's settled must not move its cursor.
                client.handle_frame(settled.pop())

        client = self._owing_client(written, on_write=on_write)
        client.subscribe("messages:list", {"channel": "general"}, lambda _value: None, lambda _error: None)
        client.handle_frame(case["seedFrame"])
        client.handle_frame(case["steps"][0]["frame"])
        sub_id = next(frame["id"] for frame in written if frame["type"] == "subscribe")
        settled.append({"id": sub_id, "type": "settled", "cursor": 10_000})
        client._owed_whisper_leaves["cursors"] = None
        self._raise_once(client, written, lambda frame: frame["type"] == "subscribe")
        del written[:]

        with self.assertRaises(OSError):
            client.resend_subscriptions()
        client.resend_subscriptions()

        replays = [frame for frame in written if frame["type"] == "subscribe"]
        self.assertEqual(replays[1], replays[0], "the next replay resumes from the same cursor")

    def test_a_replay_that_raises_after_an_old_stream_frame_was_dropped_keeps_its_query_frozen(self):
        written: list = []
        armed = False
        sub_id = None

        def on_write(client: LunoraClient, frame: dict) -> None:
            if armed and frame == build_whisper_unsubscribe_frame("cursors"):
                # Dropped: the replay waits behind this leave.
                client.handle_frame({"cursor": 7, "delta": ["older"], "id": sub_id, "type": "delta"})

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        client.subscribe("messages:list", {}, lambda _value: None)
        sub_id = next(frame["id"] for frame in written if frame["type"] == "subscribe")
        client.handle_frame({"cursor": 5, "data": ["seed"], "id": sub_id, "type": "data"})

        def settled_then_failing(frame: dict) -> bool:
            if frame["type"] != "subscribe":
                return False
            # Answered by the old stream before the write fails: it must not move the cursor either.
            client.handle_frame({"cursor": 9, "id": sub_id, "type": "settled"})
            return True

        self._raise_once(client, written, settled_then_failing)
        del written[:]
        armed = True

        with self.assertRaises(OSError):
            client.resend_subscriptions()
        armed = False
        client.handle_frame({"cursor": 10, "id": sub_id, "type": "settled"})
        client.resend_subscriptions()

        replays = [frame for frame in written if frame["type"] == "subscribe"]
        self.assertNotIn("sinceSeq", replays[1]["query"], "the next replay asks for a snapshot, not a resume past the dropped change")

    def test_a_queued_replay_that_raises_after_an_old_stream_frame_was_dropped_keeps_its_query_frozen(self):
        written: list = []
        armed = False
        sub_id = None

        def on_write(client: LunoraClient, frame: dict) -> None:
            if armed and frame == build_whisper_unsubscribe_frame("cursors"):
                client.resend_subscriptions()
                # Dropped: the replay is queued behind this leave.
                client.handle_frame({"cursor": 7, "delta": ["older"], "id": sub_id, "type": "delta"})

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        client.subscribe("messages:list", {}, lambda _value: None)
        sub_id = next(frame["id"] for frame in written if frame["type"] == "subscribe")
        client.handle_frame({"cursor": 5, "data": ["seed"], "id": sub_id, "type": "data"})

        def settled_then_failing(frame: dict) -> bool:
            if frame["type"] != "subscribe":
                return False
            # Answered by the old stream before the write fails: it must not move the cursor either.
            client.handle_frame({"cursor": 9, "id": sub_id, "type": "settled"})
            return True

        self._raise_once(client, written, settled_then_failing)
        armed = True

        client.whisper("typing", "hi")
        armed = False
        client.handle_frame({"cursor": 10, "id": sub_id, "type": "settled"})
        deadline = client.next_subscription_retry_at()
        del written[:]
        client.retry_due_subscriptions(deadline)

        replay = next(frame for frame in written if frame["type"] == "subscribe")
        self.assertNotIn("sinceSeq", replay["query"], "the next replay asks for a snapshot, not a resume past the dropped change")

    def test_a_replay_that_raises_after_an_old_stream_delta_applied_keeps_that_delta_with_its_cursor(self):
        """A mutation's confirmation is checked against the cursor: rewound under the delta, it would keep the overlay."""
        written: list = []
        armed = False
        sub_id = None

        def on_write(client: LunoraClient, frame: dict) -> None:
            if armed and frame == build_whisper_unsubscribe_frame("cursors"):
                # Dropped: the replay waits behind this leave.
                client.handle_frame({"cursor": 7, "delta": ["older"], "id": sub_id, "type": "delta"})

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        client.subscribe("messages:list", {}, lambda _value: None)
        sub_id = next(frame["id"] for frame in written if frame["type"] == "subscribe")
        client.handle_frame({"cursor": 5, "data": ["seed"], "id": sub_id, "type": "data"})

        def delta_then_failing(frame: dict) -> bool:
            if frame["type"] != "subscribe":
                return False
            # Applied by the old stream before the write fails.
            client.handle_frame({"cursor": 9, "delta": ["newer"], "id": sub_id, "type": "delta"})
            return True

        self._raise_once(client, written, delta_then_failing)
        del written[:]
        armed = True

        with self.assertRaises(OSError):
            client.resend_subscriptions()
        armed = False
        sub = client._subs[sub_id]
        self.assertEqual((sub.server_base, sub.server_cursor), (["newer"], 9), "the applied delta keeps its cursor")
        client.resend_subscriptions()

        replays = [frame for frame in written if frame["type"] == "subscribe"]
        self.assertNotIn("sinceSeq", replays[1]["query"], "the next replay asks for a snapshot")

    def test_a_replay_that_raises_after_an_identity_change_does_not_resume_the_old_identity(self):
        written: list = []
        armed = False
        sub_id = None

        def on_write(client: LunoraClient, frame: dict) -> None:
            if armed and frame == build_whisper_unsubscribe_frame("cursors"):
                client.identity = "someone-else"
                # The old stream, dropped while the replay waits behind this leave.
                client.handle_frame({"cursor": 7, "delta": ["older"], "epoch": "e1", "id": sub_id, "type": "delta"})

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        client.identity = "someone"
        client.subscribe("messages:list", {}, lambda _value: None)
        sub_id = next(frame["id"] for frame in written if frame["type"] == "subscribe")
        client.handle_frame({"cursor": 5, "data": ["seed"], "epoch": "e1", "id": sub_id, "type": "data"})
        self._raise_once(client, written, lambda frame: frame["type"] == "subscribe")
        del written[:]
        armed = True

        with self.assertRaises(OSError):
            client.resend_subscriptions()
        armed = False
        client.resend_subscriptions()

        replay = [frame for frame in written if frame["type"] == "subscribe"][-1]
        self.assertNotIn("sinceSeq", replay["query"], "the new identity's replay resumes from nothing")
        self.assertNotIn("sinceEpoch", replay["query"])

    def test_a_replay_that_raises_after_its_sender_replaced_the_socket_leaves_the_new_snapshot_alone(self):
        """The replacement's snapshot already holds the change the frozen query lacked: no rollback past it."""

        client = _client()
        replacement_handler = []

        def send(frame: dict) -> None:
            if frame["type"] == "subscribe" and "sinceSeq" in frame["query"]:
                replacement_handler.append(client.attach_socket(lambda _frame: None))
                replacement_handler[0]({"cursor": 20, "data": ["new"], "id": frame["id"], "type": "data"})
                raise OSError("subscribe failed")

        client.attach_socket(send)
        client.subscribe("messages:list", {}, lambda _value: None)
        sub_id = next(iter(client._subs))
        client.handle_frame({"cursor": 5, "data": ["seed"], "id": sub_id, "type": "data"})
        sub = client._subs[sub_id]
        sub.poisoned = True

        with self.assertRaises(OSError):
            client.resend_subscriptions()

        self.assertEqual(sub.server_cursor, 20, "the replacement's cursor stands")
        self.assertFalse(sub.poisoned, "and its snapshot is not frozen again")

    def test_a_replay_that_raises_after_a_snapshot_reached_it_keeps_that_snapshot(self):
        """The snapshot already holds the change the frozen query lacked: no rollback under it."""

        client = _client()

        def send(frame: dict) -> None:
            if frame["type"] == "subscribe" and "sinceSeq" in frame["query"]:
                client.handle_frame({"cursor": 20, "data": ["new"], "id": frame["id"], "type": "data"})
                raise OSError("subscribe failed")

        client.attach_socket(send)
        client.subscribe("messages:list", {}, lambda _value: None)
        sub_id = next(iter(client._subs))
        client.handle_frame({"cursor": 5, "data": ["seed"], "id": sub_id, "type": "data"})
        sub = client._subs[sub_id]
        sub.poisoned = True

        with self.assertRaises(OSError):
            client.resend_subscriptions()

        self.assertEqual(sub.server_cursor, 20, "the snapshot's cursor stands")
        self.assertFalse(sub.poisoned, "and its snapshot is not frozen again")

    def test_a_replay_that_raises_after_an_identity_change_resumes_from_nothing(self):
        client = _client(identity="alice")

        def send(frame: dict) -> None:
            if frame["type"] == "subscribe" and "sinceSeq" in frame["query"]:
                client.identity = "bob"
                raise OSError("subscribe failed")

        client.attach_socket(send)
        client.subscribe("messages:list", {}, lambda _value: None)
        sub_id = next(iter(client._subs))
        client.handle_frame({"cursor": 5, "data": ["seed"], "id": sub_id, "type": "data"})
        sub = client._subs[sub_id]
        sub.poisoned = True

        with self.assertRaises(OSError):
            client.resend_subscriptions()

        self.assertIsNone(sub.server_cursor, "the previous identity's position is not restored")
        self.assertFalse(sub.poisoned, "nor its freeze")

    def test_an_owed_flush_due_during_a_drain_keeps_its_deadline(self):
        """A drain writes only what its own frames need; what it leaves owed is still due, not a window later."""

        written: list = []
        due: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame["type"] == "whisper" and not due:
                # The leave ahead of this frame raised again, so it is owed, and its deadline comes due mid-drain.
                due.append(client.next_subscription_retry_at())
                client.retry_due_subscriptions(due[0])

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        client.whisper("typing", "hi")
        del written[:]

        client.retry_due_subscriptions(due[0])

        self.assertEqual(written, [build_whisper_unsubscribe_frame("cursors")], "the owed leave goes out at that deadline")

    def test_a_join_cancelled_after_an_owed_leave_went_out_is_written_at_the_next_deadline(self):
        """A listener added while the owed leave is written defers its join to that writer."""

        written: list = []
        cancel: list = [True]

        def on_write(owner: LunoraClient, frame: dict) -> None:
            if frame["type"] == "whisper_unsubscribe":
                owner.whisper_subscribe("cursors", lambda _value: None)
            if cancel and frame["type"] == "whisper_subscribe":
                cancel.clear()
                raise asyncio.CancelledError

        client = self._owing_client(written, on_write=on_write)

        with self.assertRaises(asyncio.CancelledError):
            client.retry_due_subscriptions(client.next_subscription_retry_at())
        client.retry_due_subscriptions(client.next_subscription_retry_at() or time.monotonic() + 3600)

        join = build_whisper_subscribe_frame("cursors")
        self.assertEqual(written, [build_whisper_unsubscribe_frame("cursors"), join, join])
        self.assertTrue(client.whisper("cursors", "hi"), "the room takes whispers again")

    def test_a_recovery_join_that_raises_is_written_again_at_the_next_deadline(self):
        written: list = []
        failures: list = [asyncio.CancelledError, OSError]

        def on_write(owner: LunoraClient, frame: dict) -> None:
            if frame["type"] == "whisper_unsubscribe":
                owner.whisper_subscribe("cursors", lambda _value: None)
            if failures and frame["type"] == "whisper_subscribe":
                raise failures.pop(0)("join failed")

        client = self._owing_client(written, on_write=on_write)

        with self.assertRaises(asyncio.CancelledError):
            client.retry_due_subscriptions(client.next_subscription_retry_at())
        # The recovery join raises a transport error: still owed, at the next deadline.
        client.retry_due_subscriptions(client.next_subscription_retry_at())
        client.retry_due_subscriptions(client.next_subscription_retry_at() or time.monotonic() + 3600)

        join = build_whisper_subscribe_frame("cursors")
        self.assertEqual(written, [build_whisper_unsubscribe_frame("cursors"), join, join, join])
        self.assertTrue(client.whisper("cursors", "hi"), "the room takes whispers again")

    def _interrupt_inside_owed_flush(self, client: LunoraClient) -> None:
        """Raise ``KeyboardInterrupt`` at the owed flush's first release after the one that claims it."""

        lock = _ReleaseHookedLock()
        client._lock = lock
        claimed: list = []

        def interrupt() -> None:
            if client._owed_flush_claim is None:
                return
            claimed.append(None)
            if len(claimed) == 2:
                lock.after_release = None
                raise KeyboardInterrupt

        lock.after_release = interrupt
        with self.assertRaises(KeyboardInterrupt):
            client.retry_due_subscriptions(time.monotonic() + 3600)
        lock.after_release = None

    def test_an_interrupt_as_an_owed_unsubscribe_is_taken_for_writing_leaves_it_owed(self):
        written: list = []
        client = _client()
        client.attach_socket(written.append)
        gone = build_unsubscribe_frame("gone")
        client._owed_unsubscribes["gone"] = gone
        client._owed_flush_at = 100.0
        del written[:]

        self._interrupt_inside_owed_flush(client)
        client.next_subscription_retry_at()
        client.retry_due_subscriptions(time.monotonic() + 3600)

        self.assertEqual(written, [gone], "the next flush writes the unsubscribe the interrupt cut off")

    def test_an_interrupt_as_an_owed_leave_is_taken_for_writing_leaves_it_owed(self):
        written: list = []
        client = self._owing_client(written)
        client.next_subscription_retry_at()

        self._interrupt_inside_owed_flush(client)
        client.next_subscription_retry_at()
        client.retry_due_subscriptions(time.monotonic() + 3600)

        self.assertEqual(written, [build_whisper_unsubscribe_frame("cursors")], "the next flush writes the leave the interrupt cut off")

    def test_debt_owed_while_a_retry_call_skips_a_drain_waits_its_own_window(self):
        """A retry call that finds a drain under way leaves the owed deadline alone.

        When the drain pays the old debt and owes a new frame meanwhile, the new one waits an ack window
        of its own.
        """

        gone = build_unsubscribe_frame("gone")
        leave = build_whisper_unsubscribe_frame("cursors")
        entered = threading.Event()
        go = threading.Event()

        def send(frame: dict) -> None:
            if frame == gone:
                entered.set()
                go.wait(WAIT)
            if frame == leave:
                raise OSError("leave failed")

        client = _client()
        client.attach_socket(send)
        client._owed_unsubscribes["gone"] = gone
        client._owed_whisper_leaves["cursors"] = None
        due = time.monotonic()
        client._owed_flush_at = due
        lock = _ReleaseHookedLock()
        client._lock = lock
        # Writes the owed leave behind the owed unsubscribe, blocked in the transport on the latter.
        drainer = threading.Thread(target=lambda: client.whisper("typing", "hi"), daemon=True)
        drainer.start()
        self.assertTrue(entered.wait(WAIT), "the drain is blocked writing the owed unsubscribe")
        caller = threading.current_thread()
        releases: list = []

        def after_release() -> None:
            if threading.current_thread() is not caller:
                return
            releases.append(None)
            if len(releases) == 2:
                # Past the retry call's look at the drain: the drain pays the old debt, and its leave
                # raises, so the leave is owed anew.
                go.set()
                drainer.join(WAIT)

        lock.after_release = after_release
        try:
            client.retry_due_subscriptions(due)
        finally:
            lock.after_release = None
            go.set()
            drainer.join(WAIT)
        self.assertFalse(drainer.is_alive(), "the drain ends")

        deadline = client.next_subscription_retry_at()
        self.assertIsNotNone(deadline)
        self.assertGreater(deadline, due, "the new debt does not inherit the deadline that came due")

    def test_a_replay_that_raises_after_its_cleanup_dropped_a_frame_is_written_at_the_retry_deadline(self):
        """Nothing else pumps the line on a socket that stays open: the failed replay's own deadline writes it."""

        written: list = []
        gone = build_unsubscribe_frame("gone")
        raised = [False]
        client = _client()
        sub_id = None

        def send(frame: dict) -> None:
            written.append(frame)
            if frame == gone:
                # Dropped: the replay waits behind this unsubscribe.
                client.handle_frame({"cursor": 7, "delta": ["older"], "id": sub_id, "type": "delta"})
            elif frame["type"] == "subscribe" and "sinceSeq" in frame["query"] and not raised[0]:
                raised[0] = True
                raise OSError("subscribe failed")

        client.attach_socket(send)
        client.subscribe("messages:list", {}, lambda _value: None)
        sub_id = next(iter(client._subs))
        client.handle_frame({"cursor": 5, "data": ["seed"], "id": sub_id, "type": "data"})
        client._owed_unsubscribes["gone"] = gone

        with self.assertRaises(OSError):
            client.resend_subscriptions()
        deadline = client.next_subscription_retry_at()
        self.assertIsNotNone(deadline, "the failed replay has a retry deadline of its own")
        del written[:]
        client.retry_due_subscriptions(deadline)

        self.assertEqual(
            [frame["query"].get("sinceSeq") for frame in written if frame["type"] == "subscribe"],
            [5],
            "the replay goes out at its deadline, from before the dropped change",
        )

    def test_old_stream_frames_leave_a_replay_held_behind_an_owed_leave_alone(self):
        written: list = []
        seen: list = []
        armed = False
        sub_id = None

        def on_write(client: LunoraClient, frame: dict) -> None:
            if not armed:
                return
            if frame == build_whisper_unsubscribe_frame("cursors"):
                # The replay waits behind this leave: none of the old stream's frames may move its base or cursor.
                for old in (
                    {"cursor": 7, "data": ["old"], "type": "data"},
                    {"cursor": 8, "delta": ["older"], "type": "delta"},
                    {"cursor": 9, "type": "resume"},
                    {"cursor": 10, "type": "settled"},
                ):
                    client.handle_frame({**old, "id": sub_id})
            elif frame["type"] == "subscribe":
                # Answered before its write returns, so the hold is already lifted.
                client.handle_frame({"cursor": 20, "data": ["new"], "id": sub_id, "type": "data"})

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        client.subscribe("messages:list", {}, seen.append)
        sub_id = next(frame["id"] for frame in written if frame["type"] == "subscribe")
        client.handle_frame({"cursor": 5, "data": ["seed"], "id": sub_id, "type": "data"})
        del seen[:]
        del written[:]
        armed = True

        client.resend_subscriptions()

        self.assertEqual(seen, [["new"]], "only the replay's own answer is delivered")
        replay = next(frame for frame in written if frame["type"] == "subscribe")
        self.assertEqual(replay["query"]["sinceSeq"], 5, "the replay resumes from the cursor it was built with")
        self.assertEqual(client._subs[sub_id].server_cursor, 20, "the replay's answer moved the cursor")

    def test_a_frame_for_a_resend_queued_behind_an_owed_leave_keeps_its_slot(self):
        written: list = []
        held: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.resend_subscriptions()
                sub_id = next(iter(client._subs))
                client.handle_frame({"id": sub_id, "type": "ack"})
                held.append(sub_id in client._resubscribe_slots)

        client = self._owing_client(written, on_write=on_write)
        client.subscribe("messages:list", {}, lambda _value: None)
        client.whisper("typing", "hi")

        self.assertEqual(held, [True], "the old stream's frame does not answer a replay never written")

    def test_a_queued_unsubscribe_that_raises_is_written_before_the_next_frame(self):
        written: list = []
        closes: list = []

        def on_write(_client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors") and closes:
                closes.pop()()

        # The second leave raises during subscribe, so the leave is still owed when the whisper goes out.
        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        closes.append(client.subscribe("messages:list", {}, lambda _value: None))
        self._raise_once(client, written, lambda frame: frame["type"] == "unsubscribe")
        client.whisper("typing", "hi")
        del written[:]

        client.whisper("typing", "again")

        self.assertEqual([frame["type"] for frame in written], ["unsubscribe", "whisper"])

    def test_an_owed_unsubscribe_whose_write_replaces_the_socket_keeps_the_frame_off_it(self):
        written: list = []
        closes: list = []
        replace: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors") and closes:
                closes.pop()()
            elif frame["type"] == "unsubscribe" and replace:
                replace.pop()
                client.attach_socket(lambda _frame: None)

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        closes.append(client.subscribe("messages:list", {}, lambda _value: None))
        self._raise_once(client, written, lambda frame: frame["type"] == "unsubscribe")
        client.whisper("typing", "hi")
        replace.append(True)
        del written[:]

        self.assertFalse(client.whisper("typing", "again"), "the whisper was not written")
        self.assertEqual([frame["type"] for frame in written], ["unsubscribe"])

    def test_a_drain_writes_an_owed_unsubscribe_before_a_queued_subscribe(self):
        written: list = []
        closes: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors") and closes:
                closes.pop()()
                client.subscribe("messages:other", {}, lambda _value: None)

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        closes.append(client.subscribe("messages:list", {}, lambda _value: None))
        self._raise_once(client, written, lambda frame: frame["type"] == "unsubscribe")
        del written[:]

        client.whisper("typing", "hi")

        self.assertEqual([frame["type"] for frame in written], ["whisper_unsubscribe", "whisper", "unsubscribe", "unsubscribe", "subscribe"])

    def test_a_resend_queued_behind_an_owed_leave_stays_frozen_while_an_owed_unsubscribe_goes_ahead_of_it(self):
        written: list = []
        frozen: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.resend_subscriptions()
            elif frame == build_unsubscribe_frame("gone:2"):
                frozen.append(next(iter(client._subs)) in client._unsent_replays)

        client = self._owing_client(written, on_write=on_write)
        for gone in ("gone:1", "gone:2"):
            client._owed_unsubscribes[gone] = build_unsubscribe_frame(gone)
        client.subscribe("messages:list", {}, lambda _value: None)

        self.assertEqual(frozen, [True], "the old stream's frames cannot move the cursor of a replay not yet written")

    def test_a_resend_written_behind_an_owed_unsubscribe_stays_frozen_until_it_goes_out(self):
        frozen: list = []
        client = _client()

        def send(frame: dict) -> None:
            if frame == build_unsubscribe_frame("gone"):
                frozen.append(next(iter(client._subs)) in client._unsent_replays)

        client.attach_socket(send)
        client.subscribe("messages:list", {}, lambda _value: None)
        client._owed_unsubscribes["gone"] = build_unsubscribe_frame("gone")
        client.resend_subscriptions()

        self.assertEqual(frozen, [True])
        self.assertEqual(client._unsent_replays, set(), "the freeze lifts once the replay is written")

    def test_a_replay_behind_a_cancelled_owed_unsubscribe_is_written_and_answered_at_the_next_retry(self):
        written: list = []
        seen: list = []
        cancel = [True]
        client = _client()

        def send(frame: dict) -> None:
            if cancel[0] and frame == build_unsubscribe_frame("gone"):
                cancel[0] = False
                raise asyncio.CancelledError
            written.append(frame)

        client.attach_socket(send)
        client.subscribe("messages:list", {}, seen.append)
        sub_id = next(iter(client._subs))
        client.handle_frame({"cursor": 5, "data": ["seed"], "id": sub_id, "type": "data"})
        client._owed_unsubscribes["gone"] = build_unsubscribe_frame("gone")
        del seen[:]
        del written[:]

        with self.assertRaises(asyncio.CancelledError):
            client.resend_subscriptions()
        # The idle flush pays the owed unsubscribe first, so the replay is written with no debt ahead.
        client.next_subscription_retry_at()
        client.retry_due_subscriptions(time.monotonic() + 3600)

        self.assertEqual(written[0], build_unsubscribe_frame("gone"))
        replays = [frame for frame in written if frame["type"] == "subscribe"]
        self.assertEqual(len(replays), 1, "the replay goes out once the owed unsubscribe is paid")
        self.assertEqual(replays[0]["query"]["sinceSeq"], 5, "it resumes from the cursor it was built with")
        client.handle_frame({"cursor": 20, "data": ["new"], "id": sub_id, "type": "data"})
        self.assertEqual(seen, [["new"]], "the replay's answer is applied")

    def test_an_owed_unsubscribe_goes_out_at_its_retry_deadline_on_an_idle_socket(self):
        written: list = []
        client = _client()
        client.attach_socket(written.append)
        client._owed_unsubscribes["gone"] = build_unsubscribe_frame("gone")
        del written[:]

        deadline = client.next_subscription_retry_at()
        self.assertIsNotNone(deadline, "an owed frame has a deadline")
        client.retry_due_subscriptions(deadline - 0.001)
        self.assertEqual(written, [], "not before it")
        client.retry_due_subscriptions(deadline)

        self.assertEqual(written, [build_unsubscribe_frame("gone")])
        self.assertIsNone(client.next_subscription_retry_at(), "nothing is owed any more")

    def test_an_owed_leave_that_raises_at_its_retry_deadline_is_tried_again_at_the_next(self):
        written: list = []
        client = self._owing_client(written, leave_failures=2)

        first = client.next_subscription_retry_at()
        client.retry_due_subscriptions(first)
        self.assertEqual(written, [build_whisper_unsubscribe_frame("cursors")], "the leave was tried")
        second = client.next_subscription_retry_at()
        self.assertIsNotNone(second, "it raised, so it is owed again")
        self.assertGreater(second, first)
        client.retry_due_subscriptions(second)

        self.assertEqual(written, [build_whisper_unsubscribe_frame("cursors")] * 2)
        self.assertIsNone(client.next_subscription_retry_at())

    def test_a_retry_whose_owed_write_replaces_the_socket_writes_nothing_more_on_the_old_one(self):
        old: list = []
        new: list = []
        client = _client()

        def send(frame: dict) -> None:
            old.append(frame)
            if frame == build_unsubscribe_frame("gone"):
                client.attach_socket(new.append)
                client.resend_subscriptions()

        client.attach_socket(send)
        for index in range(5):
            client.subscribe("messages:list", {"channel": f"c{index}"}, lambda _value: None)
        client._retries.deadlines[next(iter(client._subs))] = 0.0
        client._owed_unsubscribes["gone"] = build_unsubscribe_frame("gone")
        client.next_subscription_retry_at()
        del old[:]

        client.retry_due_subscriptions(time.monotonic() + 3600)

        self.assertEqual(old, [build_unsubscribe_frame("gone")], "neither the hinted retry nor the new socket's paced replays")
        self.assertEqual(len([frame for frame in new if frame["type"] == "subscribe"]), 3, "the new socket keeps its own pacing")

    def test_a_cancelled_owed_write_at_its_retry_deadline_keeps_the_due_query_retries(self):
        client = _client()

        def send(frame: dict) -> None:
            if frame == build_unsubscribe_frame("gone"):
                raise asyncio.CancelledError

        client.attach_socket(send)
        client.subscribe("messages:list", {}, lambda _value: None)
        sub_id = next(iter(client._subs))
        client._retries.deadlines[sub_id] = 0.0
        client._owed_unsubscribes["gone"] = build_unsubscribe_frame("gone")
        client.next_subscription_retry_at()

        with self.assertRaises(asyncio.CancelledError):
            client.retry_due_subscriptions(time.monotonic() + 3600)

        self.assertIn(sub_id, client._retries.deadlines, "the retry still has a deadline on this socket")

    def test_a_close_during_an_owed_write_at_its_retry_deadline_writes_nothing_more(self):
        written: list = []
        client = _client()

        def send(frame: dict) -> None:
            written.append(frame)
            if frame == build_unsubscribe_frame("gone:1"):
                client.close()

        client.attach_socket(send)
        for gone in ("gone:1", "gone:2"):
            client._owed_unsubscribes[gone] = build_unsubscribe_frame(gone)
        del written[:]

        client.retry_due_subscriptions(client.next_subscription_retry_at())

        self.assertEqual(written, [build_unsubscribe_frame("gone:1")])
        self.assertIsNone(client.next_subscription_retry_at(), "a closed client arms no retry for its owed frames")

    def test_an_owed_frame_paid_by_a_later_frame_takes_its_deadline_with_it(self):
        written: list = []
        client = _client()
        client.attach_socket(written.append)
        client._owed_unsubscribes["gone:1"] = build_unsubscribe_frame("gone:1")
        armed = client.next_subscription_retry_at()
        client.whisper("typing", "hi")
        client._owed_unsubscribes["gone:2"] = build_unsubscribe_frame("gone:2")
        del written[:]

        client.retry_due_subscriptions(armed)

        self.assertEqual(written, [], "a frame owed after the last one was paid waits a whole ack window")

    def test_a_new_socket_does_not_inherit_the_old_ones_owed_frame_deadline(self):
        written: list = []
        client = _client()
        client.attach_socket(lambda _frame: None)
        client._owed_unsubscribes["gone"] = build_unsubscribe_frame("gone")
        armed = client.next_subscription_retry_at()

        client.attach_socket(written.append)
        client._owed_unsubscribes["late"] = build_unsubscribe_frame("late")
        del written[:]
        client.retry_due_subscriptions(armed)

        self.assertEqual(written, [], "a frame owed on the new socket waits a whole ack window")

    def test_a_retired_socket_sender_is_not_kept_alive(self):
        class _Sender:
            def __call__(self, frame: dict) -> None:
                pass

        for name, retire in (("detach", LunoraClient.detach_socket), ("close", LunoraClient.close)):
            with self.subTest(name):
                client = _client()
                sender = _Sender()
                client.attach_socket(sender)
                released = weakref.ref(sender)
                del sender
                retire(client)
                gc.collect()

                self.assertIsNone(released())

    def test_a_resend_queued_behind_an_owed_leave_keeps_its_slot_past_its_ack_deadline(self):
        written: list = []
        held: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.resend_subscriptions()
                client.retry_due_subscriptions(time.monotonic() + 3600)
                held.append(next(iter(client._subs)) in client._resubscribe_slots)

        client = self._owing_client(written, on_write=on_write)
        client.subscribe("messages:list", {}, lambda _value: None)

        self.assertEqual(held, [True], "a replay not yet written has no answer to wait for")

    def test_a_queued_shape_subscribe_that_raises_reaches_its_error_callback(self):
        written: list = []
        errors: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.subscribe_shape("messages", {}, lambda _rows: None, errors.append)

        client = self._owing_client(written, on_write=on_write)
        self._raise_once(client, written, lambda frame: frame["type"] == "shape_subscribe")
        client.whisper("typing", "hi")

        self.assertEqual(len(errors), 1, "the shape hears its subscribe was not written")

    def test_a_queued_subscribe_interrupted_by_a_cancellation_is_due_for_retry(self):
        written: list = []

        class Cancelled(BaseException):
            pass

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.subscribe("messages:list", {}, lambda _value: None)

        client = self._owing_client(written, on_write=on_write)
        attachment = client._send.args[0]
        original = attachment.send

        def send(frame: dict) -> None:
            if frame["type"] == "subscribe":
                raise Cancelled
            original(frame)

        attachment.send = send
        with self.assertRaises(Cancelled):
            client.whisper("typing", "hi")

        self.assertIsNotNone(client.next_subscription_retry_at(), "the interrupted subscribe is retried")

    def test_a_queued_resend_keeps_its_query_frozen_until_it_goes_out_and_after_it_raises(self):
        case = load("ws-frames.json")["pageDeltaPoisonCases"][0]
        freeze, later = case["steps"][0]["frame"], case["steps"][1]["frame"]
        written: list = []
        seen: list = []

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame == build_whisper_unsubscribe_frame("cursors"):
                client.resend_subscriptions()
                # The re-subscribe is still queued: the dropped change is still unapplied.
                client.handle_frame(later)

        client = self._owing_client(written, leave_failures=2, on_write=on_write)
        client.subscribe("messages:list", {"channel": "general"}, seen.append, lambda _error: None)
        client.handle_frame(case["seedFrame"])
        client.handle_frame(freeze)
        self._raise_once(client, written, lambda frame: frame["type"] == "subscribe")
        seen.clear()

        client.whisper("typing", "hi")
        client.handle_frame(later)

        self.assertEqual(seen, [], "the cursor stays frozen while the re-subscribe waits and after it raised")

    def test_a_replacement_socket_writes_its_own_owed_leave_while_the_old_one_writes(self):
        written: list = []
        replacement: list = []
        failures = {"whisper_subscribe": 1, "whisper_unsubscribe": 1}

        def replacement_send(frame: dict) -> None:
            replacement.append(frame)
            if failures.get(frame["type"]):
                failures[frame["type"]] -= 1
                raise OSError(frame["type"] + " failed")

        def on_write(client: LunoraClient, frame: dict) -> None:
            if frame["type"] != "whisper_unsubscribe":
                return
            client.attach_socket(replacement_send)
            with self.assertRaises(OSError):
                client.whisper_subscribe("other", lambda _value: None)
            del replacement[:]
            client.whisper("typing", "new")

        self._owing_client(written, on_write=on_write).whisper("typing", "old")

        self.assertEqual(replacement, [build_whisper_unsubscribe_frame("other"), build_whisper_frame("typing", encode_wire("new"))])

    def test_a_cancelled_corrective_leave_carries_the_join_error(self):
        client = _client()

        def send(frame: dict) -> None:
            if frame["type"] == "whisper_subscribe":
                raise OSError("join failed")
            if frame["type"] == "whisper_unsubscribe":
                raise asyncio.CancelledError()

        client.attach_socket(send)
        with self.assertRaises(asyncio.CancelledError) as raised:
            client.whisper_subscribe("cursors", lambda _value: None)

        self.assertIsInstance(raised.exception.__cause__, OSError)
        self.assertEqual(str(raised.exception.__cause__), "join failed")

    def test_a_failed_join_is_retried_for_a_listener_that_joined_while_it_was_written(self):
        client = _client()
        written: list = []
        second_leave: list = []

        def send(frame: dict) -> None:
            written.append(frame)
            if frame["type"] == "whisper_subscribe" and len(written) == 2:
                second_leave.append(client.whisper_subscribe("cursors", lambda _value: None))
                raise OSError("socket closed")

        client.attach_socket(send)
        with self.assertRaises(OSError):
            client.whisper_subscribe("cursors", lambda _value: None)

        self.assertEqual([frame["type"] for frame in written], ["connect", "whisper_subscribe", "whisper_subscribe"])
        second_leave[0]()
        self.assertEqual(written[-1], {"topic": "cursors", "type": "whisper_unsubscribe"})

    def test_a_join_made_as_the_writer_finishes_is_written(self):
        client = _client()
        lock = _ReleaseHookedLock()
        client._lock = lock
        written: list = []
        writer = threading.get_ident()
        releases = [0]
        joined = threading.Event()

        def join_on_another_thread() -> None:
            # The writer's second release after its leave returns follows its check that nothing
            # is left to write. A join made from then on must find no writer and write itself.
            if threading.get_ident() != writer or written[-1]["type"] != "whisper_unsubscribe":
                return
            releases[0] += 1
            if releases[0] == 2:
                other = threading.Thread(target=lambda: (client.whisper_subscribe("cursors", lambda _value: None), joined.set()))
                other.start()
                other.join(timeout=5)

        client.attach_socket(written.append)
        leave = client.whisper_subscribe("cursors", lambda _value: None)
        lock.after_release = join_on_another_thread
        leave()

        self.assertTrue(joined.is_set(), "the join must not block")
        self.assertEqual(written[-1], {"topic": "cursors", "type": "whisper_subscribe"})

    def test_a_subscribe_after_a_failed_deferred_join_writes_the_join_again(self):
        client = _client()
        written: list = []
        failing = [True]

        def send(frame: dict) -> None:
            written.append(frame)
            if frame["type"] == "whisper_unsubscribe":
                # Waits for the leave in flight, so its join is written after this returns.
                client.whisper_subscribe("cursors", lambda _value: None)
            elif frame["type"] == "whisper_subscribe" and len(written) == 4 and failing[0]:
                failing[0] = False
                raise OSError("socket closed")

        client.attach_socket(send)
        client.whisper_subscribe("cursors", lambda _value: None)()
        self.assertEqual([frame["type"] for frame in written], ["connect", "whisper_subscribe", "whisper_unsubscribe", "whisper_subscribe"])

        client.whisper_subscribe("cursors", lambda _value: None)

        self.assertEqual([frame["type"] for frame in written][4:], ["whisper_subscribe"])

    def test_a_retried_join_does_not_replay_the_failed_attempts_refusal(self):
        client = _client()
        written: list = []
        refusal = {"error": {"code": "NOT_IMPLEMENTED", "message": "unsupported"}, "topic": "cursors", "type": "error"}
        waiting_errors: list = []
        retry_errors: list = []
        later_errors: list = []

        def send(frame: dict) -> None:
            written.append(frame)
            if frame["type"] == "whisper_unsubscribe":
                client.whisper_subscribe("cursors", lambda _value: None, waiting_errors.append)
            elif frame["type"] == "whisper_subscribe" and len(written) == 4:
                # The deferred join is refused, then its write fails.
                handle(refusal)
                raise OSError("socket closed")

        handle = client.attach_socket(send)
        client.whisper_subscribe("cursors", lambda _value: None)()
        self.assertEqual([error.code for error in waiting_errors], ["NOT_IMPLEMENTED"])

        client.whisper_subscribe("cursors", lambda _value: None, retry_errors.append)
        client.whisper_subscribe("cursors", lambda _value: None, later_errors.append)

        self.assertEqual([frame["type"] for frame in written][4:], ["whisper_subscribe"], "the retry writes the join")
        self.assertEqual(retry_errors, [], "the retry hears its own join's verdict, not the failed one's")
        self.assertEqual(later_errors, [], "the retried join forgot the failed one's refusal")

    def test_a_failed_leave_leaves_the_topic_to_be_joined_again(self):
        client = _client()
        written: list = []

        def send(frame: dict) -> None:
            written.append(frame)
            if frame["type"] == "whisper_unsubscribe":
                raise OSError("socket closed")

        client.attach_socket(send)
        leave = client.whisper_subscribe("cursors", lambda _value: None)
        with self.assertRaises(OSError):
            leave()
        self.assertEqual(client._whisper_memberships, {}, "a topic with no listeners keeps no state")

        client.whisper_subscribe("cursors", lambda _value: None)

        self.assertEqual(written[-1], {"topic": "cursors", "type": "whisper_subscribe"}, "the reopened topic is joined")

    def test_a_room_send_does_not_overtake_a_join_waiting_for_a_leave(self):
        client = _client()
        written: list = []
        rooms: list = []
        sent: list = []

        def send(frame: dict) -> None:
            written.append(frame)
            if frame["type"] == "whisper_unsubscribe":
                rooms.append(client.connect_room("lobby", lambda _value: None))
                sent.append(rooms[-1].send("hi"))

        client.attach_socket(send)
        client.connect_room("lobby", lambda _value: None).close()

        self.assertEqual(sent, [False])
        self.assertEqual([frame["type"] for frame in written], ["connect", "whisper_subscribe", "whisper_unsubscribe", "whisper_subscribe"])
        self.assertTrue(rooms[0].send("hi"))
        self.assertEqual(written[-1]["type"], "whisper")

    def test_the_topic_cap_refusal_reaches_every_topic_until_it_is_left(self):
        client = _client()
        cursor_errors: list = []
        typing_errors: list = []
        room_errors: list = []
        client.whisper_subscribe("cursors", lambda _value: None, cursor_errors.append)
        leave_typing = client.whisper_subscribe("typing", lambda _value: None, typing_errors.append)
        client.connect_room("general", lambda _value: None, room_errors.append)
        leave_typing()

        cap = {"code": "TOO_MANY_WHISPER_TOPICS", "error": {"code": "TOO_MANY_WHISPER_TOPICS", "message": "cap reached"}, "type": "error"}
        client.handle_frame(cap)
        # An id-less error that is not a whisper verdict reaches no whisper callback.
        client.handle_frame({"error": {"code": "INTERNAL", "message": "boom"}, "type": "error"})

        self.assertEqual([error.code for error in cursor_errors], ["TOO_MANY_WHISPER_TOPICS"])
        self.assertEqual([error.code for error in room_errors], ["TOO_MANY_WHISPER_TOPICS"])
        self.assertEqual(typing_errors, [])

    def test_a_raising_on_error_does_not_stop_the_cap_refusal_or_the_next_frame(self):
        client = _client()
        heard: list = []

        def raising(_error) -> None:
            raise RuntimeError("application on_error failed")

        client.whisper_subscribe("cursors", lambda _value: None, raising)
        client.whisper_subscribe("typing", heard.append, lambda error: heard.append(error.code))

        cap = {"code": "TOO_MANY_WHISPER_TOPICS", "error": {"code": "TOO_MANY_WHISPER_TOPICS", "message": "cap reached"}, "type": "error"}
        with self.assertLogs("lunora", level="ERROR"):
            client.handle_frame(cap)
        client.handle_frame({"data": encode_wire("hi"), "topic": "typing", "type": "whisper"})

        self.assertEqual(heard, ["TOO_MANY_WHISPER_TOPICS", "hi"])

    def test_closing_one_of_two_equal_on_errors_keeps_the_other_without_comparing_them(self):
        compared: list = []

        class Recorder:
            def __init__(self, name: str) -> None:
                self.name = name
                self.codes: list = []

            def __call__(self, error) -> None:
                self.codes.append(error.code)

            def __eq__(self, other: object) -> bool:
                compared.append(self.name)
                return isinstance(other, Recorder)

            __hash__ = object.__hash__

        client = _client()
        first = Recorder("first")
        second = Recorder("second")
        client.whisper_subscribe("cursors", lambda _value: None, first)
        leave_second = client.whisper_subscribe("cursors", lambda _value: None, second)
        leave_second()

        client.handle_frame({"code": "NOT_IMPLEMENTED", "error": {"code": "NOT_IMPLEMENTED", "message": "unsupported"}, "topic": "cursors", "type": "error"})

        self.assertEqual(first.codes, ["NOT_IMPLEMENTED"])
        self.assertEqual(second.codes, [])
        self.assertEqual(compared, [])

    def test_connect_room_joins_relays_and_leaves(self):
        sent: list = []
        client = _client()
        client.attach_socket(sent.append)

        room = client.connect_room("general", lambda _value: None)
        self.assertEqual(sent[-1], {"topic": "room:general", "type": "whisper_subscribe"})
        self.assertTrue(room.send({"text": "hi"}))
        self.assertEqual(sent[-1], CLIENT_FRAMES["whisper-send"])
        room.close()
        self.assertEqual(sent[-1], CLIENT_FRAMES["whisper-unsubscribe"])

    def test_a_raising_token_expiry_listener_does_not_break_detach(self):
        ran: list = []

        def boom() -> None:
            raise RuntimeError("listener bug")

        client = _client(ws_token="session")
        client.on_token_expired(boom)
        client.on_token_expired(lambda: ran.append(1))
        client.attach_socket(lambda _frame: None)

        with self.assertLogs("lunora", level="ERROR"):
            client.detach_socket(4001, "")
        self.assertEqual(ran, [1])
        self.assertFalse(client.online)

    def test_a_raising_whisper_listener_does_not_break_the_frame_handler(self):
        def boom(_value) -> None:
            raise RuntimeError("listener bug")

        delivered: list = []
        client = _client()
        client.whisper_subscribe("room:general", boom)
        client.whisper_subscribe("room:general", delivered.append)

        with self.assertLogs("lunora", level="ERROR"):
            client.handle_frame({"type": "whisper", "topic": "room:general", "data": {"text": "x"}})
        self.assertEqual(delivered, [{"text": "x"}])

    def test_malformed_whispers_are_ignored_and_never_raise(self):
        delivered: list = []
        client = _client()
        client.whisper_subscribe("room:general", delivered.append)

        for frame in (
            {"type": "whisper", "topic": ""},
            {"type": "whisper", "topic": None, "data": 1},
            {"type": "whisper", "topic": 7, "data": 1},
            ["whisper"],
        ):
            with self.subTest(frame=frame):
                client.handle_frame(frame)
        self.assertEqual(delivered, [])

    def test_a_detach_made_during_the_connect_write_stays_in_force(self):
        client = _client()
        sent = []

        def connect_sender(frame):
            sent.append(frame["type"])
            if frame["type"] == "connect":
                client.detach_socket()

        client.attach_socket(connect_sender)

        self.assertFalse(client.online, "a detach made by the connect sender must not be undone")
        self.assertFalse(client.whisper("room:general", "hi"), "nothing is sent on a detached socket")
        self.assertEqual(sent, ["connect"])

    def test_a_closed_room_refuses_sends(self):
        client = _client()
        sent = []
        client.attach_socket(sent.append)
        room = client.connect_room("general", lambda _value: None)
        client.whisper_subscribe("room:general", lambda _value: None)
        room.close()

        self.assertFalse(room.send("after close"), "a closed room must report its send as not sent")
        self.assertNotIn("whisper", [frame["type"] for frame in sent], "and must write no whisper frame")


if __name__ == "__main__":
    unittest.main()
