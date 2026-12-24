"""The default transport keeps its connection alive between calls instead of opening one per call.

Python is the only port with a built-in HTTP transport, so reuse — and what a stale reused
connection may and may not replay — is asserted here rather than in a shared conformance case.
Every server below is local; waits are on what the server or socket reports, bounded by
``TIMEOUT`` only so a regression fails instead of hanging the suite.
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import http.client
import http.server
import json
import os
import select
import socket
import socketserver
import sys
import threading
import unittest
import unittest.mock
import urllib.error
import urllib.request
import warnings
from typing import Optional

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from lunora import client as client_module
from lunora.client import LunoraClient, _HttpPool, _urlopen_post, parse_rpc_response
from lunora.errors import REPLY_TOO_LARGE, LunoraError
from lunora.offline import OfflineQueue, QueuedMutation

TIMEOUT = 5.0

RESULT = json.dumps({"result": 1}).encode("utf-8")

PADDING = "x" * 100


class _Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True

    def setup(self) -> None:
        super().setup()
        with self.server.lock:
            self.index = len(self.server.connections)
            self.server.connections.append(self.connection)
            self.ended = threading.Event()
            self.server.ended.append(self.ended)

    def finish(self) -> None:
        super().finish()
        self.ended.set()

    def do_POST(self) -> None:  # BaseHTTPRequestHandler's own naming
        body = self.rfile.read(int(self.headers.get("content-length", 0)))
        with self.server.lock:
            self.server.requests.append((self.index, dict(self.headers), body))
            action = self.server.script.get(len(self.server.requests), "ok")
        if isinstance(action, tuple):
            self._reply(*action)
            return
        if action == "short":
            # Fewer bytes than the Content-Length promised, then gone.
            self.send_response(200)
            self.send_header("content-length", str(len(RESULT) + 10))
            self.end_headers()
            self.wfile.write(RESULT)
            self.close_connection = True
            return
        if action == "echo":
            # One slot per batch entry, or one reply for a single call, each result `PADDING` long.
            calls = json.loads(body).get("calls")
            reply = (
                {"results": [{"body": {"commitCursor": 1, "result": PADDING}, "id": call["id"]} for call in calls]}
                if calls
                else {"commitCursor": 1, "result": PADDING}
            )
            self._reply(200, json.dumps(reply).encode("utf-8"))
            return
        if action == "drop":
            # Read in full, then gone without a byte of reply: the server may have run it.
            self.close_connection = True
            return
        if action == "redirect":
            self.send_response(302)
            self.send_header("location", "http://127.0.0.1:9/stolen")
            self.send_header("content-length", "0")
            self.send_header("connection", "close")
            self.end_headers()
            return
        if action == "error":
            envelope = json.dumps({"error": {"code": "INTERNAL", "message": "bad gateway"}}).encode("utf-8")
            self.send_response(502)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(envelope)))
            self.end_headers()
            self.wfile.write(envelope)
            return
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(RESULT)))
        self.end_headers()
        self.wfile.write(RESULT)

    def _reply(self, status: int, reply: bytes) -> None:
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(reply)))
        self.end_headers()
        self.wfile.write(reply)

    def log_message(self, *_args: object) -> None:
        pass


class _Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True

    def __init__(self, script: Optional[dict] = None) -> None:
        super().__init__(("127.0.0.1", 0), _Handler)
        self.lock = threading.Lock()
        self.connections: list = []
        self.ended: list = []
        self.requests: list = []
        #: What to do with the Nth request (1-based): a named action, or a ``(status, body)`` reply.
        #: Anything unnamed is answered 200.
        self.script = script or {}

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.server_address[1]}/_lunora/rpc"


def _parked_socket(pool: _HttpPool) -> socket.socket:
    """The calling thread's idle connection's socket."""

    return pool._local.parked.connection.sock


class TestConnectionReuse(unittest.TestCase):
    def _serve(self, script: Optional[dict] = None) -> _Server:
        server = _Server(script)
        # A short poll so `shutdown` in cleanup returns promptly; it is the loop's stop check, not a wait in a test.
        threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return server

    def _pool(self) -> _HttpPool:
        pool = _HttpPool(TIMEOUT)
        self.addCleanup(pool.close)
        return pool

    def test_sequential_calls_share_one_connection(self):
        server = self._serve()
        client = LunoraClient(server.url.rsplit("/_lunora", 1)[0])
        self.addCleanup(client.close)

        for _ in range(5):
            self.assertEqual(client._http_post(server.url, {"content-type": "application/json"}, b"{}"), (200, {"result": 1}))

        self.assertEqual(len(server.connections), 1)
        self.assertEqual(len(server.requests), 5)

    def test_concurrent_calls_open_at_most_one_connection_per_worker(self):
        server = self._serve()
        workers = 4
        client = LunoraClient(server.url.rsplit("/_lunora", 1)[0])
        self.addCleanup(client.close)
        executor = concurrent.futures.ThreadPoolExecutor(max_workers=workers)
        self.addCleanup(executor.shutdown)

        async def waves() -> None:
            asyncio.get_running_loop().set_default_executor(executor)
            for _ in range(5):
                self.assertEqual(await asyncio.gather(*(client.query("messages:list") for _ in range(20))), [1] * 20)

        asyncio.run(waves())

        self.assertEqual(len(server.requests), 100)
        self.assertLessEqual(len(server.connections), workers)

    def test_close_closes_the_idle_connections(self):
        server = self._serve()
        client = LunoraClient(server.url.rsplit("/_lunora", 1)[0])
        client._http_post(server.url, {}, b"{}")
        self.assertFalse(server.ended[0].is_set(), "the connection is kept between calls")

        client.close()

        self.assertTrue(server.ended[0].wait(TIMEOUT), "close() must close the idle connection")

    def test_a_call_in_flight_at_close_closes_its_connection_when_it_returns(self):
        server = self._serve()
        pool = _HttpPool(TIMEOUT)
        pool.close()

        self.assertEqual(pool.post(server.url, {}, b"{}"), (200, {"result": 1}))

        self.assertTrue(server.ended[0].wait(TIMEOUT), "a closed pool parks nothing")

    def test_a_worker_thread_that_ends_closes_its_connection(self):
        server = self._serve()
        pool = self._pool()
        replies: list = []
        worker = threading.Thread(target=lambda: replies.append(pool.post(server.url, {}, b"{}")))
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always", ResourceWarning)
            worker.start()
            worker.join(TIMEOUT)
            ended = server.ended[0].wait(TIMEOUT)

        self.assertEqual(replies, [(200, {"result": 1})])
        self.assertTrue(ended, "the thread's idle connection must end with it")
        # Closed, not left for the collector to find open.
        self.assertEqual([str(warning.message) for warning in caught if issubclass(warning.category, ResourceWarning)], [])

    def test_a_connection_the_server_closed_while_idle_is_replaced_before_anything_is_written(self):
        server = self._serve()
        pool = self._pool()
        pool.post(server.url, {}, b"{}")

        # Half-closed from the server's side while idle; wait until the client can see it, so the
        # next call is the stale-socket case and not a race with the FIN.
        server.connections[0].shutdown(socket.SHUT_WR)
        readable, _, _ = select.select([_parked_socket(pool)], [], [], TIMEOUT)
        self.assertTrue(readable)

        self.assertEqual(pool.post(server.url, {}, b"{}"), (200, {"result": 1}))

        self.assertEqual(len(server.connections), 2)
        self.assertEqual([index for index, _headers, _body in server.requests], [0, 1], "each request reached the server once")

    def test_a_reused_connection_dropped_after_reading_replays_a_keyed_write_once(self):
        # The shard deduplicates on the mutation id, so a replay of a write that did run returns its
        # recorded result rather than running it again.
        server = self._serve({2: "drop"})
        pool = self._pool()
        keyed = {"content-type": "application/json", "x-lunora-mutation-id": "m-1", "x-lunora-client-id": "c-1"}
        pool.post(server.url, {}, b"{}")

        self.assertEqual(pool.post(server.url, keyed, b'{"path":"messages:send"}'), (200, {"result": 1}))

        sent = [(index, headers.get("X-Lunora-Mutation-Id"), headers.get("X-Lunora-Client-Id"), body) for index, headers, body in server.requests[1:]]
        self.assertEqual(sent, [(0, "m-1", "c-1", b'{"path":"messages:send"}'), (1, "m-1", "c-1", b'{"path":"messages:send"}')])

    def test_a_reused_connection_dropped_after_reading_does_not_replay_an_unkeyed_call(self):
        # A query and an action look the same on the wire, and an action may have run.
        server = self._serve({2: "drop"})
        pool = self._pool()
        pool.post(server.url, {}, b"{}")

        with self.assertRaises(ConnectionError):
            pool.post(server.url, {"content-type": "application/json"}, b'{"path":"payments:charge"}')

        self.assertEqual(len(server.requests), 2, "sent once")
        self.assertEqual(len(server.connections), 1, "no second connection was opened for it")

    def _through_one_worker(self, server: _Server, call) -> list:
        """Run ``call(client)`` twice on a one-thread executor, so the second reuses the first's connection."""

        client = LunoraClient(server.url.rsplit("/_lunora", 1)[0])
        self.addCleanup(client.close)
        executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
        self.addCleanup(executor.shutdown)

        async def attempt() -> object:
            try:
                return await call(client)
            except ConnectionError as failure:
                return failure

        async def twice() -> list:
            asyncio.get_running_loop().set_default_executor(executor)
            first = await attempt()
            return [first, await attempt()]

        return asyncio.run(twice())

    def test_a_query_dropped_on_a_reused_connection_is_sent_again(self):
        # A query only reads, so running it twice is harmless.
        server = self._serve({2: "drop"})

        outcomes = self._through_one_worker(server, lambda client: client.query("messages:list"))

        self.assertEqual(outcomes, [1, 1])
        self.assertEqual([index for index, _headers, _body in server.requests], [0, 0, 1])

    def test_an_action_dropped_on_a_reused_connection_is_not_sent_again(self):
        server = self._serve({2: "drop"})

        outcomes = self._through_one_worker(server, lambda client: client.action("payments:charge"))

        self.assertEqual(outcomes[0], 1)
        self.assertIsInstance(outcomes[1], ConnectionError)
        self.assertEqual(len(server.requests), 2, "the action reached the server once")

    def test_a_write_that_fails_on_a_reused_connection_is_sent_on_a_fresh_one(self):
        # The request never fully left, so the server cannot have run it: replayed even unkeyed.
        server = self._serve()
        pool = self._pool()
        pool.post(server.url, {}, b"{}")
        stale = pool._local.parked.connection

        def broken(_data: bytes) -> None:
            raise BrokenPipeError("the peer is gone")

        stale.send = broken

        self.assertEqual(pool.post(server.url, {}, b'{"path":"payments:charge"}'), (200, {"result": 1}))

        self.assertEqual(len(server.connections), 2)
        self.assertEqual([index for index, _headers, _body in server.requests], [0, 1])

    def test_a_redirect_on_a_reused_connection_is_returned_not_followed_or_replayed(self):
        server = self._serve({2: "redirect"})
        pool = self._pool()
        pool.post(server.url, {}, b"{}")

        status, parsed = pool.post(server.url, {"authorization": "Bearer s3cret", "x-lunora-mutation-id": "m-1"}, b"{}")

        self.assertEqual((status, parsed), (302, {}))
        self.assertEqual(len(server.requests), 2)
        self.assertEqual(len(server.connections), 1)

    def test_a_reset_under_a_refusal_body_still_returns_its_status(self):
        # A server refusing a POST it never read often resets it under the body read; whether that
        # happens on loopback is timing, so the reset is forced here.
        server = self._serve({1: "redirect", 2: "ok"})
        pool = self._pool()

        with unittest.mock.patch.object(http.client.HTTPResponse, "read", side_effect=ConnectionResetError("reset")):
            self.assertEqual(pool.post(server.url, {}, b"{}"), (302, {}))
            with self.assertRaises(ConnectionResetError, msg="a 2xx body that cannot be read is not a reply"):
                pool.post(server.url, {}, b"{}")

        self.assertEqual(len(server.requests), 2)

    def test_an_error_envelope_is_returned_with_its_status(self):
        server = self._serve({1: "error", 2: "ok"})
        pool = self._pool()

        self.assertEqual(pool.post(server.url, {}, b"{}"), (502, {"error": {"code": "INTERNAL", "message": "bad gateway"}}))
        self.assertEqual(pool.post(server.url, {}, b"{}"), (200, {"result": 1}))
        self.assertEqual(len(server.connections), 1, "a fully read error reply leaves the connection reusable")

    def _cap(self, size: int) -> None:
        patch = unittest.mock.patch.object(client_module, "MAX_WS_FRAME_BYTES", size)
        patch.start()
        self.addCleanup(patch.stop)

    def test_a_deeply_nested_body_is_a_status_with_no_body(self):
        nested = b"[" * 200_000 + b"]" * 200_000
        server = self._serve({1: (200, nested), 2: (502, nested)})
        pool = self._pool()

        self.assertEqual(pool.post(server.url, {}, b"{}"), (200, None))
        self.assertEqual(pool.post(server.url, {}, b"{}"), (502, {}))

    @unittest.skipUnless(hasattr(sys, "get_int_max_str_digits"), "this interpreter has no integer digit limit")
    def test_an_integer_past_the_digit_limit_is_a_status_with_no_body(self):
        huge = b'{"result":' + b"9" * (sys.get_int_max_str_digits() + 1) + b"}"
        server = self._serve({1: (200, huge)})
        pool = self._pool()

        status, parsed = pool.post(server.url, {}, b"{}")

        self.assertEqual((status, parsed), (200, None))
        with self.assertRaises(LunoraError) as caught:
            parse_rpc_response(parsed, status)
        self.assertEqual(caught.exception.code, "INTERNAL")

    def test_a_reply_at_the_size_bound_is_parsed_and_its_connection_reused(self):
        self._cap(len(RESULT))
        server = self._serve({})
        pool = self._pool()

        self.assertEqual(pool.post(server.url, {}, b"{}"), (200, {"result": 1}))
        self.assertEqual(pool.post(server.url, {}, b"{}"), (200, {"result": 1}))
        self.assertEqual(len(server.connections), 1)

    def test_a_success_past_the_size_bound_raises_and_its_connection_is_not_reused(self):
        self._cap(len(RESULT) - 1)
        server = self._serve({2: "error", 3: "error"})
        pool = self._pool()

        with self.assertRaises(LunoraError) as caught:
            pool.post(server.url, {}, b"{}")
        self.assertEqual(caught.exception.code, REPLY_TOO_LARGE)
        self.assertFalse(caught.exception.transient, "the call ran; replaying it returns the same reply")

        for _ in range(2):
            self.assertEqual(pool.post(server.url, {}, b"{}"), (502, {}), "an error page past the bound is a status with no body")
        self.assertEqual(len(server.connections), 3, "a connection with an unread body is not reused")

    def test_a_reply_past_the_size_bound_through_the_opener_is_refused_the_same_way(self):
        self._cap(len(RESULT) - 1)
        server = self._serve({2: "error"})

        def send() -> tuple:
            return _urlopen_post(urllib.request.Request(server.url, data=b"{}", method="POST"), TIMEOUT)

        with self.assertRaises(LunoraError) as caught:
            send()
        self.assertEqual(caught.exception.code, REPLY_TOO_LARGE)
        self.assertEqual(send(), (502, {}))

    def test_a_reply_cut_short_of_its_length_raises(self):
        server = self._serve({1: "short"})
        pool = self._pool()

        with self.assertRaises(http.client.IncompleteRead):
            pool.post(server.url, {}, b"{}")

    def _client_with_queue(self, server: _Server, count: int) -> tuple:
        client = LunoraClient(server.url.rsplit("/_lunora", 1)[0], client_id="c-1")
        self.addCleanup(client.close)
        client.offline_queue = OfflineQueue()
        queued = [f"m-{index}" for index in range(count)]
        for mutation_id in queued:
            client.offline_queue.enqueue(QueuedMutation(args={}, function_path="messages:send", mutation_id=mutation_id))
        return client, queued

    def test_a_batch_reply_past_the_size_bound_is_split_until_it_fits(self):
        slot = {"body": {"commitCursor": 1, "result": PADDING}, "id": 0}
        self._cap(len(json.dumps({"results": [slot]})) + 10)
        server = self._serve(dict.fromkeys(range(1, 10), "echo"))
        client, queued = self._client_with_queue(server, 4)

        report = asyncio.run(client.flush_offline_queue())

        self.assertEqual(report.committed, queued)
        self.assertEqual(report.rejected, [])
        self.assertEqual(client.offline_queue.items(), [])
        self.assertEqual(len(server.requests), 7, "4, then 2 and 2, then each of the four alone")

    def test_a_lone_write_whose_reply_is_past_the_size_bound_settles_and_is_not_replayed(self):
        self._cap(len(PADDING))
        server = self._serve({1: "echo"})
        client, queued = self._client_with_queue(server, 1)

        report = asyncio.run(client.flush_offline_queue())
        again = asyncio.run(client.flush_offline_queue())

        self.assertEqual(report.rejected, queued)
        self.assertEqual(client.offline_queue.items(), [])
        self.assertEqual((again.committed, again.rejected), ([], []))
        self.assertEqual(len(server.requests), 1)


class _Capture:
    """A raw socket server that records each request head and answers 200 with a close."""

    def __init__(self) -> None:
        self._server = socket.socket()
        self._server.bind(("127.0.0.1", 0))
        self._server.listen(8)
        self.heads: list = []
        threading.Thread(target=self._serve, daemon=True).start()

    def _serve(self) -> None:
        while True:
            try:
                conn, _ = self._server.accept()
            except OSError:
                return
            with conn:
                data = b""
                while b"\r\n\r\n" not in data:
                    data += conn.recv(65536)
                head, _, rest = data.partition(b"\r\n\r\n")
                lines = head.decode("latin-1").split("\r\n")
                length = next((int(line.split(":", 1)[1]) for line in lines if line.lower().startswith("content-length:")), 0)
                while len(rest) < length:
                    rest += conn.recv(65536)
                self.heads.append(lines)
                conn.sendall(b"HTTP/1.1 200 OK\r\ncontent-length: 12\r\nconnection: close\r\n\r\n" + RESULT)

    def close(self) -> None:
        self._server.close()

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self._server.getsockname()[1]}/_lunora/rpc?shard=a"


class TestWireParity(unittest.TestCase):
    """What goes on the wire is what ``urlopen`` sent, but for ``Connection: close``."""

    def test_the_request_head_matches_urlopen_but_for_connection_close(self):
        capture = _Capture()
        self.addCleanup(capture.close)
        pool = _HttpPool(TIMEOUT)
        self.addCleanup(pool.close)
        cases = [
            ({}, b"{}"),
            ({"content-type": "application/json", "authorization": "Bearer t", "x-lunora-mutation-id": "m-1"}, b'{"a":1}'),
        ]

        for headers, body in cases:
            _urlopen_post(urllib.request.Request(capture.url, data=body, headers=headers, method="POST"), TIMEOUT)
            pool.post(capture.url, headers, body)

        opened, pooled = capture.heads[0::2], capture.heads[1::2]
        self.assertTrue(any(line.startswith("User-Agent: Python-urllib/") for line in pooled[0]))
        self.assertEqual(pooled, [[line for line in head if line != "Connection: close"] for head in opened])

    def test_a_refused_connection_raises_what_urlopen_raises(self):
        vacant = socket.socket()
        vacant.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{vacant.getsockname()[1]}/_lunora/rpc"
        vacant.close()
        pool = _HttpPool(TIMEOUT)
        self.addCleanup(pool.close)

        with self.assertRaises(urllib.error.URLError) as opened:
            _urlopen_post(urllib.request.Request(url, data=b"{}", method="POST"), TIMEOUT)
        with self.assertRaises(urllib.error.URLError) as pooled:
            pool.post(url, {}, b"{}")

        self.assertIsInstance(opened.exception.reason, ConnectionRefusedError)
        self.assertIsInstance(pooled.exception.reason, ConnectionRefusedError)


if __name__ == "__main__":
    unittest.main()
