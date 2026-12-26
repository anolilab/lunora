"""A minimal, protocol-conformant Lunora client.

Implements the transport documented in ``protocol/README.md``:

- ``query`` / ``mutation`` round-trips over ``POST /_lunora/rpc``.
- Live ``subscribe`` over the WebSocket ``data``/``delta``/``ack``/``error``/
  ``resume``/``settled`` frames.
- ``subscribe_shape`` over the poke (``pokeStart``/``pokePart``/``pokeEnd``) path.
- An async WS token provider mirroring the TS ``WsTokenProvider``.
- ``submit`` — the offline-capable write path: optimistic layers over the live
  subscriptions (``lunora.optimistic``) plus the durable replay queue
  (``lunora.offline``). It lives in ``lunora.submit``; this file keeps the
  socket, the subscription registry and the frame dispatch.

The wire framing (frame builders + the inbound-frame dispatcher) is factored into
pure functions/methods so it is unit-testable against the shared golden fixtures
with no network. The HTTP transport is injectable; the optional live WebSocket
loop uses the ``websockets`` package when present.
"""

from __future__ import annotations

import asyncio
import contextlib
import http.client
import inspect
import json
import logging
import math
import random
import select
import threading
import time
import urllib.error
import urllib.request
import weakref
from collections import OrderedDict
from collections.abc import AsyncIterator, Awaitable
from functools import partial
from typing import Any, Callable, Optional, Union

from .delta import apply_delta, is_mutation_delta
from .errors import REPLY_TOO_LARGE, WIRE_DECODE_FAILED, LunoraError, SubscriptionError, decode_failed, envelope_data, envelope_detail, reply_error
from .offline import Identity, OfflineQueue, random_id
from .optimistic import drop_confirmed_layers, fold_optimistic
from .submit import (
    MAX_RETRY_AFTER_MS,
    FlushReport,
    MutationOutcome,
    MutationSettled,
    SubmitOptions,
    close_queue,
    flush_queue,
    hydrate_queue,
    replay_backoff_ms,
    submit_write,
)
from .wire import WireFormatError, decode_wire, encode_wire, stable_wire_key

_log = logging.getLogger("lunora")

RPC_PATH = "/_lunora/rpc"
RPC_BATCH_PATH = "/_lunora/rpc-batch"
WS_PATH = "/_lunora/ws"

# `urllib.request.urlopen`'s own default is no timeout at all — the socket
# blocks forever against a server that accepts and never replies. 30s is
# generous enough for a slow `action` while still being finite; override via
# `LunoraClient(..., timeout=...)` for a longer-running one.
DEFAULT_HTTP_TIMEOUT = 30.0

# How long a socket must stay open before its reconnect backoff is reset. An accepted upgrade proves
# nothing, and neither does a first frame: a shard that answers and then drops the socket (overload,
# a rejected credential, a deploy) must keep backing off rather than be retried at the initial delay
# forever. The reference client's `SOCKET_STABLE_MS`.
SOCKET_STABLE_SECONDS = 5.0

# How many un-applied poke buffers to retain before evicting the oldest. A poke
# is only removed at its ``pokeEnd``; a socket that drops mid-poke leaves its
# buffer behind with no ``pokeEnd`` ever coming, so without a bound they
# accumulate for the life of the client — one per reconnect, and one per poke a
# hostile peer opens and never closes. Concurrent in-flight pokes number in the
# low single digits, so this is far above any legitimate working set.
MAX_PENDING_POKES = 64

# The largest inbound WebSocket message `connect_and_run` accepts. `websockets`
# defaults to 1 MiB and closes the socket with 1009 on anything larger — which a
# big query result or shape seed reaches, and it is re-sent on every reconnect,
# so the client could never stay connected. The Durable Object caps only the
# frames it RECEIVES (`MAX_WS_FRAME_UNITS` in packages/do/src/shard-do.ts); what
# it sends is bounded by the Workers platform's per-message WebSocket limit,
# 32 MiB, so this matches that rather than inventing a smaller one.
MAX_WS_FRAME_BYTES = 32 * 1024 * 1024

# How much of an HTTP reply one read takes; see `_read_reply`.
_READ_STEP = 64 * 1024

# Close codes the server ends a socket with (protocol/README.md 6). 4001: the
# session expired. 4003: the credential was refused, unless the reason is the
# connect deadline, which refuses none.
TOKEN_EXPIRED_CLOSE = 4001
REFUSED_CLOSE = 4003
CONNECT_DEADLINE_REASON = "connect deadline"

# How many re-sent `subscribe` frames a reconnect keeps unanswered at once before it
# waits for a reply. Each one runs its query server-side to build a snapshot, and most
# land on the one default-shard Durable Object, so an unpaced burst can knock it over
# (RESUBSCRIBE_CONCURRENCY in packages/client/src/client-tuning.ts, issue #796).
RESUBSCRIBE_CONCURRENCY = 3

# Seconds an unanswered re-subscribe holds its slot before the next one goes out
# without it. A slot no reply ever frees would stop every queued re-subscribe until the
# next reconnect, which is worse than the burst the pacing avoids.
RESUBSCRIBE_ACK_TIMEOUT = 10.0
#: How many times in a row a refused subscribe is re-sent at the server's hint before the refusal
#: stays reported and nothing more is sent. Reset by any answer to the id.
MAX_RATE_LIMIT_RETRIES = 5

# A WS token provider: a value, a callable returning a value, or an async callable.
WsToken = Union[str, Callable[[], Union[str, Awaitable[Optional[str]], None]], None]

Callback = Callable[[Any], None]
ErrorCallback = Callable[[SubscriptionError], None]
Unsubscribe = Callable[[], None]


# --- Pure framing helpers (no I/O; fixture-tested) --------------------------


def build_rpc_body(function_path: str, args: Any, shard_key: Optional[str] = None) -> dict:
    """Build the ``POST /_lunora/rpc`` JSON body. ``shard_key`` is omitted when empty.

    Empty means absent, not "the shard named ``''``". The runtime disagrees — it
    takes any string as a named shard and routes ``""`` to its own Durable Object
    (``packages/runtime/src/create-worker.ts``) — while this client treats ``""``
    and ``None`` as one shard everywhere it matches a subscription or drains the
    queue. Sending it would split those two views: a write submitted with ``""``
    would replay against a different shard than the subscription it updated.
    """

    body: dict[str, Any] = {"args": encode_wire(args if args is not None else {}), "functionPath": function_path}
    if shard_key:
        body["shardKey"] = shard_key
    return body


def parse_commit_cursor(body: Any) -> Optional[int]:
    """The CDC cursor a write committed at, echoed on a mutation's response.

    ``None`` when the shard has CDC off (or the call was a read), which is the
    degraded case the optimistic engine falls back to one-shot behaviour for.
    """

    cursor = body.get("commitCursor") if isinstance(body, dict) else None

    return cursor if isinstance(cursor, int) and not isinstance(cursor, bool) else None


def parse_rpc_response(body: Any, status: int) -> Any:
    """Return ``decode_wire(result)`` or raise :class:`LunoraError`.

    ``status`` is required — not defaulted — for correctness: ``protocol/README.md``
    §4.2 says a non-2xx response whose body carries no ``error`` envelope is
    surfaced as an ``INTERNAL`` transport error. Without the check, a 502 with
    body ``{"message": "bad gateway"}`` returns ``None`` and no exception — the
    caller believes its mutation committed. See :func:`~lunora.errors.reply_error`
    for the whole classification, which the offline batch replay shares.

    Every failure is a :class:`LunoraError`: a body that is not a JSON object
    (``null``, ``[]``, a proxy's HTML page) is ``INTERNAL``, and a success whose
    ``result`` does not decode is ``WIRE_DECODE_FAILED``. Neither may escape as a
    raw ``AttributeError`` or codec error past every handler the caller wrote
    for this SDK's errors. ``{}`` is a function that returned nothing.
    """

    error = reply_error(body, status)

    if error is not None:
        raise error

    try:
        return decode_wire(body.get("result"))
    except WireFormatError as failure:
        raise decode_failed(failure) from failure


def build_connect_frame(client_id: Optional[str], context: Optional[dict] = None, token: Optional[str] = None) -> dict:
    # `pageDelta` only: this port merges row deltas but does not handle `batchStart`/`batchEnd`,
    # so it must not announce `refreshBatch`.
    frame: dict[str, Any] = {"caps": ["pageDelta"], "id": "connect", "type": "connect"}
    if client_id is not None:
        frame["clientId"] = client_id
    if context is not None:
        frame["context"] = context
    # The session credential (protocol/README.md 5.1, 6): it never rides the URL.
    if token is not None:
        frame["token"] = token
    return frame


def build_whisper_subscribe_frame(topic: str) -> dict:
    return {"topic": topic, "type": "whisper_subscribe"}


def build_whisper_unsubscribe_frame(topic: str) -> dict:
    return {"topic": topic, "type": "whisper_unsubscribe"}


def build_whisper_frame(topic: str, data: Any) -> dict:
    """``data`` is already wire-encoded; :meth:`LunoraClient.whisper` does the encoding."""
    return {"data": data, "topic": topic, "type": "whisper"}


def build_subscribe_frame(
    sub_id: str,
    function_path: str,
    args: Any,
    table: Optional[str] = None,
    since_seq: Optional[int] = None,
    since_epoch: Optional[str] = None,
) -> dict:
    query: dict[str, Any] = {
        "args": encode_wire(args if args is not None else {}),
        "functionPath": function_path,
        "table": table if table is not None else function_path,
    }
    if since_seq is not None:
        query["sinceSeq"] = since_seq
    if since_epoch is not None:
        query["sinceEpoch"] = since_epoch
    return {"id": sub_id, "query": query, "type": "subscribe"}


def build_unsubscribe_frame(sub_id: str) -> dict:
    return {"id": sub_id, "type": "unsubscribe"}


def build_shape_subscribe_frame(
    shape_id: str,
    name: str,
    args: Any = None,
    since_checkpoint: Optional[int] = None,
    since_epoch: Optional[str] = None,
    since_checkpoint_sig: Optional[str] = None,
) -> dict:
    shape: dict[str, Any] = {"name": name}
    if args is not None:
        shape["args"] = encode_wire(args)
    frame: dict[str, Any] = {"id": shape_id, "shape": shape, "type": "shape_subscribe"}
    if since_checkpoint is not None:
        frame["sinceCheckpoint"] = since_checkpoint
    if since_epoch is not None:
        frame["sinceEpoch"] = since_epoch
    # The server's signature over the checkpoint, echoed unchanged: it resumes only from a checkpoint it signed
    # for this connection's claims and this shape, and sends the full membership for anything else.
    if since_checkpoint_sig is not None:
        frame["sinceCheckpointSig"] = since_checkpoint_sig
    return frame


def _run_callbacks(calls: list, what: str) -> None:
    """Run consumer callbacks, each in its own guard.

    One callback raising must not stop the ones queued after it: a frame fans
    out to every subscriber of a query and to every shape a poke touched, and an
    unguarded loop left all of them after the first raiser on the previous
    value, with nothing reported. The reference's ``emitShapeRows`` does the
    same.
    """

    for call in calls:
        try:
            call()
        except Exception:  # noqa: PERF203 - each callback needs its own guard
            _log.exception("lunora: %s raised", what)


def _require_encodable_context(context: Optional[dict]) -> None:
    """Raise ``TypeError``/``ValueError`` when ``context`` cannot go into the JSON ``connect`` frame."""

    if context is not None:
        json.dumps(context)


def _send_resubscribe(send: Callable[[dict], None], frame: dict) -> None:
    """Re-send a shape subscribe through the transport, reporting a failure as the transport's rather than a callback's."""

    try:
        send(frame)
    except Exception:
        _log.exception("lunora: shape resubscribe send failed")


def _retry_after_ms(envelope: Any) -> Optional[float]:
    """The server's retry hint on a subscription error, or ``None`` when it sent none we can honour."""
    delay = envelope.get("retryAfterMs") if isinstance(envelope, dict) else None
    if isinstance(delay, bool) or not isinstance(delay, (int, float)) or delay < 0:
        return None
    # An int is compared as an int: `math.isfinite` converts to float and raises on one past its range.
    if isinstance(delay, float) and not math.isfinite(delay):
        return None
    return min(delay, MAX_RETRY_AFTER_MS)


def _frame_key(value: Any) -> Optional[str]:
    """A frame's ``id``/``pokeId``/``shapeId`` when it is a string, else ``None``.

    Every one the protocol defines is a string. Anything else addresses
    nothing — and used as a dict key a list or an object raised ``TypeError``
    out of the frame handler, which ends the read loop and every subscription.
    """

    return value if isinstance(value, str) else None


def _is_stale_seed(sub: _Subscription, frame: dict) -> bool:
    """Whether a ``data`` frame is an older seed than the value ``sub`` holds.

    Cursors compare only within one epoch, and only against a value the subscription holds.
    """

    cursor = frame.get("cursor")
    epoch = frame.get("epoch")
    return (
        isinstance(cursor, int)
        and not isinstance(cursor, bool)
        and sub.holds_value
        and sub.server_cursor is not None
        and isinstance(epoch, str)
        and epoch == sub.server_epoch
        and cursor < sub.server_cursor
    )


def _decode_row_op(op: Any) -> tuple:
    """``(key, decoded value)`` for one shape row op; ``_DELETE`` as the value for a delete.

    Raises :class:`~lunora.wire.WireFormatError` for an op that is not a row op
    or a value ``decode_wire`` refuses, so the caller can refuse the part WHOLE.
    """

    if not isinstance(op, dict) or not isinstance(op.get("key"), str):
        raise WireFormatError("wire-codec: malformed shape row op")

    if op.get("op") == "delete":
        return op["key"], _DELETE

    value = op.get("value")

    return op["key"], None if value is None else decode_wire(value)


#: Sentinel ``_decode_row_op`` returns for a delete.
_DELETE = object()

#: Sentinel a :meth:`LunoraClient.watch` buffer receives when the client closes.
_CLOSED = object()


def _once(release: Unsubscribe) -> Unsubscribe:
    """Make a release safe to reach from both the loop's exit and ``aclose()``."""
    lock = threading.Lock()
    done = False

    def run() -> None:
        nonlocal done
        with lock:
            if done:
                return
            done = True
        release()

    return run


class WatchStream:
    """The iterator :meth:`LunoraClient.watch` returns.

    ``async for`` yields each value. ``aclose()`` releases the subscription whether
    or not the loop ever started, which is the only release a watch that was never
    iterated has.
    """

    def __init__(self, inner: AsyncIterator, release: Unsubscribe) -> None:
        self._inner = inner
        self._release = release

    def __aiter__(self) -> WatchStream:
        return self

    async def __anext__(self) -> Any:
        return await self._inner.__anext__()

    async def aclose(self) -> None:
        self._release()
        await self._inner.aclose()


#: Default for an RPC's ``token``: send the bearer held when the request goes
#: out. ``None`` cannot mean that, since it is a real value: no bearer at all.
LIVE_TOKEN = object()


def _derive_ws_url(url: str) -> str:
    if url.startswith("https://"):
        return "wss://" + url[len("https://") :]
    if url.startswith("http://"):
        return "ws://" + url[len("http://") :]
    return url


def _join(base: str, path: str) -> str:
    return (base.removesuffix("/")) + path


# --- Client -----------------------------------------------------------------


class WebsocketsMissingError(RuntimeError):
    """The optional ``websockets`` package is not installed; retrying cannot help."""


class SocketRunInProgressError(RuntimeError):
    """Another socket run is already active on this client; retrying cannot help until it ends."""


class _WhisperRegistration:
    """One ``whisper_subscribe`` call's callbacks, so its unsubscribe removes exactly them."""

    __slots__ = ("active", "listener", "on_error", "running")

    def __init__(self, listener: Callable[[Any], None], on_error: Optional[ErrorCallback]) -> None:
        self.listener = listener
        self.on_error = on_error
        #: Cleared when the registration is removed, so a refusal already queued for it is dropped.
        self.active = True
        #: How many refusal callbacks are running for it, guarded by the client's ``_refusal_runs``. Its
        #: unsubscribe waits for none, so a callback not yet started when the unsubscribe returns
        #: never starts. A count, not a lock: a callback may wait on a thread delivering it another.
        self.running = 0


class _WhisperMembership:
    """The membership frames one topic has had written on one attached socket.

    ``joined`` is the last frame that went out (``True`` for a join); a join that raises sets it
    to ``None``, since the join may have reached the shard first, so the writer then writes
    whichever frame the listeners left ask for; a leave that raises clears it for the same reason,
    and after an unknown join leaves the topic in the client's owed leaves.
    One writer at a time: a change made while ``writing`` is set only marks the topic, and
    that writer writes it once its own frame returns. ``failed`` stops the writer from repeating a
    join the socket refused until a listener change asks for it again.
    """

    __slots__ = ("failed", "generation", "joined", "writing")

    def __init__(self, generation: int) -> None:
        self.generation = generation
        self.joined: Optional[bool] = False
        self.writing = False
        self.failed = False


class _Attachment:
    """One attached socket's sender, and the owed whisper leave being written on it.

    ``draining`` is the thread writing that leave, and then the frames ``queued`` behind it: a frame any
    thread writes on the socket meanwhile is queued and written after it, in order, since the shard
    caps the topics a socket may join and the leave may hold the slot a join needs.
    """

    __slots__ = ("draining", "generation", "queued", "send")

    def __init__(self, send: Callable[[dict], None], generation: int) -> None:
        self.send = send
        self.generation = generation
        self.draining: Optional[int] = None
        self.queued: list[dict] = []


class _Subscription:
    def discard_run(self) -> None:
        self.pending_run = None
        self.run_held = False

    def __init__(self, sub_id: str, function_path: str, args: Any, shard_key: Optional[str]) -> None:
        self.id = sub_id
        self.function_path = function_path
        self.args = args
        self.args_key = stable_wire_key(args if args is not None else {})
        self.shard_key = shard_key
        self.acked = False
        self.server_cursor: Optional[int] = None
        self.server_epoch: Optional[str] = None
        #: The authoritative server value, with NO optimistic overlay. Tracks
        #: ``last_value`` exactly while no layer is active, and is what the
        #: layers fold onto when one is.
        self.server_base: Any = None
        #: Whether ``server_base`` holds a value the server sent; ``None`` is a value too. Only then does
        #: the held cursor say how old a seed is: a ``resume`` or ``settled`` can move it before any value.
        self.holds_value = False
        #: Set when a row change could not be merged into ``server_base``. Until a ``data`` frame
        #: or a resubscribe clears it, delta frames are ignored whole, so a later frame's cursor
        #: cannot move the resume position past the dropped change.
        self.poisoned = False
        #: Set when a failed replay leaves ``server_base`` and the cursor past a dropped change: the
        #: next replay asks for a snapshot rather than resuming. A ``data`` frame clears it.
        self.snapshot_owed = False
        #: Row changes of an unfinished run (``more: true`` frames), merged but not committed. Held
        #: apart from ``server_base`` so the resume cursor only moves when the run's last frame lands;
        #: anything that ends the run drops it, and the server replays the whole run from the cursor.
        self.pending_run: Any = None
        self.run_held = False
        #: The DISPLAYED value: ``server_base`` folded through
        #: ``optimistic_layers``.
        self.last_value: Any = None
        #: Active optimistic layers, in application order. Empty for the common
        #: case — no pending optimistic write — where this subscription behaves
        #: exactly as a plain server-value assignment.
        self.optimistic_layers: list = []
        self.callbacks: list[Callback] = []
        self.error_callbacks: list[ErrorCallback] = []


class _ShapeSubscription:
    def __init__(self, shape_id: str, name: str, args: Any, shard_key: Optional[str]) -> None:
        self.id = shape_id
        self.name = name
        self.args = args
        self.shard_key = shard_key
        self.rows: dict[str, Any] = {}
        self.server_cursor: Optional[int] = None
        self.server_epoch: Optional[str] = None
        # The server's signature over ``server_cursor``, opaque here, which only hands it back.
        self.server_checkpoint_sig: Optional[str] = None
        self.callbacks: list[Callable[[list], None]] = []
        self.error_callbacks: list[ErrorCallback] = []

    def resubscribe_frame(self) -> dict:
        """Re-open the view from where it stands: a reconnect's resend and a retry hint's re-send both resume from its checkpoint, epoch and signature."""
        return build_shape_subscribe_frame(
            self.id,
            self.name,
            self.args,
            since_checkpoint=self.server_cursor,
            since_epoch=self.server_epoch,
            since_checkpoint_sig=self.server_checkpoint_sig if self.server_cursor is not None else None,
        )


class RoomHandle:
    """A joined room: :meth:`send` relays to its other members, :meth:`close` leaves it."""

    def __init__(self, send: Callable[[Any], bool], leave: Unsubscribe) -> None:
        self._relay = send
        self._leave = leave
        self._closed = False

    def send(self, message: Any) -> bool:
        """Relay ``message``; ``False`` when it was not sent (nothing is queued).

        That is when no socket is attached, the room's join is not yet written on it (see
        :meth:`LunoraClient.whisper`), or the room is closed.
        """
        return not self._closed and self._relay(message)

    def close(self) -> None:
        self._closed = True
        self._leave()


class _RetryBook:
    """The one owner of the re-subscribes a retry hint asked for.

    Holds the ``time.monotonic()`` deadline of each, per query or shape id, and how many
    ``TOO_MANY_FRAMES`` refusals in a row were answered by a re-send, which bounds them. The two
    end together (:meth:`cancel`), so no caller clears one and forgets the other. Only a deadline
    that fires keeps its count, because the refusal it re-sends has not been answered yet. The
    client's lock guards both.
    """

    def __init__(self) -> None:
        self.deadlines: dict[str, float] = {}
        self._refusals: dict[str, int] = {}

    def cancel(self, sub_id: Optional[str]) -> None:
        """Drop the deadline and the count: the id was answered, unsubscribed or is sent anew."""
        self.deadlines.pop(sub_id, None)
        self._refusals.pop(sub_id, None)

    def clear(self) -> None:
        """Drop every deadline and count: the socket changed or the client closed."""
        self.deadlines.clear()
        self._refusals.clear()

    def refuse(self, sub_id: str, hint_ms: float, rate_limited: bool, armable: bool) -> bool:
        """Record a refusal carrying a hint; False once a rate limit's retries are used up.

        ``armable`` is False when no sender is attached, so a late frame from a detached socket
        arms nothing.
        """
        if rate_limited:
            self._refusals[sub_id] = self._refusals.get(sub_id, 0) + 1
            if self._refusals[sub_id] > MAX_RATE_LIMIT_RETRIES:
                self.deadlines.pop(sub_id, None)
                return False
        if armable:
            self.deadlines[sub_id] = time.monotonic() + hint_ms / 1000
        return True

    def restore(self, sub_id: str, deadline: float) -> None:
        """Put back a retry taken but not sent; a newer hint recorded meanwhile wins."""
        self.deadlines.setdefault(sub_id, deadline)

    def take_due(self, now: float) -> dict[str, float]:
        """Remove and return the retries due at ``now``, keeping their counts."""
        due = {sub_id: deadline for sub_id, deadline in self.deadlines.items() if deadline <= now}
        for sub_id in due:
            del self.deadlines[sub_id]
        return due


class LunoraClient:
    def __init__(
        self,
        url: str,
        ws_url: Optional[str] = None,
        auth_token: Optional[str] = None,
        ws_token: WsToken = None,
        client_id: Optional[str] = None,
        http_post: Optional[Callable[[str, dict, bytes], tuple[int, Any]]] = None,
        timeout: float = DEFAULT_HTTP_TIMEOUT,
        offline_queue: Optional[OfflineQueue] = None,
        identity: Optional[str] = None,
        ws_ticket: WsToken = None,
    ) -> None:
        if auth_token is not None and identity is None:
            raise ValueError("a token needs its identity: pass `identity` (the user id the token belongs to) with `auth_token`")
        self.url = url
        self.ws_url = ws_url if ws_url is not None else _join(_derive_ws_url(url), WS_PATH)
        #: See :attr:`auth_token`. Set directly here: a first token flushes nothing.
        self._auth_token = auth_token
        #: The identity in place when the token was set: whose token it is.
        self._token_identity: Identity = identity
        #: Run when :attr:`auth_token` changes; ``connect_and_run`` registers one
        #: that re-flushes its shard while the socket is up.
        self._token_listeners: list[Callable[[], None]] = []
        #: Shards with a flush running, and the ones asked to flush again when
        #: it finishes. See :meth:`flush_offline_queue`.
        self._flushing: set[str] = set()
        self._flush_again: set[str] = set()
        #: Session credential, sent as ``connect.token``; never in the URL. See :attr:`ws_token`.
        self._ws_token = ws_token
        #: Bumped each time the session credential changes; see :meth:`detach_socket`.
        self._ws_credential_generation = 0
        #: The generation the live socket opened under, and the last one a 4003 refusal notified.
        self._socket_generation = 0
        self._attach_generation = 0
        self._refused_generation: Optional[int] = None
        self._token_expired_listeners: list[Callable[[], None]] = []
        #: One registration per ``whisper_subscribe`` call, per joined topic.
        self._whisper_listeners: dict[str, list[_WhisperRegistration]] = {}
        #: The topic refusal each joined topic got, as ``(attach generation, code, message)``. A later
        #: listener on the topic sends no join of its own, so it would never hear the verdict without
        #: it. Kept as values, not the error a callback got, so no callback can edit what the next hears.
        self._whisper_refusals: dict[str, tuple[int, Optional[str], str]] = {}
        #: What each topic's membership frames have done on the attached socket. See
        #: :meth:`_sync_whisper_topic`.
        self._whisper_memberships: dict[str, _WhisperMembership] = {}
        #: Topics whose join may have reached the attached socket's shard and whose leave raised.
        #: Each frame written on that socket writes the oldest one first; see :meth:`_write_frame`.
        #: A dict for its order: a leave that raises again goes to the back.
        self._owed_whisper_leaves: dict[str, None] = {}
        #: Query and shape unsubscribes, by id, that raised while queued behind an owed whisper leave.
        #: Their closes had returned, so each frame written on the socket writes the oldest one first.
        self._owed_unsubscribes: dict[str, dict] = {}
        #: When :meth:`retry_due_subscriptions` writes what is owed on a socket no frame has carried it on.
        self._owed_flush_at: Optional[float] = None
        #: ``(attachment, claim)`` of the :meth:`retry_due_subscriptions` call writing what that socket owes.
        self._owed_flush_claim: Optional[tuple[_Attachment, object]] = None
        #: The attached socket's writer state, which :meth:`retry_due_subscriptions` writes owed frames through.
        self._attachment: Optional[_Attachment] = None
        #: Admin ticket, the only WS credential that rides ``?token=``.
        self.ws_ticket = ws_ticket
        #: Minted PER INSTANCE when not given, from the same helper that mints
        #: mutation ids. It is not cosmetic: the shard namespaces an anonymous
        #: caller's idempotency rows by this value, so a constant shared by every
        #: client in the language means two unauthenticated users submitting the
        #: same caller-supplied ``mutation_id`` collide — the second write
        #: short-circuits to the first user's cached result and never runs.
        #:
        #: Pin one when the offline queue is DURABLE: a write replays under the
        #: id that issued it (the record carries it), and a stable per-device id
        #: keeps a restored write in the same namespace it was submitted in.
        self.client_id = client_id if client_id is not None else f"client-{random_id()}"
        # `timeout` only applies to the default transport: a caller who injects
        # their own `http_post` keeps whatever timeout semantics it already has.
        #: The default transport's idle connections, closed by :meth:`close`; None when one is injected.
        self._http_pool: Optional[_HttpPool] = None
        if http_post is None:
            self._http_pool = _HttpPool(timeout)
            http_post = self._http_pool.post
        self._http_post = http_post
        #: The durable write queue. Pass one preconfigured (capacity, persistence
        #: adapter, app version) or take the in-memory default.
        self.offline_queue = offline_queue if offline_queue is not None else OfflineQueue()
        #: See :attr:`identity`. Set directly here: a first identity evicts nothing.
        self._identity = identity
        #: Run by :meth:`close` so every live stream and ``connect_and_run`` ends.
        self._close_hooks: list[Callable[[], None]] = []
        self._settled_listeners: list[Callable[[MutationSettled], None]] = []
        #: `time.monotonic()` before which a flush is a no-op, set when a replay
        #: came back rate-limited and the envelope named a delay. Monotonic, so a
        #: wall-clock adjustment cannot strand a queue for hours.
        self._flush_not_before = 0.0
        #: ``loop.call_later`` unless replaced; a test injects a fake clock here.
        self._call_later: Optional[Callable[[float, Callable[[], None]], Any]] = None
        self._was_ever_connected = False
        self._closed = False
        # One socket run at a time: the sender is client-wide, so a second run
        # would replace it and the first run's cleanup would clear the second's.
        self._socket_running = False
        #: Runs whose socket stayed open for ``SOCKET_STABLE_SECONDS``; what resets the reconnect backoff.
        self._stable_runs = 0
        self._subs: dict[str, _Subscription] = {}
        #: The re-subscribes a retry hint asked for, per query or shape id. See :meth:`retry_due_subscriptions`.
        self._retries = _RetryBook()
        #: Query subscription ids a reconnect has yet to re-send, in order, and the ones it
        #: has sent and not yet heard back about, each with the ``time.monotonic()`` deadline
        #: after which it stops holding a slot. See :meth:`resend_subscriptions`.
        self._resubscribe_queue: OrderedDict[str, None] = OrderedDict()
        self._resubscribe_slots: dict[str, float] = {}
        #: Per query, its last paced re-subscribe frame and whether building it lifted a freeze, so a
        #: frame queued behind an owed whisper leave keeps the freeze until it goes out; see
        #: :meth:`_write_frame`.
        self._paced_resends: dict[str, tuple[dict, bool]] = {}
        # Ids whose paced re-subscribe waits behind an owed whisper leave, not yet handed to the socket.
        self._unsent_replays: set[str] = set()
        self._shapes: dict[str, _ShapeSubscription] = {}
        self._poke_buffers: dict[str, dict] = {}
        self._next_sub_id = 0
        self._next_shape_id = 0
        self._send: Optional[Callable[[dict], None]] = None
        # Guards the registries, the id counters, the attached sender and the
        # per-subscription cursor/epoch. `subscribe`, `subscribe_shape`,
        # `handle_frame` and `resend_subscriptions` are plain synchronous methods,
        # so a real consumer calls them from different OS threads: the WS read loop
        # dispatches frames while application code subscribes from a request
        # handler or worker pool. A `threading.Lock` is therefore the right tool
        # and an `asyncio.Lock` would be the wrong one — the latter only orders
        # coroutines on a single event loop and cannot be acquired off it.
        #
        # The GIL is not a substitute. It makes each bytecode atomic, not each
        # statement: `self._next_sub_id += 1` followed by a separate read of it is
        # two operations, and a switch in between hands two threads the same id,
        # so the second `self._subs[sub_id] = sub` silently forgets a live
        # subscription. Walking `self._subs` while another thread inserts raises
        # `RuntimeError: dictionary changed size during iteration` outright.
        self._lock = threading.Lock()
        #: ``depth`` is how many of this client's refusal callbacks the calling thread is inside; see
        #: :meth:`whisper_subscribe`'s unsubscribe.
        self._refusal_callbacks = threading.local()
        #: Guards each registration's ``running``; taken before ``_lock``, never with it held.
        self._refusal_runs = threading.Condition()
        #: Test seam, None otherwise: runs as an unsubscribe outside a refusal callback comes to wait for
        #: the refusal callbacks running for its registration, before it takes ``_refusal_runs``.
        self._whisper_leave_awaiting_refusal: Optional[Callable[[], None]] = None

    # --- Socket lifecycle ---------------------------------------------------

    def attach_socket(self, send: Callable[[dict], None], context: Optional[dict] = None) -> Callable[[dict], dict]:
        """Open a socket on ``send``: sends ``connect`` first, then marks the client online.

        ``connect`` carries ``context`` when given and the session credential when one is
        set (``connect.token``, protocol/README.md 5.1); each whisper topic is then joined
        again. Subscriptions are NOT resent here: :meth:`connect_and_run` does that after
        attaching, and :meth:`resend_subscriptions` is the call for a caller who attaches
        its own socket.

        A synchronous ``ws_token`` is read here. An async provider has to be awaited, so a
        caller that holds one attaches through :meth:`connect_and_run` instead.

        Also latches "has connected at least once", which is what the offline
        queue gates on: writes made before the FIRST connect fail fast by default,
        so a misconfigured endpoint surfaces on the first write instead of
        silently accumulating a queue that will never flush. Opt out with
        ``OfflineQueue(queue_before_first_connect=True)``.

        Returns this socket's frame handler: :meth:`handle_frame`, except that a whisper topic
        refusal it reads once a later attach or a detach has replaced the socket reaches no
        listener and is not kept. Feed this socket's frames through it.
        """

        with self._lock:
            generation = self._ws_credential_generation
        attach_generation = self._attach(send, context, self._session_credential_now(), generation)
        return partial(self._handle_frame, generation=attach_generation)

    def _attach(self, send: Callable[[dict], None], context: Optional[dict], session: Optional[str], generation: int) -> int:
        with self._lock:
            self._socket_generation = generation
            self._retries.clear()
            self._clear_resubscribes()
            # The rejoins below hear this socket's own verdicts.
            self._whisper_refusals.clear()
            # `connect` goes out before the sender is visible, so no frame another thread
            # produces can reach the server ahead of it.
            self._send = None
            self._attachment = None
            self._attach_generation += 1
            attach_generation = self._attach_generation
            # Nothing is joined on the new socket yet: the loop below joins every topic.
            self._whisper_memberships.clear()
            # The server dropped the old socket's memberships with it, and its subscriptions.
            self._owed_whisper_leaves.clear()
            self._owed_unsubscribes.clear()
            self._owed_flush_at = None
            # The previous socket's run will not finish, and a failed connect below must not keep it either.
            for sub in self._subs.values():
                sub.discard_run()
        send(build_connect_frame(self.client_id, context, session))
        with self._lock:
            # A detach, or a newer attach, while connect was in flight supersedes this one: the
            # sender is not installed, so a detach the connect sender made stays in force.
            if attach_generation != self._attach_generation:
                return attach_generation
            self._attachment = _Attachment(send, attach_generation)
            self._send = partial(self._write_frame, self._attachment)
            self._was_ever_connected = True
            topics = list(self._whisper_listeners)
        for topic in topics:
            self._sync_whisper_topic(topic, attach_generation)
        return attach_generation

    def _session_credential_now(self) -> Optional[str]:
        with self._lock:
            provider = self._ws_token
        if not callable(provider):
            return provider
        result = provider()
        if inspect.isawaitable(result):
            if inspect.iscoroutine(result):
                result.close()  # never awaited, so close it rather than leave it to warn
            raise TypeError("ws_token is an async provider; use connect_and_run, which awaits it")
        return result

    def detach_socket(self, close_code: Optional[int] = None, reason: Optional[str] = None) -> None:
        """Forget the sender; marks the client offline so writes queue.

        ``close_code`` and ``reason`` are the close frame that ended the socket, or
        ``None`` when there was none. A 4001 always notifies the token-expired
        listeners. A 4003 notifies once per credential generation, and only when the
        socket opened under the generation in force: a socket that refused a credential
        since replaced refuses nothing current. A 4003 with the reason
        ``"connect deadline"`` refuses no credential, and any other close notifies nothing.
        """

        with self._lock:
            self._send = None
            self._attachment = None
            self._attach_generation += 1
            self._retries.clear()
            self._clear_resubscribes()
            self._whisper_refusals.clear()
            self._owed_whisper_leaves.clear()
            self._owed_unsubscribes.clear()
            self._owed_flush_at = None
            # The cursor never moved for a held run, so the next resend replays it whole.
            for sub in self._subs.values():
                sub.discard_run()
            notify = close_code == TOKEN_EXPIRED_CLOSE
            if close_code == REFUSED_CLOSE and reason != CONNECT_DEADLINE_REASON:
                opened = self._socket_generation
                if opened == self._ws_credential_generation and opened != self._refused_generation:
                    self._refused_generation = opened
                    notify = True
            listeners = list(self._token_expired_listeners) if notify else []
        _run_callbacks(listeners, "token-expired listener")

    @property
    def ws_token(self) -> WsToken:
        """The session credential, sent as ``connect.token``: a value, or a provider resolved on every open.

        Assigning a different credential starts a new generation, so a refusal from a
        socket opened under the old one is not reported as a refusal of the new one.
        """

        with self._lock:
            return self._ws_token

    @ws_token.setter
    def ws_token(self, value: WsToken) -> None:
        with self._lock:
            if value != self._ws_token:
                self._ws_token = value
                self._ws_credential_generation += 1

    def on_token_expired(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Run ``listener`` when the server refuses the session credential; returns an unsubscribe.

        Fires on a 4001 close, on a ``TOKEN_EXPIRED`` error frame, and once per credential on
        a 4003 refusal. Refresh the credential here, then assign :attr:`ws_token`: the next
        open presents it. A listener that raises is logged and does not stop the socket.
        """

        with self._lock:
            self._token_expired_listeners.append(listener)

        def remove() -> None:
            with self._lock:
                if listener in self._token_expired_listeners:
                    self._token_expired_listeners.remove(listener)

        return remove

    def whisper_subscribe(self, topic: str, listener: Callable[[Any], None], on_error: Optional[ErrorCallback] = None) -> Unsubscribe:
        """Join ``topic`` and receive its whispers; returns an unsubscribe.

        The first listener on a topic sends ``whisper_subscribe`` when a socket is attached;
        a later attach joins it again. The last one leaving sends ``whisper_unsubscribe``.

        A denied join is silent. ``on_error`` receives the refusals the shard does report:
        ``NOT_IMPLEMENTED`` for a topic its delivery mode cannot serve, and
        ``TOO_MANY_WHISPER_TOPICS`` when the socket has used its 256 whisper authorizations
        (one per distinct topic joined and per distinct non-room topic sent to, since a
        room send is authorized on each message and takes none; a reconnect resets them),
        which every joined topic receives. A listener that joins a topic after this
        socket's ``NOT_IMPLEMENTED`` refusal of it is handed that refusal too;
        ``TOO_MANY_WHISPER_TOPICS`` reaches only the listeners registered when it arrives.

        A join that raises takes its registration with it before the error propagates; since the
        join may have reached the shard, a leave is written when no listener is left. A join
        written for a listener after its call returned (one that waited for a leave in flight) is
        logged when it fails, and the topic stays unjoined until the next listener on it, whose
        call writes the join again, or the next attach.
        """

        registration = _WhisperRegistration(listener, on_error)
        with self._lock:
            listeners = self._whisper_listeners.get(topic)
            joining = listeners is None
            if listeners is None:
                listeners = self._whisper_listeners[topic] = []
            listeners.append(registration)
            generation = self._attach_generation
            # A join that failed after its caller returned left the topic unjoined with listeners on it.
            retrying = not joining and self._whisper_join_failed(topic)
            # A call that writes the join hears that join's verdict, not one an earlier join got.
            refusal = None if joining or retrying else self._current_whisper_refusal(topic)
        if joining or retrying:
            self._sync_whisper_topic(topic, generation, registration)
        if refusal is not None and on_error is not None:
            _run_callbacks([partial(on_error, refusal)], "whisper error callback")

        registered = [True]

        def unsubscribe() -> None:
            with self._lock:
                if not registered[0] or topic not in self._whisper_listeners:
                    return
                registered[0] = False
                leaving = self._drop_whisper_registration(topic, registration)
                generation = self._attach_generation
            # Waits out a refusal being delivered to it on another thread, except from inside one of this
            # client's refusal callbacks: two callbacks closing each other's rooms would wait on each
            # other. The callback already running then may still be running when this returns.
            if not getattr(self._refusal_callbacks, "depth", 0):
                if self._whisper_leave_awaiting_refusal is not None:
                    self._whisper_leave_awaiting_refusal()
                with self._refusal_runs:
                    self._refusal_runs.wait_for(lambda: registration.running == 0)
            if leaving:
                self._sync_whisper_topic(topic, generation)

        return unsubscribe

    def _sync_whisper_topic(
        self, topic: str, generation: int, registration: Optional[_WhisperRegistration] = None, via: Optional[Callable[[dict], None]] = None
    ) -> None:
        """Make ``topic`` joined on the socket of attach ``generation`` exactly while it has listeners.

        Membership writes are serialised per topic and socket, and written with the lock released so
        a sender that calls back into this client works. A writer already in flight takes over any
        change made meanwhile, so a leave and a join never land in the opposite order to the changes
        that asked for them: after each write it compares the topic's listeners with the last frame
        written and writes again until they agree.

        The first write is this caller's own, and its error propagates once the topic is put
        right; a later one is written on behalf of other changes, so its error is logged. When the
        first write is ``registration``'s join, a failure takes ``registration`` with it. ``via``
        writes in place of the attached sender.
        """

        with self._lock:
            sender = self._send
            if sender is None or self._attach_generation != generation:
                return
            if via is not None:
                sender = via
            state = self._whisper_memberships.get(topic)
            if state is None or state.generation != generation:
                state = self._whisper_memberships[topic] = _WhisperMembership(generation)
            state.failed = False
            if state.writing:
                return
            state.writing = True
        error: Optional[BaseException] = None
        first = True
        current: Optional[int] = None
        try:
            while True:
                with self._lock:
                    joining = topic in self._whisper_listeners
                    if self._attach_generation != generation or (state.failed and joining) or joining == state.joined:
                        # Ends the turn in the critical section that found nothing to write, so a
                        # change made after it finds no writer and writes itself.
                        current = self._release_whisper_membership(topic, state)
                        break
                    if joining:
                        # The refusal kept for an earlier join is not this one's verdict.
                        self._whisper_refusals.pop(topic, None)
                        # Taken before the join is written, which writes owed leaves ahead of itself.
                        self._owed_whisper_leaves.pop(topic, None)
                        self._drop_paid_owed_deadline()
                frame = build_whisper_subscribe_frame(topic) if joining else build_whisper_unsubscribe_frame(topic)
                try:
                    sender(frame)
                except BaseException as exc:
                    if not first and not isinstance(exc, Exception):
                        with self._lock:
                            # Cancelled while writing for changes other callers deferred to this writer: no
                            # one else writes them, and what the socket holds is unknown. Owing the leave
                            # hands the topic to the owed entry's writer, which writes the leave or the join
                            # its listeners then ask for.
                            if self._attach_generation == generation:
                                state.joined = None
                                self._owed_whisper_leaves[topic] = None
                        if error is not None and exc.__cause__ is None:
                            # Cancellation still wins, but the join's own failure stays visible.
                            raise exc from error
                        raise
                    with self._lock:
                        if not joining:
                            # The leave may have reached the shard before it raised, so the topic counts
                            # as left: the next listener writes the join, and a duplicate join is harmless.
                            # After a join that may have reached it too, the leave is owed to the socket.
                            if state.joined is None and self._attach_generation == generation:
                                self._owed_whisper_leaves[topic] = None
                            state.joined = False
                        else:
                            # The join may have reached the shard before it raised: unknown, so the
                            # next turn writes a leave when no listener is left and a join otherwise.
                            state.joined = None
                            if first and registration is not None:
                                # A listener change: the listeners left, if any, still need their join.
                                self._drop_whisper_registration(topic, registration)
                            else:
                                state.failed = True
                    if not first:
                        _log.debug("lunora: whisper membership write for %r raised", topic, exc_info=True)
                    elif error is None:
                        error = exc
                else:
                    with self._lock:
                        state.joined = joining
                first = False
        finally:
            if current is None:
                with self._lock:
                    current = self._release_whisper_membership(topic, state)
        if error is None:
            return
        if registration is not None and current != generation:
            # The socket attached while the join was written may have rejoined the topic for the
            # listener the failure just removed.
            try:
                self._sync_whisper_topic(topic, current)
            except Exception:
                _log.debug("lunora: whisper membership write for %r raised", topic, exc_info=True)
        raise error

    def _write_frame(self, attachment: _Attachment, frame: dict) -> bool:
        """Write ``frame`` on ``attachment``'s socket, the oldest owed whisper leave first.

        One owed leave per frame, so a leave that keeps raising costs each frame one write. It stays
        owed and ``frame`` is written anyway: its own outcome is its caller's. While a thread writes
        that leave and the frames queued behind it, a frame any thread writes on the socket queues
        behind them, so no caller waits on another's transport code. A whisper is not queued: it is
        ephemeral, so it is reported unsent. Returns ``False`` when ``frame`` was not written:
        the socket was replaced or detached while the leave was written (the next socket's resend
        carries what still matters), or the leave's sender call dropped what ``frame`` subscribes.
        """

        claimed = False
        try:
            with self._lock:
                if attachment.draining is not None:
                    if frame.get("type") == "whisper":
                        return False
                    attachment.queued.append(frame)
                    self._hold_freeze(frame)
                    return True
                unsubscribe = None
                topic = None
                if attachment.generation == self._attach_generation:
                    if self._owed_unsubscribes:
                        unsubscribe = self._owed_unsubscribes[next(iter(self._owed_unsubscribes))]
                    if self._owed_whisper_leaves:
                        topic = next(iter(self._owed_whisper_leaves))
                if topic is not None or unsubscribe is not None:
                    # The drain is claimed for an owed unsubscribe too: it stays owed until written, so
                    # another writer (or the sender's own reentrant write) would send it a second time.
                    # Marked before the claim, so the ``finally`` releases a claim an interrupt cut off.
                    claimed = True
                    attachment.draining = threading.get_ident()
                    # A re-subscribe written behind the leave or the unsubscribe is not out yet: a frame
                    # of the old stream handled meanwhile must not move its query's cursor.
                    self._hold_freeze(frame)
            if not claimed:
                attachment.send(frame)
                return True
            if unsubscribe is not None:
                self._write_owed_unsubscribe(attachment, unsubscribe)
            if topic is not None:
                self._write_owed_leave(topic, attachment)
            # Their sender calls may have replaced the socket or dropped what ``frame`` subscribes.
            with self._lock:
                if attachment.generation != self._attach_generation or not self._frame_still_wanted(frame):
                    return False
                self._lift_freeze(frame)
            attachment.send(frame)
        finally:
            if claimed:
                self._write_queued(attachment)
        return True

    def _write_queued(self, attachment: _Attachment) -> None:
        """Write the frames queued during ``attachment``'s owed leave, then let other writers in.

        Held until the queue is empty, so a frame written meanwhile queues behind them rather than
        overtaking them. Stops at a retired socket: the next socket's resend carries what matters.
        """

        me = threading.get_ident()
        dropped: list[dict] = []
        later: Optional[dict] = None
        try:
            while True:
                later = None
                owed = None
                unsubscribe = None
                with self._lock:
                    if attachment.draining != me:
                        return
                    if not attachment.queued or attachment.generation != self._attach_generation:
                        # Released in the critical section that found nothing left to write, so a frame
                        # queued after it finds no drain and is written by its own caller.
                        attachment.queued.clear()
                        attachment.draining = None
                        return
                    later = attachment.queued.pop(0)
                    if not self._frame_still_wanted(later):
                        continue
                    if later["type"] == "whisper_subscribe" and self._owed_whisper_leaves:
                        # A leave that raised earlier in this queue may hold the slot this join needs.
                        owed = next(iter(self._owed_whisper_leaves))
                    elif later["type"] in ("subscribe", "shape_subscribe") and self._owed_unsubscribes:
                        # Likewise an unsubscribe that raised earlier, for the subscription this one needs.
                        unsubscribe = self._owed_unsubscribes[next(iter(self._owed_unsubscribes))]
                    else:
                        self._lift_freeze(later)
                if owed is not None:
                    self._write_owed_leave(owed, attachment)
                if unsubscribe is not None:
                    self._write_owed_unsubscribe(attachment, unsubscribe)
                if owed is not None or unsubscribe is not None:
                    with self._lock:
                        if attachment.generation != self._attach_generation:
                            return
                        if not self._frame_still_wanted(later):
                            continue
                        # Only now: a frame of the old stream handled while the write above was under
                        # way must not move the cursor of a re-subscribe still waiting behind it.
                        self._lift_freeze(later)
                try:
                    attachment.send(later)
                except Exception as error:
                    # Its caller has returned, so the failure is only logged, and its topic reconciled.
                    _log.debug("lunora: frame written during an owed whisper leave raised", exc_info=True)
                    self._queued_frame_failed(attachment, later, error)
        finally:
            with self._lock:
                if attachment.draining == me:
                    # Left by an exception, a cancellation included: this drain writes nothing more of
                    # what other callers queued, nor the frame it held when interrupted.
                    dropped, attachment.queued = attachment.queued, []
                    if later is not None:
                        dropped.insert(0, later)
                    attachment.draining = None
            for frame in dropped:
                self._queued_frame_failed(attachment, frame)

    def _owed_flush_snapshot(self, attachment: _Attachment) -> Optional[tuple[int, list[str]]]:
        """The count and topics for :meth:`_write_owed` to write on ``attachment``'s idle drain.

        ``None`` while a drain is under way: it writes what is owed ahead of its own frames. Claims
        nothing: the caller takes the drain once it holds the snapshot, so an interrupt in between
        leaves no drain without an owner to release it. Runs with the lock held.
        """

        if attachment.draining is not None or attachment.generation != self._attach_generation:
            return None
        return len(self._owed_unsubscribes), list(self._owed_whisper_leaves)

    def _write_owed(self, attachment: _Attachment, unsubscribes: int, topics: list[str]) -> None:
        """Write what :meth:`_owed_flush_snapshot` counted; its caller then writes the frames queued behind it."""

        # Counted, not drained: one that raises is owed again, at the back.
        for _ in range(unsubscribes):
            with self._lock:
                if attachment.generation != self._attach_generation or not self._owed_unsubscribes:
                    break
                unsubscribe = self._owed_unsubscribes[next(iter(self._owed_unsubscribes))]
            self._write_owed_unsubscribe(attachment, unsubscribe)
        for topic in topics:
            self._write_owed_leave(topic, attachment)

    def _drop_paid_owed_deadline(self) -> None:
        """Forget the owed-frame deadline once the last owed frame is paid or superseded.

        The next debt then waits a whole ack window of its own instead of inheriting a deadline that
        may have passed; one whose write raises is owed again and arms a fresh one. Runs with the
        lock held.
        """

        if not (self._owed_unsubscribes or self._owed_whisper_leaves):
            self._owed_flush_at = None

    def _owed_flush_claimed(self, attachment: Optional[_Attachment], claim: object) -> bool:
        """Whether a call other than ``claim``'s writes what ``attachment`` owes. Runs with the lock held.

        A retired socket's flush, still blocked in its transport, does not hold up the next socket's.
        """

        held = self._owed_flush_claim
        return held is not None and held[0] is attachment and held[1] is not claim

    def _frame_still_wanted(self, frame: dict) -> bool:
        """Whether what ``frame`` subscribes is still registered. Runs with the lock held."""

        if frame.get("type") == "subscribe":
            return frame["id"] in self._subs
        if frame.get("type") == "shape_subscribe":
            return frame["id"] in self._shapes
        return True

    def _paced_resend(self, frame: dict) -> Optional[tuple]:
        """``(subscription, was_poisoned)`` when ``frame`` is the paced re-subscribe its query is waiting on.

        Runs with the lock held.
        """

        if frame.get("type") != "subscribe" or frame["id"] not in self._subs:
            return None
        paced = self._paced_resends.get(frame["id"])
        if paced is None or paced[0] is not frame:
            return None
        return self._subs[frame["id"]], paced[1]

    def _hold_freeze(self, frame: dict) -> None:
        """Freeze a queued re-subscribe's query again until the frame goes out. Runs with the lock held."""

        paced = self._paced_resend(frame)
        if paced is not None:
            self._unsent_replays.add(frame["id"])
            if paced[1]:
                paced[0].poisoned = True

    def _lift_freeze(self, frame: dict) -> None:
        """Lift the freeze :meth:`_hold_freeze` put back, as ``frame`` goes out. Runs with the lock held."""

        paced = self._paced_resend(frame)
        if paced is not None:
            self._unsent_replays.discard(frame["id"])
            if paced[1]:
                paced[0].poisoned = False

    @staticmethod
    def _refreeze(sub: _Subscription, frame: dict) -> None:
        """Freeze ``sub`` again once its replay ``frame``, sent with a dropped change unapplied, failed.

        A frame of the old stream handled while the write was under way may have moved the base and the
        cursor past that change together. Rewound alone, the cursor would no longer describe the base a
        mutation's confirmation is checked against; left, a resume from it would skip the change. So
        both stay and the next replay asks for a snapshot. A cursor an identity change cleared meanwhile
        stays clear the same way. Runs with the lock held.
        """

        sub.poisoned = True
        query = frame["query"]
        if sub.server_cursor != query.get("sinceSeq") or sub.server_epoch != query.get("sinceEpoch"):
            sub.snapshot_owed = True

    def _queued_frame_failed(self, attachment: _Attachment, frame: dict, cause: Optional[BaseException] = None) -> None:
        """Undo what the writer of a queued frame that raised recorded: it counted the frame written.

        A query's subscribe is due for retry, as one whose own write raised. A join counts as failed,
        so whispers to the room are refused until a listener writes it again; a leave is owed, as one
        that raised in its writer's turn. A later frame of the topic still queued decides the
        membership instead. A shape whose write raised is not re-sent, so its error callbacks hear it.
        An unsubscribe is owed, as its close has returned.
        """

        kind = frame.get("type")
        if kind in ("unsubscribe", "shape_unsubscribe"):
            with self._lock:
                if self._attach_generation == attachment.generation and frame["id"] not in self._subs and frame["id"] not in self._shapes:
                    self._owed_unsubscribes[frame["id"]] = frame
            return
        if kind == "shape_subscribe":
            with self._lock:
                shape = self._shapes.get(frame["id"]) if self._attach_generation == attachment.generation else None
                callbacks = list(shape.error_callbacks) if shape is not None else []
            message = f"shape subscribe was not written: {cause}" if cause is not None else "shape subscribe was not written"
            _run_callbacks([partial(callback, SubscriptionError(message, None)) for callback in callbacks], "shape error callback")
            return
        with self._lock:
            if self._attach_generation != attachment.generation:
                return
            if kind == "subscribe":
                if frame["id"] not in self._subs:
                    return
                paced = self._paced_resend(frame)
                if paced is None:
                    # A slot it held would otherwise wait out the ack deadline of a frame never sent.
                    self._resubscribe_slots.pop(frame["id"], None)
                    self._retries.restore(frame["id"], time.monotonic())
                    return
                # Back to the front of the line with its freeze, as a paced one whose own write raised.
                # Its slot is held one more ack window rather than freed: nothing else may pump the line
                # on a socket that stays open, and the slot's deadline is the retry the caller arms from
                # next_subscription_retry_at.
                del self._paced_resends[frame["id"]]
                self._unsent_replays.discard(frame["id"])
                if paced[1]:
                    self._refreeze(paced[0], frame)
                self._resubscribe_slots[frame["id"]] = time.monotonic() + RESUBSCRIBE_ACK_TIMEOUT
                self._resubscribe_queue[frame["id"]] = None
                self._resubscribe_queue.move_to_end(frame["id"], last=False)
                return
            if kind not in ("whisper_subscribe", "whisper_unsubscribe"):
                return
            topic = frame["topic"]
            if any(later.get("topic") == topic and later.get("type") in ("whisper_subscribe", "whisper_unsubscribe") for later in attachment.queued):
                return
            if kind == "whisper_unsubscribe":
                # Owed even when the writer has dropped the topic's record with its last listener.
                self._owed_whisper_leaves[topic] = None
            state = self._whisper_memberships.get(topic)
            if state is None or state.generation != attachment.generation:
                return
            if kind == "whisper_subscribe":
                state.joined = None
                state.failed = True
            else:
                state.joined = False

    def _write_owed_unsubscribe(self, attachment: _Attachment, frame: dict) -> None:
        """Write ``frame``, the oldest owed unsubscribe, which its caller left owed.

        Paid only once written: an interrupt before then leaves it owed. One that raises is owed again,
        at the back; its own failure is not the frame's caller's.
        """

        try:
            attachment.send(frame)
        except BaseException as error:
            with self._lock:
                if self._owed_unsubscribes.get(frame["id"]) is frame:
                    del self._owed_unsubscribes[frame["id"]]
                    # As the last debt, it waits an ack window of its own, not the deadline just missed.
                    self._drop_paid_owed_deadline()
                    if attachment.generation == self._attach_generation:
                        self._owed_unsubscribes[frame["id"]] = frame
            if not isinstance(error, Exception):
                raise
            _log.debug("lunora: owed unsubscribe for %r raised", frame["id"], exc_info=True)
        else:
            with self._lock:
                if self._owed_unsubscribes.get(frame["id"]) is frame:
                    del self._owed_unsubscribes[frame["id"]]
                    self._drop_paid_owed_deadline()

    def _write_owed_leave(self, topic: str, attachment: _Attachment) -> None:
        generation = attachment.generation
        state: Optional[_WhisperMembership] = None
        try:
            with self._lock:
                if topic not in self._owed_whisper_leaves or self._attach_generation != generation:
                    return
                state = self._whisper_memberships.get(topic)
                if state is None or state.generation != generation:
                    state = self._whisper_memberships[topic] = _WhisperMembership(generation)
                # Unknown again, so the topic's writer writes the leave, or the join a listener added
                # since asks for, in order with every other membership frame of the topic.
                state.joined = None
                del self._owed_whisper_leaves[topic]
                self._drop_paid_owed_deadline()
            # Straight to the socket: through ``_send`` it would queue behind itself.
            self._sync_whisper_topic(topic, generation, via=attachment.send)
        except BaseException as error:
            if state is not None:
                self._reowe_unsettled_leave(topic, state, generation)
            if not isinstance(error, Exception):
                raise
            _log.debug("lunora: owed whisper leave for %r raised", topic, exc_info=True)

    def _reowe_unsettled_leave(self, topic: str, state: _WhisperMembership, generation: int) -> None:
        """Owe ``topic`` again when its owed write unwound with the membership unsettled.

        That is an interrupt before the topic's writer took over, or a first write that raised: the
        leave, or the join its listeners asked for, which nothing else retries on a socket that stays
        open. Not once the socket was replaced or another writer has settled the membership.
        """

        with self._lock:
            if self._attach_generation != generation:
                return
            current = self._whisper_memberships.get(topic)
            # The unwound writer has released the topic, dropping the record its unknown state left.
            if current is None or (current is state and current.joined is None):
                self._owed_whisper_leaves[topic] = None

    def _release_whisper_membership(self, topic: str, state: _WhisperMembership) -> int:
        """End a writer's turn; returns the attach generation now. Runs with the lock held."""

        state.writing = False
        if not state.joined and topic not in self._whisper_listeners and self._whisper_memberships.get(topic) is state:
            del self._whisper_memberships[topic]
        return self._attach_generation

    def _whisper_join_failed(self, topic: str) -> bool:
        """Whether ``topic``'s join on the attached socket failed and nothing has written it since.

        Runs with the lock held.
        """

        state = self._whisper_memberships.get(topic)
        return state is not None and state.generation == self._attach_generation and state.failed and not state.joined

    def _whisper_join_pending(self, topic: str) -> bool:
        """Whether ``topic`` has listeners but no join written on the attached socket. Runs with the lock held."""

        if topic not in self._whisper_listeners:
            return False
        state = self._whisper_memberships.get(topic)
        # A write in flight may be a leave, with this topic's join to follow it.
        return state is None or state.generation != self._attach_generation or state.writing or not state.joined

    def _current_whisper_refusal(self, topic: str) -> Optional[SubscriptionError]:
        """A fresh copy of the refusal the attached socket gave ``topic``. Runs with the lock held."""

        kept = self._whisper_refusals.get(topic)
        if kept is None or kept[0] != self._attach_generation:
            return None
        return SubscriptionError(kept[2], kept[1])

    def _drop_whisper_registration(self, topic: str, registration: _WhisperRegistration) -> bool:
        """Remove exactly ``registration``; ``True`` when it was the topic's last. Runs with the lock held."""

        listeners = self._whisper_listeners.get(topic)
        if listeners is None:
            return False
        registration.active = False
        # By identity, never list.remove: that calls the callbacks' own __eq__ under the
        # lock, and two equal callbacks would let one subscription remove the other's.
        listeners[:] = [entry for entry in listeners if entry is not registration]
        if listeners:
            return False
        del self._whisper_listeners[topic]
        self._whisper_refusals.pop(topic, None)
        return True

    def whisper(self, topic: str, data: Any) -> bool:
        """Relay ``data`` to the other members of ``topic``; ``False`` when no socket is attached.

        Nothing is queued: a whisper is ephemeral, so one sent while offline is dropped. A room
        topic (``room:<name>``) with listeners here also returns ``False`` while its join is not
        yet written on the attached socket (it waits for a leave in flight, follows a reconnect,
        or failed): the shard drops a room message from a socket that has not joined the room.
        """

        frame = build_whisper_frame(topic, encode_wire(data))
        with self._lock:
            sender = self._send
            if sender is None or (topic.startswith("room:") and self._whisper_join_pending(topic)):
                return False
        return sender(frame) is not False

    def connect_room(self, name: str, listener: Callable[[Any], None], on_error: Optional[ErrorCallback] = None) -> RoomHandle:
        """Join the room ``name`` (topic ``room:<name>``) and receive its messages.

        Does not wait for an acknowledgement: a room join is never acked. ``on_error`` is
        :meth:`whisper_subscribe`'s.
        """

        topic = "room:" + name
        return RoomHandle(partial(self.whisper, topic), self.whisper_subscribe(topic, listener, on_error))

    @property
    def online(self) -> bool:
        with self._lock:
            return self._send is not None

    @property
    def pending_mutation_count(self) -> int:
        """How many writes are waiting for the socket."""

        with self._lock:
            return self.offline_queue.size

    def on_mutation_settled(self, listener: Callable[[MutationSettled], None]) -> Callable[[], None]:
        """Observe every queued write's terminal verdict; returns an unsubscribe.

        This is the ONLY report a write restored from durable storage produces —
        its original caller did not survive the restart.
        """

        with self._lock:
            self._settled_listeners.append(listener)

        def remove() -> None:
            with self._lock:
                if listener in self._settled_listeners:
                    self._settled_listeners.remove(listener)

        return remove

    @property
    def auth_token(self) -> Optional[str]:
        """The bearer token every RPC carries; the next call picks up a new one.

        Setting a DIFFERENT, non-``None`` token while :meth:`connect_and_run` is
        live also re-flushes its shard, as the reference's ``setAuthToken``
        does. A queued write the old token was refused for (``TOKEN_EXPIRED``,
        ``UNAUTHENTICATED``, ``UNAUTHORIZED``) is held for exactly this, and
        nothing else would replay it: only a reconnect flushes, and a healthy
        socket does not reconnect.

        The flush is identity-gated, so it cannot send one user's write with
        the next user's credential. With :attr:`identity` set, a write replays
        under the new token only while the identity is unchanged — on an account
        switch set the new identity first; the flush runs on the loop, not in
        this setter, and reads the identity as it is then. A token is refused
        (``ValueError``) while no identity is set: it names the user it belongs to,
        so the identity is set first, and a refresh for the same user keeps the
        writes queued under it. A token cleared to ``None`` flushes nothing: there
        is no credential to replay with. Outside ``connect_and_run`` the flush is
        the caller's, as every other one is.
        """

        return self._auth_token

    @auth_token.setter
    def auth_token(self, value: Optional[str]) -> None:
        deferred: list[Callable[[], None]] = []
        with self._lock:
            # A token names the user it belongs to, so it is refused without an identity:
            # the reference's setAuthToken takes the subject with the token.
            if value is not None and self._identity is None:
                raise ValueError(
                    "a token needs its identity: set `identity` (the user id the token belongs to) before the token, or set the token to None when signed out"
                )

            previous = self._identity_fingerprint()
            # The same token set again under a new identity is news to the replay gate too.
            changed = value != self._auth_token or self._token_identity != self._identity
            self._auth_token, self._token_identity = value, self._identity
            listeners = list(self._token_listeners) if value is not None else []
            if previous is not None and previous != self._identity_fingerprint():
                self._evict_session(deferred)
        _run_callbacks(deferred, "subscription callback")
        if changed:
            _run_callbacks(listeners, "token listener")

    def _token_matches_identity(self) -> bool:
        """Whether the current token, if any, was set under the current identity; call with the lock held.

        False between the two halves of an account switch, once the new
        :attr:`identity` is set and its token is not.
        """

        return self._auth_token is None or self._token_identity == self._identity

    def _identity_fingerprint(self) -> Identity:
        """Who a write queued now belongs to; call with the lock held.

        :attr:`identity`, which is ``None`` when signed out. A token is never the
        identity: it is refused without one (see :attr:`auth_token`).
        """

        return self._identity

    @property
    def identity(self) -> Optional[str]:
        """An opaque, stable, NON-SECRET stamp for whoever is signed in.

        A user id, not a bearer token. It is persisted alongside every queued
        write and re-checked before the write replays, so a restart cannot push
        one user's queued writes as another. It is required while a token is set:
        a token is refused without one, and clearing it while a token is set is
        refused too. Any string is accepted.
        """

        with self._lock:
            return self._identity

    @identity.setter
    def identity(self, value: Optional[str]) -> None:
        """Set the identity; a CHANGE from a set one evicts the previous session.

        Every resume cursor was the previous identity's position in the
        changelog, and every shape view held the rows THAT identity could see.
        Resuming from them under a new identity asks the server for a diff
        against a view this identity never held and splices it onto someone
        else's rows — so on a sign-out or a switch every subscription drops its
        cursor and epoch (the next resubscribe is a cold one), each query's value
        is blanked, and each shape view is emptied with its callbacks told
        ``[]``. A first sign-in (from ``None``) and a re-assertion of the same
        identity evict nothing. Mirrors ``evictPreviousIdentitySession`` in
        ``@lunora/client``.
        """

        deferred: list[Callable[[], None]] = []
        with self._lock:
            if value is None and self._auth_token is not None:
                raise ValueError("the identity cannot be cleared while a token is set: set the token to None first")
            previous, self._identity = self._identity, value
            if previous is not None and previous != value:
                self._evict_session(deferred)
        _run_callbacks(deferred, "subscription callback")

    def _evict_session(self, deferred: list[Callable[[], None]]) -> None:
        """Drop every resume cursor and shape row; call with the lock held.

        The callbacks are appended to ``deferred`` for the caller to run once it
        has released the lock. See the :attr:`identity` setter for why.
        """

        # A replay of the previous identity that fails resumes from nothing: its query is rebuilt cold.
        self._paced_resends = {sub_id: (paced[0], False) for sub_id, paced in self._paced_resends.items()}
        for sub in self._subs.values():
            sub.server_base = None
            sub.holds_value = False
            sub.poisoned = False
            sub.discard_run()
            sub.server_cursor = None
            sub.server_epoch = None
            sub.acked = False
            # The previous identity's pending layers go too: a constant override built from its rows would
            # otherwise fold onto the blank and keep displaying them. A handle whose layer is gone settles as a no-op.
            sub.optimistic_layers.clear()
            sub.last_value = None
            deferred.extend(partial(cb, sub.last_value) for cb in sub.callbacks)
        for shape in self._shapes.values():
            shape.rows.clear()
            shape.server_cursor = None
            shape.server_checkpoint_sig = None
            shape.server_epoch = None
            deferred.extend(partial(cb, []) for cb in shape.callbacks)

    def close(self) -> None:
        """Reject every queued write so no caller waits on a dead client, and end every stream.

        Every :meth:`watch` generator returns and :meth:`connect_and_run`
        returns — without this a consumer's ``async for`` over a closed client
        waited forever, and the read loop went on delivering frames to it.
        Durable storage is untouched: the next session restores those writes.
        The default transport's idle connections are closed.
        """

        close_queue(self)
        with self._lock:
            self._retries.clear()
            self._clear_resubscribes()
            hooks = list(self._close_hooks)
        _run_callbacks(hooks, "close hook")
        if self._http_pool is not None:
            self._http_pool.close()

    # --- HTTP RPC -----------------------------------------------------------

    async def query(self, function_path: str, args: Any = None, shard_key: Optional[str] = None) -> Any:
        return await self._rpc(function_path, args, shard_key, mutation_id=None, read_only=True)

    async def mutation(self, function_path: str, args: Any = None, shard_key: Optional[str] = None, mutation_id: Optional[str] = None) -> Any:
        """Invoke a mutation over HTTP, right now.

        This is the direct write path and it fails when the deployment is
        unreachable. For a write that should survive a dropped socket — queued,
        replayed in order, optionally with an optimistic overlay — use
        :meth:`submit`.
        """

        return await self._rpc(function_path, args, shard_key, mutation_id=mutation_id)

    async def action(self, function_path: str, args: Any = None, shard_key: Optional[str] = None) -> Any:
        """Invoke an ``action``.

        Same RPC envelope as a mutation, but no ``x-lunora-mutation-id``: an
        action performs external side effects (it is not replayed against the
        shard), so an idempotency key would promise a de-duplication the server
        does not do for it.
        """

        return await self._rpc(function_path, args, shard_key, mutation_id=None)

    async def _rpc(self, function_path: str, args: Any, shard_key: Optional[str], mutation_id: Optional[str], read_only: bool = False) -> Any:
        value, _, decode_error = await self._rpc_full(function_path, args, shard_key, mutation_id, read_only=read_only)
        if decode_error is not None:
            raise decode_error
        return value

    def _headers(self, token: Any) -> dict:
        bearer = self.auth_token if token is LIVE_TOKEN else token
        headers = {"content-type": "application/json"}
        if bearer:
            headers["authorization"] = f"Bearer {bearer}"
        return headers

    async def _rpc_full(
        self,
        function_path: str,
        args: Any,
        shard_key: Optional[str],
        mutation_id: Optional[str],
        client_id: Optional[str] = None,
        token: Any = LIVE_TOKEN,
        read_only: bool = False,
    ) -> tuple:
        """One RPC round-trip, returning ``(result, commit_cursor, decode_error)``.

        The commit cursor is what gates an optimistic overlay's removal, so it
        must survive the call rather than be discarded by ``parse_rpc_response``.
        ``decode_error`` is set, and ``result`` is ``None``, when the server
        answered a success whose result does not decode: the call COMMITTED, so
        it is returned beside the cursor rather than raised like a failure —
        the replay settles such a write ``committed``, never retries it.

        ``token`` is the bearer to send; left out, the one held now. A replay
        passes the token its identity gate judged the pass against, so a token
        swapped mid-flush cannot carry the rest of it.

        ``read_only`` marks a query, which the default transport may send again
        after a reused connection dropped it (see :class:`_HttpPool`); an
        injected poster keeps its three-argument form.
        """

        headers = self._headers(token)
        if mutation_id is not None:
            headers["x-lunora-mutation-id"] = mutation_id
            # Rides WITH the idempotency key, never alone. An anonymous caller has
            # no server-minted user id, so the shard namespaces its de-duplication
            # rows by this client id instead; without one every anonymous client
            # shares a single key space and a colliding mutation id suppresses
            # another client's write.
            headers["x-lunora-client-id"] = client_id if client_id is not None else self.client_id
        body = json.dumps(build_rpc_body(function_path, args, shard_key)).encode("utf-8")
        post = partial(self._http_pool.post, read_only=True) if read_only and self._http_pool is not None else self._http_post
        status, parsed = await asyncio.get_event_loop().run_in_executor(None, lambda: post(_join(self.url, RPC_PATH), headers, body))
        # `parse_rpc_response`, split at the decode so a committed-but-undecodable
        # result keeps its cursor instead of being raised like a failure.
        error = reply_error(parsed, status)
        if error is not None:
            raise error
        cursor = parse_commit_cursor(parsed)
        try:
            return decode_wire(parsed.get("result")), cursor, None
        except WireFormatError as failure:
            return None, cursor, decode_failed(failure)

    async def _rpc_batch(self, calls: list, token: Any = LIVE_TOKEN) -> tuple:
        """POST one ``/_lunora/rpc-batch`` chunk, returning ``(status, parsed body)``.

        The status is kept because a reply with no ``results`` is classified by
        the same predicate as a single call (:func:`~lunora.errors.reply_error`),
        and for a reply with no envelope that predicate reads the status.

        No ``x-lunora-mutation-id`` on the request: a batch is ONE transport hop
        carrying independent calls, so each entry carries its own idempotency key
        and client id in the body. A single outer header would name one write and
        de-duplicate the whole chunk against it. ``token`` as for
        :meth:`_rpc_full`.
        """

        headers = self._headers(token)
        body = json.dumps({"calls": calls}).encode("utf-8")
        return await asyncio.get_event_loop().run_in_executor(None, lambda: self._http_post(_join(self.url, RPC_BATCH_PATH), headers, body))

    # --- Offline-capable writes ---------------------------------------------
    #
    # The write path itself lives in `lunora.submit` — it is a third of this
    # client and has its own locking discipline (see that module's docstring).

    async def submit(self, options: SubmitOptions) -> MutationOutcome:
        """Write, sending it now or queueing it until the socket is back.

        See :class:`~lunora.submit.SubmitOptions` for the per-write knobs and
        :func:`~lunora.submit.submit_write` for what each outcome means.
        """

        return await submit_write(self, options)

    def hydrate_offline_queue(self) -> list:
        """Restore writes persisted in a prior session; returns their shard keys."""

        return hydrate_queue(self)

    async def flush_offline_queue(self, shard_key: Optional[str] = None) -> FlushReport:
        """Replay one shard's queued writes, in order, over HTTP.

        One flush per shard at a time. A call made while that shard's flush is
        running returns an empty report and makes the running flush pass over
        the queue once more when it finishes. Starting a second pass alongside
        lost writes: the running one holds what it drained, so the second found
        nothing, and a write the first then put back (refused for a token that
        has just been replaced) waited for the next reconnect.
        """

        shard = shard_key or ""
        with self._lock:
            if shard in self._flushing:
                self._flush_again.add(shard)
                return FlushReport()
            self._flushing.add(shard)

        report = FlushReport()
        try:
            while True:
                with self._lock:
                    self._flush_again.discard(shard)
                one = await flush_queue(self, shard_key)
                report.committed += one.committed
                report.rejected += one.rejected
                report.conflicted += one.conflicted
                report.requeued = one.requeued
                report.retry_after_ms = one.retry_after_ms
                report._answered = one._answered
                with self._lock:
                    if shard not in self._flush_again:
                        return report
        finally:
            with self._lock:
                self._flushing.discard(shard)
                self._flush_again.discard(shard)

    # --- WS credential ------------------------------------------------------

    async def _resolve_ws_credential(self, provider: WsToken) -> Optional[str]:
        if callable(provider):
            result = provider()
            if inspect.isawaitable(result):
                result = await result
            return result
        return provider

    async def resolve_ws_token(self) -> Optional[str]:
        """Resolve the session credential fresh, for ``connect.token`` (mirrors ``WsTokenProvider``)."""
        return await self._resolve_ws_credential(self.ws_token)

    async def resolve_ws_ticket(self) -> Optional[str]:
        """Resolve the admin ticket fresh, for the ``?token=`` URL parameter."""
        return await self._resolve_ws_credential(self.ws_ticket)

    def ws_url_for(self, shard_key: Optional[str], ticket: Optional[str]) -> str:
        # Only the ticket may ride the URL. A `token` already on the configured URL is a stale credential, so it is
        # dropped, as the TS client does; a `shard` is replaced by the one this call names.
        base, _, query = self.ws_url.partition("?")
        drop = {"token"} | ({"shard"} if shard_key else set())
        kept = [piece for piece in query.split("&") if piece and piece.split("=", 1)[0] not in drop]
        # Empty is absent, matching `build_rpc_body` — see its docstring.
        if shard_key:
            kept.append("shard=" + _percent(shard_key))
        if ticket is not None:
            kept.append("token=" + _percent(ticket))
        if not kept:
            return base
        return base + "?" + "&".join(kept)

    # --- Subscriptions ------------------------------------------------------

    def subscribe(
        self,
        function_path: str,
        args: Any,
        on_data: Callback,
        on_error: Optional[ErrorCallback] = None,
        shard_key: Optional[str] = None,
    ) -> Unsubscribe:
        with self._lock:
            self._next_sub_id += 1
            sub_id = f"sub_{self._next_sub_id}"
            # Built before registering: arguments the wire cannot encode raise here, instead
            # of failing every reconnect's resend of a subscription that was already saved.
            frame = build_subscribe_frame(sub_id, function_path, args)
            sub = _Subscription(sub_id, function_path, args, shard_key)
            sub.callbacks.append(on_data)
            if on_error is not None:
                sub.error_callbacks.append(on_error)
            self._subs[sub_id] = sub
            sender = self._send

        # Sent with the lock released: the sender writes to a socket, and holding
        # the lock across that would serialise every subscriber behind the wire.
        if sender is not None:
            sender(frame)

        def unsubscribe() -> None:
            with self._lock:
                self._subs.pop(sub_id, None)
                self._retries.cancel(sub_id)
                self._paced_resends.pop(sub_id, None)
                self._unsent_replays.discard(sub_id)
                sender = self._send
                # Its frame will never be answered now, so the slot it holds goes to the next one.
                batch = self._take_resubscribes(time.monotonic()) if self._resubscribe_slots.pop(sub_id, None) is not None else []
            if sender is not None:
                # The batch holds slots this call claimed: a failed unsubscribe write must not strand it.
                try:
                    sender(build_unsubscribe_frame(sub_id))
                finally:
                    self._send_resubscribes(sender, batch, raise_errors=False)

        return unsubscribe

    def watch(self, function_path: str, args: Any = None, shard_key: Optional[str] = None) -> AsyncIterator:
        """A live query as an async generator, for ``async for`` and the loops built on it.

        Each call opens its OWN subscription — at CALL time, not at first
        ``__anext__``, so a frame arriving before the loop starts is not lost.
        The subscription is released by ``aclose()``, which also works on a watch
        that was never iterated, and when the loop exits after it started (a
        ``break``, an exception, or a cancelled task). A watch the loop never
        started is released only by ``aclose()``, so close it in a ``try`` /
        ``finally`` that awaits ``aclose()``. Use :meth:`subscribe` directly when
        the value outlives one loop.

        A subscription error is raised into the loop rather than delivered as a
        value, which is what stops a caller from mistaking it for data.
        :meth:`close` ENDS the loop: the generator returns once it has yielded
        what was already delivered.

        Frames must be dispatched on the running loop, which
        :meth:`connect_and_run` does — there is no ``connect``; its read loop is
        the only caller of :meth:`handle_frame` this transport ships. The buffer
        is an :class:`asyncio.Queue` filled from :meth:`handle_frame` without a
        hop, so a frame dispatched from another thread would be enqueued off the
        loop, which :class:`asyncio.Queue` does not support. The subscribe frame
        this opens goes out as soon as it is produced; it does not wait on an
        inbound one.
        """

        values: asyncio.Queue = asyncio.Queue()
        loop = asyncio.get_event_loop()

        # `close` may run on any thread, and `asyncio.Queue` is not thread-safe.
        def end() -> None:
            with contextlib.suppress(RuntimeError):  # the loop is already closed
                loop.call_soon_threadsafe(values.put_nowait, _CLOSED)

        release = _once(self.subscribe(function_path, args, values.put_nowait, values.put_nowait, shard_key))

        async def iterate() -> AsyncIterator:
            # Registered on the first `__anext__`, not at call time: a generator
            # that is never iterated never runs its `finally`, so a hook added up
            # front stayed in `_close_hooks` for the life of the client. A close
            # that already happened ends the loop after what was delivered.
            with self._lock:
                self._close_hooks.append(end)
                closed = self._closed
            if closed:
                end()
            try:
                while True:
                    value = await values.get()
                    if value is _CLOSED:
                        return
                    if isinstance(value, SubscriptionError):
                        raise LunoraError(value.code if value.code is not None else "INTERNAL", value.message)
                    yield value
            finally:
                with self._lock:
                    self._close_hooks.remove(end)
                release()

        return WatchStream(iterate(), release)

    def subscribe_shape(
        self,
        name: str,
        args: Any,
        on_rows: Callable[[list], None],
        on_error: Optional[ErrorCallback] = None,
        shard_key: Optional[str] = None,
    ) -> Unsubscribe:
        with self._lock:
            self._next_shape_id += 1
            shape_id = f"shape_{self._next_shape_id}"
            # Built before registering, for the same reason as `subscribe`.
            frame = build_shape_subscribe_frame(shape_id, name, args)
            shape = _ShapeSubscription(shape_id, name, args, shard_key)
            shape.callbacks.append(on_rows)
            if on_error is not None:
                shape.error_callbacks.append(on_error)
            self._shapes[shape_id] = shape
            sender = self._send

        if sender is not None:
            sender(frame)

        def unsubscribe() -> None:
            with self._lock:
                self._shapes.pop(shape_id, None)
                self._retries.cancel(shape_id)
                sender = self._send
            if sender is not None:
                sender({"id": shape_id, "type": "shape_unsubscribe"})

        return unsubscribe

    def resend_subscriptions(self) -> None:
        """Re-subscribe everything after a reconnect, carrying each resume cursor.

        Without this the cursor/epoch tracked on every ``data`` frame would be
        write-only state and a reconnect would silently re-seed from scratch.

        Query subscriptions go out at most :data:`RESUBSCRIBE_CONCURRENCY` at a time, as the
        reference client sends them: each of the rest is sent once :meth:`handle_frame` sees a
        frame for one already sent, or once :meth:`retry_due_subscriptions` finds one has gone
        unanswered for :data:`RESUBSCRIBE_ACK_TIMEOUT` (the deadline is included in
        :meth:`next_subscription_retry_at`). Shape subscriptions all go out here.

        Each frame is BUILT under the lock at the moment it goes out: it carries a cursor
        :meth:`handle_frame` writes, and an identity change can clear that cursor while the
        subscription waits its turn.
        """

        with self._lock:
            sender = self._send
            if sender is None:
                return
            # Every query frame is built up front, as the Rust port does, so args that no longer
            # encode raise to the caller here; later in the drain they can only be logged.
            for sub in self._subs.values():
                build_subscribe_frame(sub.id, sub.function_path, sub.args, since_seq=sub.server_cursor, since_epoch=sub.server_epoch)
            self._clear_resubscribes()
            self._resubscribe_queue = OrderedDict.fromkeys(self._subs)
            batch = self._take_resubscribes(time.monotonic())
            shapes = [shape.resubscribe_frame() for shape in self._shapes.values()]

        self._send_resubscribes(sender, batch, raise_errors=True)

        for frame in shapes:
            sender(frame)

    def _clear_resubscribes(self) -> None:
        """Forget the paced re-subscribe. Runs with the lock held."""

        self._resubscribe_queue = OrderedDict()
        self._resubscribe_slots.clear()
        self._paced_resends.clear()
        self._unsent_replays.clear()

    def _take_resubscribes(self, now: float) -> list:
        """Build the queued re-subscribes that fit in the free slots and claim a slot for each. Runs with the lock held.

        Returns ``(subscription, frame, was_poisoned)`` triples for :meth:`_send_resubscribes`.
        """

        batch = []
        while len(self._resubscribe_slots) < RESUBSCRIBE_CONCURRENCY and self._resubscribe_queue:
            sub = self._subs.get(self._resubscribe_queue.popitem(last=False)[0])
            # Unsubscribed while it waited its turn: nothing to re-send.
            if sub is None:
                continue
            # Built before any state moves: args the caller mutated into something the wire cannot
            # carry must not escape into the frame handler and stall the queue behind them.
            try:
                if sub.snapshot_owed:
                    frame = build_subscribe_frame(sub.id, sub.function_path, sub.args)
                else:
                    frame = build_subscribe_frame(sub.id, sub.function_path, sub.args, since_seq=sub.server_cursor, since_epoch=sub.server_epoch)
            except (TypeError, ValueError):
                _log.exception("lunora: subscription %s has args that no longer encode; not re-subscribed", sub.id)
                continue
            # The resubscribe resumes from the last applied cursor, so a dropped change is
            # replayed; if it is still unmergeable the flag is set again.
            was_poisoned = sub.poisoned
            sub.poisoned = False
            sub.discard_run()
            batch.append((sub, frame, was_poisoned))
            self._paced_resends[sub.id] = (frame, was_poisoned)
            self._resubscribe_slots[sub.id] = now + RESUBSCRIBE_ACK_TIMEOUT
        return batch

    def _send_resubscribes(self, sender: Callable[[dict], None], batch: list, raise_errors: bool) -> None:
        """Send what :meth:`_take_resubscribes` built, with the lock released.

        A send that fails means the server never saw that replay or any after it, so their
        dropped changes are still unapplied and a later delta must not advance the cursor past
        them: their freeze comes back. Off the caller's own resend (``raise_errors`` false) the
        failure is logged rather than raised into a frame handler or an unsubscribe.
        """

        sent = 0
        try:
            for _sub, frame, _was_poisoned in batch:
                sender(frame)
                sent += 1
        except BaseException as error:
            with self._lock:
                # Still this socket's: the unsent ones get their freeze back and go back to the front of
                # the line, each slot held one more ack window. Nothing else pumps the line on a socket
                # that stays open, and the slot's deadline is the retry the caller arms from
                # next_subscription_retry_at. A replacement's resend owns the queries by then: rolled
                # back, a cursor its snapshot moved would resume from before that snapshot.
                if self._send is sender:
                    for unsent, frame, _was_poisoned in batch[sent:]:
                        paced = self._paced_resends.get(unsent.id)
                        # Poisoned when taken, or a frame of the old stream was dropped while the replay was
                        # held (see handle_frame), and neither a snapshot nor an identity change since has
                        # superseded the change the query lacks.
                        if paced is not None and paced[0] is frame and paced[1]:
                            self._refreeze(unsent, frame)
                    unsent_ids = [unsent.id for unsent, _frame, _was_poisoned in batch[sent:]]
                    for sub_id in unsent_ids:
                        self._resubscribe_slots[sub_id] = time.monotonic() + RESUBSCRIBE_ACK_TIMEOUT
                        # Set by a write that raised behind an owed unsubscribe: left set, it would
                        # drop the answers to this replay once a later retry writes it.
                        self._unsent_replays.discard(sub_id)
                    for sub_id in reversed(unsent_ids):
                        if sub_id in self._subs:
                            self._resubscribe_queue[sub_id] = None
                            self._resubscribe_queue.move_to_end(sub_id, last=False)
            if raise_errors or not isinstance(error, Exception):
                raise
            _log.exception("lunora: resubscribe send failed")
            return
        # The frames went out after the lock was released, so an unsubscribe on another thread
        # may have reached the socket first; follow it with another, or the server keeps a
        # subscription this client no longer holds.
        with self._lock:
            dropped = [frame["id"] for _sub, frame, _was_poisoned in batch if frame["id"] not in self._subs]
        for sub_id in dropped:
            sender(build_unsubscribe_frame(sub_id))

    def retry_due_subscriptions(self, now: Optional[float] = None) -> int:
        """Re-subscribe every subscription whose retry hint has elapsed; returns the number of frames sent.

        ``now`` is a ``time.monotonic()`` reading and defaults to the current one. A query's
        re-subscribe is cold (no resume cursor), since the hint asks for a fresh snapshot; a shape's
        carries its checkpoint and epoch.
        With no socket attached it sends nothing and returns 0. Attaching or detaching a
        socket cancels every pending retry: the reconnect's resend re-subscribes everything.

        It also frees each slot of :meth:`resend_subscriptions`' pacing that has gone
        unanswered past its deadline, and sends (and counts) the queued re-subscribes that
        then fit. Those keep their resume cursor.

        Past the deadline :meth:`next_subscription_retry_at` reports for them, it writes (without
        counting) the unsubscribes and whisper leaves owed because their write raised, which
        otherwise wait for the next frame written on the socket.
        """

        # Made before the claim is published, so the ``finally`` that releases it is in place first and
        # releases only this call's claim.
        claim = object()
        owed: Optional[tuple[int, list[str]]] = None
        flushed = False
        frames: list = []
        due: dict = {}
        sent = 0
        try:
            try:
                # The drain is claimed inside this handler, so it is released however the call unwinds.
                try:
                    with self._lock:
                        sender = self._send
                        attachment = self._attachment
                        # A call made while another writes what this socket owes (from its sender, or another
                        # thread) returns at once: the replies that write hears decide the due retries.
                        if sender is None or self._owed_flush_claimed(attachment, claim):
                            return 0
                        current = time.monotonic() if now is None else now
                        due_at = self._owed_flush_at
                        # Decided with the drain claimed in one step: a drain under way leaves the deadline as
                        # it is, so what it leaves owed is still due, and what it newly owes arms a window of
                        # its own.
                        if due_at is not None and due_at <= current and attachment is not None:
                            owed = self._owed_flush_snapshot(attachment)
                        if owed is not None:
                            # A frame written meanwhile queues behind these, as behind an owed leave.
                            attachment.draining = threading.get_ident()
                            self._owed_flush_at = None
                            self._owed_flush_claim = (attachment, claim)

                    # Before the due retries are taken: an owed write that raises a cancellation leaves them pending.
                    if owed is not None:
                        self._write_owed(attachment, *owed)
                        flushed = True
                finally:
                    if owed is not None:
                        if not flushed:
                            with self._lock:
                                # Cut short by a cancellation (a raising write is owed again and does not
                                # end the flush): what it left owed was due already, so it keeps that
                                # deadline rather than waiting a fresh ack window.
                                owes = self._owed_unsubscribes or self._owed_whisper_leaves
                                if owes and attachment.generation == self._attach_generation and self._owed_flush_at is None:
                                    self._owed_flush_at = due_at
                        self._write_queued(attachment)
                with self._lock:
                    # An owed write's sender call may have closed the client or replaced the socket, whose
                    # retries and pacing are its own. A call that found no flush to make may have been
                    # overtaken by one now writing what is owed, whose replies decide the due retries.
                    if self._send is not sender or self._owed_flush_claimed(self._attachment, claim):
                        return 0
                    due = self._retries.take_due(current)
                    for sub_id in due:
                        sub = self._subs.get(sub_id)
                        if sub is None:
                            # A shape view resumes from its checkpoint, as a reconnect's resend does.
                            shape = self._shapes.get(sub_id)
                            if shape is not None:
                                frames.append(shape.resubscribe_frame())
                            continue
                        # Skipped as in _take_resubscribes: put back by the handler below, args that no
                        # longer encode would raise at every deadline.
                        try:
                            frame = build_subscribe_frame(sub.id, sub.function_path, sub.args)
                        except (TypeError, ValueError):
                            _log.exception("lunora: subscription %s has args that no longer encode; not re-subscribed", sub.id)
                            continue
                        sub.acked = False
                        sub.server_cursor = None
                        sub.server_epoch = None
                        frames.append(frame)
            finally:
                # Released only once the due retries are taken, so no other call takes them while the
                # owed frames are written.
                with self._lock:
                    if self._owed_flush_claim is not None and self._owed_flush_claim[1] is claim:
                        self._owed_flush_claim = None
            # Inside the handler below: an interrupt landing once the batch is taken puts it back too.
            for frame in frames:
                sender(frame)
                sent += 1
        except BaseException:
            # Put back every retry taken that did not go out, its frame built or not, so the caller can
            # pull it again; a newer hint recorded meanwhile wins.
            with self._lock:
                written = {frame["id"] for frame in frames[:sent]}
                for sub_id, deadline in due.items():
                    if sub_id not in written and (sub_id in self._subs or sub_id in self._shapes):
                        self._retries.restore(sub_id, deadline)
            raise
        # The frames went out after the lock was released, so an unsubscribe on another thread
        # may have reached the socket first; follow it with another, or the server keeps a
        # subscription this client no longer holds.
        with self._lock:
            dropped = [frame for frame in frames if frame["id"] not in self._subs and frame["id"] not in self._shapes]
        for frame in dropped:
            sender(build_unsubscribe_frame(frame["id"]) if frame["type"] == "subscribe" else {"id": frame["id"], "type": "shape_unsubscribe"})
        # Claimed only now: a batch claimed before a send above failed would keep its slots and
        # lose its freeze without ever going out.
        with self._lock:
            for sub_id in [sub_id for sub_id, deadline in self._resubscribe_slots.items() if deadline <= current]:
                if sub_id in self._unsent_replays:
                    # Its replay still waits behind an owed whisper leave: no answer to it is late yet.
                    self._resubscribe_slots[sub_id] = current + RESUBSCRIBE_ACK_TIMEOUT
                else:
                    del self._resubscribe_slots[sub_id]
            # Dated from now, not the deadline a late timer was armed for, or the new slots would
            # already be (nearly) expired and the window would not pace anything.
            batch = self._take_resubscribes(max(current, time.monotonic()))
        self._send_resubscribes(sender, batch, raise_errors=True)
        return len(frames) + len(batch)

    def next_subscription_retry_at(self) -> Optional[float]:
        """The ``time.monotonic()`` deadline of the earliest pending retry, paced re-subscribe or owed frame, or ``None`` when none is pending."""

        with self._lock:
            now = time.monotonic()
            if (self._owed_unsubscribes or self._owed_whisper_leaves) and self._owed_flush_at is None:
                # Owed frames ride ahead of the next frame written. On a socket that stays idle they go
                # out one ack window after this is first asked, so a write that keeps raising is not
                # retried in a tight loop. Paying the last of them forgets the deadline; see
                # _drop_paid_owed_deadline.
                self._owed_flush_at = now + RESUBSCRIBE_ACK_TIMEOUT
            owed = [] if self._owed_flush_at is None else [self._owed_flush_at]
            if owed and owed[0] <= now and self._attachment is not None and self._attachment.draining is not None:
                # A drain under way holds the flush off (see retry_due_subscriptions), so a deadline already
                # passed is reported an ack window on: the caller's timer polls rather than spins, and the
                # deadline itself stays for the first flush once the drain has ended.
                owed = [now + RESUBSCRIBE_ACK_TIMEOUT]
            return min([*self._retries.deadlines.values(), *self._resubscribe_slots.values(), *owed], default=None)

    # --- Inbound frame dispatch (fixture-tested) ---------------------------

    def handle_frame(self, frame: dict) -> dict:
        """Apply one server frame; invoke callbacks. Returns a descriptor for testing.

        The frame is taken as the attached socket's. A socket's own reader passes its frames to
        the handler :meth:`attach_socket` returned instead, which knows the socket they came from.
        """

        return self._handle_frame(frame)

    def _handle_frame(self, frame: dict, generation: Optional[int] = None) -> dict:
        deferred: list[Callable[[], None]] = []
        with self._lock:
            # A closed client delivers nothing: its streams have ended.
            descriptor = {"kind": "ignored", "type": None} if self._closed else self._dispatch(frame, deferred, generation)

        # User callbacks run with the lock released. Holding it would let a callback
        # that subscribes deadlock the read loop, and would run arbitrary
        # application code inside the client's critical section.
        _run_callbacks(deferred, "subscription callback")

        return descriptor

    def _dispatch(self, frame: Any, deferred: list, generation: Optional[int] = None) -> dict:
        """Apply one frame to the guarded state. Runs with the lock held.

        Anything that calls back into user code is appended to ``deferred`` for
        :meth:`handle_frame` to run once it has released the lock.

        ``frame`` is whatever the socket's JSON parsed to, so nothing here may
        assume its shape: a non-object, or a field of the wrong type, is ignored
        rather than raised — an exception out of here ends the read loop and
        with it every subscription on the client.
        """

        if not isinstance(frame, dict):
            return {"kind": "ignored", "type": None}

        # ANY frame bearing a re-sent subscription's id proves the server has taken it off its
        # plate: an `ack`, but equally the `error` that refuses it or a `data` that overtakes
        # its ack. Releasing here rather than per type keeps an unanticipated frame from
        # stalling the drain.
        frame_id = _frame_key(frame.get("id"))
        # Except a slot held by a replay not yet on the socket, waiting its turn after its write raised or
        # queued behind an owed whisper leave: the frame answers the stream the replay never reached.
        releasable = frame_id is not None and frame_id not in self._resubscribe_queue and frame_id not in self._unsent_replays
        if releasable and self._resubscribe_slots.pop(frame_id, None) is not None and self._send is not None:
            batch = self._take_resubscribes(time.monotonic())
            if batch:
                deferred.append(partial(self._send_resubscribes, self._send, batch, False))

        kind = frame.get("type")
        if kind == "ack":
            # The server answered, so a retry this subscription was waiting on is moot. A `data`,
            # `delta`, `resume` or `settled` cancels it only once applied (see `_handle_data`,
            # `_advance`): one that cannot be applied answers nothing, and the retry's snapshot is
            # what unfreezes the subscription.
            self._retries.cancel(_frame_key(frame.get("id")))
            sub = self._subs.get(_frame_key(frame.get("id")))
            if sub is not None:
                sub.acked = True
            return {"kind": "ack", "id": frame.get("id")}

        if kind in ("data", "delta", "resume", "settled") and frame_id in self._unsent_replays:
            # A frame of the old stream, handled while the query's replay waits behind an owed write:
            # applied, it would move the base and cursor past the position the replay resumes from.
            # Dropped, it is a change the query lacks: a replay that then fails leaves it frozen, as
            # one poisoned before, so a later frame cannot move the cursor past the gap.
            paced = self._paced_resends.get(frame_id)
            if paced is not None:
                self._paced_resends[frame_id] = (paced[0], True)
            return {"kind": "ignored", "type": kind}

        if kind in ("data", "delta"):
            return self._handle_data(frame, deferred)

        if kind == "error":
            return self._handle_error(frame, deferred, generation)

        if kind == "whisper":
            return self._handle_whisper(frame, deferred)

        if kind == "resume":
            return self._advance(frame, "resume", deferred)

        if kind == "settled":
            desc = self._advance(frame, "settled", deferred)
            if "lastMutationId" in frame:
                desc["lastMutationId"] = frame["lastMutationId"]
            return desc

        if kind == "pokeStart":
            poke_id = _frame_key(frame.get("pokeId"))
            if poke_id is None:
                return {"kind": "ignored", "type": kind}
            # Evict oldest-first at the cap. ``dict`` preserves insertion order,
            # so the first key is the oldest buffer; one that old is no longer
            # going to see its ``pokeEnd``.
            while len(self._poke_buffers) >= MAX_PENDING_POKES:
                self._poke_buffers.pop(next(iter(self._poke_buffers)))
            self._poke_buffers[poke_id] = {
                "baseCheckpoint": frame.get("baseCheckpoint"),
                "bases": {},
                "epoch": frame.get("epoch"),
                "parts": {},
                "sigs": {},
                "resets": set(),
            }
            return {"kind": "pokeStart", "pokeId": poke_id}

        if kind == "pokePart":
            poke_id = _frame_key(frame.get("pokeId"))
            shape_id = _frame_key(frame.get("shapeId"))
            rows_patch = frame.get("rowsPatch", [])
            buf = self._poke_buffers.get(poke_id)
            if buf is not None and shape_id is not None and isinstance(rows_patch, list):
                buf["parts"].setdefault(shape_id, []).extend(rows_patch)
                # A shape gets at most one part per poke, but record the flag
                # sticky (never cleared) so a server that splits a seed across
                # parts still replaces the view rather than merging into it.
                if frame.get("reset") is True:
                    buf["resets"].add(shape_id)
                # The checkpoint the server believes this view is at: the part's
                # own, else its pokeStart's. Compared at pokeEnd.
                if isinstance(frame.get("checkpointSig"), str):
                    buf["sigs"][shape_id] = frame["checkpointSig"]
                base = frame.get("baseCheckpoint")
                base = buf["baseCheckpoint"] if base is None else base
                if base is not None:
                    buf["bases"][shape_id] = base
            return {"kind": "pokePart", "pokeId": poke_id, "shapeId": shape_id}

        if kind == "pokeEnd":
            return self._handle_poke_end(frame, deferred)

        if kind == "complete":
            # NON-DESTRUCTIVE, and that is the whole point: dropping the state
            # takes it out of ``_subs``, which is the set
            # :meth:`resend_subscriptions` walks — so the query froze for the
            # life of the process, across every future reconnect, with nothing
            # reported. Fan a cancellation to the listener and mark the
            # registration un-acked instead; the next reconnect resubscribes it.
            sub = self._subs.get(_frame_key(frame.get("id")))
            if sub is not None:
                sub.acked = False
                cancelled = SubscriptionError("subscription was cancelled by the server", "SUBSCRIPTION_CANCELLED")
                deferred.extend(partial(cb, cancelled) for cb in sub.error_callbacks)
            return {"kind": "complete", "id": frame.get("id")}

        return {"kind": "ignored", "type": kind}

    def _handle_data(self, frame: dict, deferred: list) -> dict:
        sub = self._subs.get(_frame_key(frame.get("id")))
        has_data = frame.get("type") == "data"
        if has_data and sub is not None and _is_stale_seed(sub, frame):
            # The older of two seeds of one subscription (a re-sent subscribe), landing last: applied, it
            # rolls the value and the resume cursor back. It answers nothing, so a pending retry stays armed.
            return {"kind": "ignored", "type": "data"}
        try:
            value = decode_wire(frame.get("data")) if has_data else decode_wire(frame.get("delta"))
        except WireFormatError as error:
            # A malformed payload belongs on the subscription's error callback,
            # not on the socket read loop's stack. Letting it escape here ended
            # the loop — and with it every OTHER subscription on this client —
            # over one bad frame, where the reference and the Java port both
            # surface it and keep reading.
            reported = SubscriptionError(str(error), "INVALID_FRAME" if has_data else WIRE_DECODE_FAILED)
            if sub is not None:
                was_frozen = sub.poisoned
                sub.discard_run()
                if not has_data:
                    # The refused rows never reached the base, so a later delta would commit past them:
                    # freeze until a snapshot or a resubscribe, and report only when the freeze starts.
                    sub.poisoned = True
                if has_data or not was_frozen:
                    deferred.extend(partial(cb, reported) for cb in sub.error_callbacks)
            return {"kind": "error", "id": frame.get("id"), "error": reported}
        displayed = value
        if sub is not None:
            if has_data:
                # A snapshot is authoritative: it supersedes whatever change was dropped, so a replay
                # whose write then fails keeps this snapshot's base and cursor together.
                sub.poisoned = False
                sub.snapshot_owed = False
                sub.discard_run()
                paced = self._paced_resends.get(sub.id)
                if paced is not None:
                    self._paced_resends[sub.id] = (paced[0], False)
            elif sub.poisoned:
                return {"kind": "delta", "id": frame.get("id"), "value": sub.server_base, "displayed": sub.last_value, "unmerged": True}
        if not has_data and is_mutation_delta(value) and sub is not None:
            # A row change merges into the SERVER BASE, never the displayed value: the optimistic
            # layers are re-folded onto the result below, exactly as for a `data` frame.
            merged = apply_delta(sub.pending_run if sub.run_held else sub.server_base, value)
            if merged is None:
                # DIVERGENCE from the reference, which re-snapshots here: this port has no
                # resubscribe-for-snapshot path. Publishing the `{key, op, table, row}` envelope
                # would replace a real result with it, so keep the previous value and leave the
                # cursor and epoch where they were. Poison the subscription too: the run's last
                # frame carries the cursor, and applying it would move the resume position past
                # this change. Delta frames are ignored until a snapshot or a resubscribe, and
                # that resubscribe resumes from the last applied cursor, so the server replays it.
                sub.poisoned = True
                sub.discard_run()
                # Reported once, when the freeze starts: an app that stays silent shows a stale list.
                notice = SubscriptionError("row change could not be merged; subscription frozen until a snapshot or resubscribe", "delta_unmergeable")
                deferred.extend(partial(cb, notice) for cb in sub.error_callbacks)
                return {
                    "kind": "delta",
                    "id": frame.get("id"),
                    "value": sub.server_base,
                    "displayed": sub.last_value,
                    "unmerged": True,
                }
            if frame.get("more") is True:
                # Mid-run: nothing publishes, and cursor, epoch and optimistic layers wait for the last frame.
                sub.pending_run = merged
                sub.run_held = True
                return {"kind": "delta", "id": frame.get("id"), "value": sub.server_base, "displayed": sub.last_value, "held": True}
            value = displayed = merged
        if sub is not None:
            self._retries.cancel(sub.id)
            sub.discard_run()
            sub.server_base = value
            sub.holds_value = True
            # Only an integer cursor advances the tracked one. A frame that omits
            # it, or sends an explicit null, must LEAVE it where it was — the
            # tracked cursor is what a write's commit cursor is compared against,
            # so clearing it strands every pending layer.
            if isinstance(frame.get("cursor"), int) and not isinstance(frame["cursor"], bool):
                sub.server_cursor = frame["cursor"]
            if "epoch" in frame:
                sub.server_epoch = frame["epoch"]
            # Drop the overlays this frame has caught up with, then RE-FOLD the
            # rest onto the new authoritative base rather than clobbering them:
            # a still-queued write's predicted value has to survive an unrelated
            # delta on the same query.
            drop_confirmed_layers(sub, sub.server_cursor)
            displayed = fold_optimistic(sub.server_base, sub.optimistic_layers)
            sub.last_value = displayed
            deferred.extend(partial(cb, displayed) for cb in sub.callbacks)
        # ``value`` is the authoritative server value and ``displayed`` is what a
        # subscriber saw; they differ only while an optimistic layer is pending.
        desc = {"kind": "data" if has_data else "delta", "id": frame.get("id"), "value": value, "displayed": displayed}
        if "cursor" in frame:
            desc["cursor"] = frame["cursor"]
        if "epoch" in frame:
            desc["epoch"] = frame["epoch"]
        return desc

    def _handle_whisper(self, frame: dict, deferred: list) -> dict:
        topic = frame.get("topic")
        if not isinstance(topic, str) or not topic:
            return {"kind": "ignored", "type": "whisper"}
        listeners = self._whisper_listeners.get(topic)
        if not listeners:
            return {"kind": "whisper", "topic": topic}
        try:
            value = decode_wire(frame.get("data"))
        except WireFormatError:
            return {"kind": "ignored", "type": "whisper"}
        deferred.extend(partial(entry.listener, value) for entry in listeners)
        return {"kind": "whisper", "topic": topic}

    def _handle_error(self, frame: dict, deferred: list, generation: Optional[int]) -> dict:
        env = frame.get("error") or {}
        code = env.get("code") if isinstance(env, dict) else None
        if code == "TOKEN_EXPIRED":
            # The server refused the session credential, just before it closes 4001. The
            # frame belongs to the socket, not to its subscription, so it is not routed.
            deferred.extend(list(self._token_expired_listeners))
            return {"kind": "error", "id": _frame_key(frame.get("id")), "code": code}
        message = frame.get("message") or (env.get("message") if isinstance(env, dict) else None) or "subscription error"
        detail = env if isinstance(env, dict) else {}
        error = SubscriptionError(message, code, envelope_data(detail), **envelope_detail(detail))
        sub_id = _frame_key(frame.get("id"))
        sub = self._subs.get(sub_id) if sub_id is not None else None
        if sub is not None:
            deferred.extend(partial(cb, error) for cb in sub.error_callbacks)
        shape = self._shapes.get(sub_id) if sub_id is not None else None
        if shape is not None:
            deferred.extend(partial(cb, error) for cb in shape.error_callbacks)
        if (sub is not None or shape is not None) and (hint := _retry_after_ms(env)) is not None:
            # A refused subscribe is not registered on the shard. It is re-sent at the hint a bounded
            # number of times in a row; past that the refusal stays reported, as before. A late frame from
            # a detached or closed socket must not arm a retry no sender can fire.
            if not self._retries.refuse(sub_id, hint, code == "TOO_MANY_FRAMES", self._send is not None):
                return {"kind": "error", "id": sub_id, "code": code, "message": message}
            return {"kind": "error", "id": sub_id, "code": code, "message": message, "retryAfterMs": hint}
        if sub is not None or shape is not None:
            # A hint-less error is how the server ends a subscription, so a retry an earlier hint scheduled is cancelled.
            self._retries.cancel(sub_id)
        if frame.get("id") is None:
            # Each callback gets its own error, so one that edits it changes nothing another hears.
            refused = self._whisper_refused(frame.get("topic"), code, message, generation)
            deferred.extend(partial(self._deliver_whisper_refusal, entry, SubscriptionError(message, code), self._attach_generation) for entry in refused)
        return {"kind": "error", "id": sub_id, "code": code, "message": message}

    def _whisper_refused(self, topic: Any, code: Optional[str], message: str, generation: Optional[int]) -> list[_WhisperRegistration]:
        # Whisper frames carry no id. The socket's authorization cap reaches every topic, whether or
        # not the frame names one; NOT_IMPLEMENTED reaches the topic it names, and is kept for the
        # listeners that join it later. A frame from a socket a newer attach or a detach has replaced
        # reaches nobody: the listeners registered now belong to the replacement. No other id-less
        # error is a whisper verdict.
        if generation is not None and generation != self._attach_generation:
            refused = []
        elif code == "TOO_MANY_WHISPER_TOPICS":
            refused = [entry for entries in self._whisper_listeners.values() for entry in entries]
        elif code == "NOT_IMPLEMENTED" and isinstance(topic, str):
            refused = self._whisper_listeners.get(topic, [])
            if refused:
                self._whisper_refusals[topic] = (self._attach_generation, code, message)
        else:
            refused = []
        return [entry for entry in refused if entry.on_error is not None]

    def _deliver_whisper_refusal(self, registration: _WhisperRegistration, error: SubscriptionError, generation: int) -> None:
        # An earlier callback of the same frame, or another thread, may have closed this registration;
        # it hears nothing after its close. Nor once another socket replaced the one that refused: the
        # registration has joined again on the replacement.
        # Checked and counted in one hold of ``_refusal_runs``, which an unsubscribe takes after clearing
        # ``active``: no unsubscribe can return between the check and the callback.
        with self._refusal_runs:
            with self._lock:
                active = registration.active and generation == self._attach_generation
            if not active or registration.on_error is None:
                return
            registration.running += 1
        callbacks = self._refusal_callbacks
        callbacks.depth = getattr(callbacks, "depth", 0) + 1
        try:
            registration.on_error(error)
        finally:
            callbacks.depth -= 1
            with self._refusal_runs:
                registration.running -= 1
                self._refusal_runs.notify_all()

    def _advance(self, frame: dict, kind: str, deferred: list) -> dict:
        sub = self._subs.get(_frame_key(frame.get("id")))
        if sub is not None:
            sub.acked = True
            # Both end a held run. A settled that lands mid-run must not advance the cursor either:
            # the run's rows were dropped, so resuming from the settled cursor would skip them.
            held = sub.run_held
            sub.discard_run()
            if kind == "settled" and held:
                # Freezes like an unmergeable row change, silently: the settled cursor is past rows never applied.
                sub.poisoned = True
        # A poisoned subscription ignores these frames too: their cursor would move
        # the resume position past the dropped row change.
        if sub is not None and not sub.poisoned and not (kind == "settled" and held):
            self._retries.cancel(sub.id)
            if isinstance(frame.get("cursor"), int) and not isinstance(frame["cursor"], bool):
                sub.server_cursor = frame["cursor"]
            if "epoch" in frame:
                sub.server_epoch = frame["epoch"]
            # A resume/settled frame advances the cursor without a value change —
            # but a write whose result was byte-identical for this query still
            # committed at or under this cursor, so its overlay is confirmed.
            # Sweep here too, not just on data frames, or a no-visible-change
            # write leaves its prediction on screen until some unrelated write
            # happens to produce a data frame — indefinitely on a quiet query.
            if drop_confirmed_layers(sub, sub.server_cursor):
                displayed = fold_optimistic(sub.server_base, sub.optimistic_layers)
                sub.last_value = displayed
                deferred.extend(partial(cb, displayed) for cb in sub.callbacks)
        desc = {"kind": kind, "id": frame.get("id")}
        if "cursor" in frame:
            desc["cursor"] = frame["cursor"]
        return desc

    def _handle_poke_end(self, frame: dict, deferred: list) -> dict:
        poke_id = _frame_key(frame.get("pokeId"))
        buf = self._poke_buffers.pop(poke_id, None)
        touched: list[str] = []
        if buf is not None:
            for shape_id, ops in buf["parts"].items():
                shape = self._shapes.get(shape_id)
                if shape is None:
                    continue
                # Decoded WHOLE before the view is touched: a poke applies per
                # shape entirely or not at all. Clearing for a reset and then
                # raising on a bad row left the view torn — or empty — with
                # nothing reported, and the read loop's backstop swallowed it.
                # Refused, the view, checkpoint and epoch stay where they were;
                # the server's next based poke then diverges and re-seeds it. Checked
                # before the base, as the reference does: a refused poke is reported
                # and re-seeds nothing, whatever base it names.
                try:
                    decoded = [_decode_row_op(op) for op in ops]
                except WireFormatError as error:
                    reported = SubscriptionError(str(error), WIRE_DECODE_FAILED)
                    deferred.extend(partial(cb, reported) for cb in shape.error_callbacks)
                    continue
                reset = shape_id in buf["resets"]
                # A diff computed against a checkpoint this view is not at (a
                # refused or dropped poke), or on a forked epoch, cannot be
                # spliced on: drop the view, tell its callbacks, SKIP the ops and
                # re-subscribe cold so the server re-seeds it. A reset is
                # authoritative on its own. Mirrors the reference's
                # `applyPokePart`; without it the poke after a refused one
                # spliced its rows onto the stale view for good.
                base = buf["bases"].get(shape_id)
                epoch_forked = buf["epoch"] is not None and shape.server_epoch is not None and buf["epoch"] != shape.server_epoch
                base_diverged = base is not None and shape.server_cursor is not None and base != shape.server_cursor
                if not reset and (epoch_forked or base_diverged):
                    shape.rows.clear()
                    shape.server_cursor = None
                    shape.server_checkpoint_sig = None
                    shape.server_epoch = None
                    deferred.extend(partial(cb, []) for cb in shape.callbacks)
                    if self._send is not None:
                        deferred.append(partial(_send_resubscribe, self._send, build_shape_subscribe_frame(shape.id, shape.name, shape.args)))
                    touched.append(shape_id)
                    continue
                # A reset part carries the shape's COMPLETE membership, so it
                # replaces the view instead of patching it. Merging it would keep
                # every row that left the shape while this client was away: a
                # (re)seed is inserts-only, so nothing already held can ever be
                # removed by one, and the stale row renders for the life of the
                # client. Not inferable from anything else on the wire — a
                # retention re-seed keeps the epoch, and most live pokes carry no
                # baseCheckpoint either.
                if reset:
                    shape.rows.clear()
                for key, value in decoded:
                    if value is _DELETE:
                        shape.rows.pop(key, None)
                    elif value is not None:
                        shape.rows[key] = value
                # An integer only, as for a query's cursor: anything else is not
                # a checkpoint, and resending it asks the server to resume from it.
                if isinstance(frame.get("checkpoint"), int) and not isinstance(frame["checkpoint"], bool):
                    shape.server_cursor = frame["checkpoint"]
                    # The signature vouches for this checkpoint alone: a poke that carries none leaves nothing to echo.
                    shape.server_checkpoint_sig = buf["sigs"].get(shape_id)
                if "epoch" in frame:
                    shape.server_epoch = frame["epoch"]
                rows = list(shape.rows.values())
                deferred.extend(partial(cb, rows) for cb in shape.callbacks)
                touched.append(shape_id)
        return {"kind": "pokeEnd", "pokeId": poke_id, "shapes": touched}

    # --- Live WebSocket loop (optional; needs the ``websockets`` package) ---

    async def reconnect_forever(
        self,
        shard_key: Optional[str] = None,
        context: Optional[dict] = None,
        sleep: Callable[[float], Awaitable[Any]] = asyncio.sleep,
        rand: Callable[[], float] = random.random,
    ) -> None:
        """Run :meth:`connect_and_run` again whenever the socket drops, until :meth:`close` or cancellation.

        Waits :func:`replay_backoff_ms` between runs (exponential, capped at 60 s,
        jittered). The backoff resets once a socket has stayed open for
        ``SOCKET_STABLE_SECONDS``, so a healthy connection that later drops reconnects promptly. Connection
        errors are logged and retried; a missing ``websockets`` package raises
        :class:`WebsocketsMissingError`.
        """

        # The same context goes into every run's `connect` frame, so an unencodable one fails every run alike:
        # surface it here instead of retrying a connection that cannot be announced.
        _require_encodable_context(context)

        attempts = 0

        while not self._closed:
            stable = self._stable_runs

            try:
                await self.connect_and_run(shard_key, context)
            except (WebsocketsMissingError, SocketRunInProgressError):
                raise
            except Exception:
                _log.warning("lunora: socket run failed, reconnecting", exc_info=True)

            if self._closed:
                return

            attempts = 1 if self._stable_runs > stable else attempts + 1
            await self._sleep_unless_closed(sleep(replay_backoff_ms(attempts, rand) / 1000))

    async def _sleep_unless_closed(self, sleeping: Awaitable[Any]) -> None:
        """Await ``sleeping`` but return as soon as :meth:`close` runs."""

        loop = asyncio.get_running_loop()
        closed = asyncio.Event()

        def end() -> None:
            with contextlib.suppress(RuntimeError):  # the loop is already closed
                loop.call_soon_threadsafe(closed.set)

        with self._lock:
            self._close_hooks.append(end)
            if self._closed:
                end()

        slept = asyncio.ensure_future(sleeping)
        tasks = [slept, asyncio.ensure_future(closed.wait())]
        try:
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            if slept.done():
                slept.result()  # a failing injected sleep surfaces here instead of vanishing
        finally:
            for task in tasks:
                task.cancel()
            # Drain the losers so a sleeper's own cancellation cleanup has run
            # before this returns, and no task exception goes unretrieved.
            await asyncio.gather(*tasks, return_exceptions=True)
            with self._lock:
                self._close_hooks.remove(end)

    async def connect_and_run(self, shard_key: Optional[str] = None, context: Optional[dict] = None) -> None:
        """Open the live WS, announce ``connect``, resend subscriptions, and dispatch frames.

        Runs until the socket closes or :meth:`close` is called. Requires the
        ``websockets`` package. Raises ``RuntimeError`` if another run is already
        active on this client: the sender is shared, so two live runs would
        clear each other's.

        Outbound frames are written WHEN THEY ARE PRODUCED, by a writer task
        running alongside the read loop. Draining them only after each inbound
        frame — which is what this did — starves a client whose server has
        nothing to say: a ``subscribe`` issued once the socket was up sat in
        memory until something unrelated arrived, and a server with no
        subscriptions sends nothing, so it sat there forever. The quickstart
        subscribes BEFORE connecting, which is the one order that hides it
        (:meth:`resend_subscriptions` re-sends those on connect), and the
        conformance suites inject a sender and never reach this method at all.
        """

        try:
            import websockets  # type: ignore
        except ImportError as exc:  # pragma: no cover - optional dependency
            raise WebsocketsMissingError("connect_and_run requires the 'websockets' package (pip install websockets)") from exc

        loop = asyncio.get_running_loop()
        closed = asyncio.Event()

        # `close` may run on any thread; `asyncio.Event.set` is not thread-safe.
        def end() -> None:
            with contextlib.suppress(RuntimeError):  # the loop is already closed
                loop.call_soon_threadsafe(closed.set)

        with self._lock:
            if self._closed:
                return
            if self._socket_running:
                raise SocketRunInProgressError("a socket run is already active on this client; close it before starting another")
            self._socket_running = True
            self._close_hooks.append(end)

        try:
            await self._run_socket(websockets, loop, closed, shard_key, context)
        finally:
            with self._lock:
                self._socket_running = False
                self._close_hooks.remove(end)

    async def _run_socket(self, websockets: Any, loop: Any, closed: asyncio.Event, shard_key: Optional[str], context: Optional[dict]) -> None:
        # Both credentials are resolved on every open, so a reconnect re-mints the
        # ticket and re-reads the session. Only the ticket may reach the URL. The
        # generation is read first: a credential replaced while the provider is
        # awaited leaves this socket under the older generation, not the new one.
        with self._lock:
            generation = self._ws_credential_generation
        session = await self.resolve_ws_token()
        ticket = await self.resolve_ws_ticket()
        async with websockets.connect(self.ws_url_for(shard_key, ticket), max_size=MAX_WS_FRAME_BYTES) as socket:  # pragma: no cover - live I/O
            opened_at = time.monotonic()
            outbox: asyncio.Queue = asyncio.Queue()

            # One FIFO drained by one writer, so frames reach the socket in the
            # order they were produced. The hand-off has to be thread-safe:
            # `subscribe`, `unsubscribe` and `subscribe_shape` are plain
            # synchronous methods a consumer calls from its own thread — that is
            # why this client's lock is a `threading.Lock` — and
            # `asyncio.Queue.put_nowait` off the loop is not safe.
            # `call_soon_threadsafe` is, and it preserves call order.
            def send(frame: dict) -> None:
                loop.call_soon_threadsafe(outbox.put_nowait, frame)

            async def write_outbound() -> None:
                while True:
                    await socket.send(json.dumps(await outbox.get()))

            # One timer per paced re-subscribe deadline, so a frame the server never answers
            # frees its slot without waiting for another frame to arrive. The handles are kept so
            # the timers die with this socket: left running, one would arm more for the next
            # socket's slots. Only PENDING timers are held: a socket lives through any number of
            # retry hints and paced resends, and a handle for each timer it ever armed grew with them.
            watchdogs: set = set()
            watchdog_handles: set = set()
            watchdogs_alive = {"value": True}

            def arm(delay: float, callback: Callable[[], None]) -> None:
                def fire() -> None:
                    watchdog_handles.discard(handle)
                    callback()

                handle = (self._call_later or loop.call_later)(delay, fire)
                watchdog_handles.add(handle)

            def resubscribe_timed_out(deadline: float) -> None:
                if not watchdogs_alive["value"]:
                    return
                self.retry_due_subscriptions(deadline)
                arm_resubscribe_watchdogs()

            def arm_resubscribe_watchdogs() -> None:
                with self._lock:
                    deadlines = [deadline for deadline in self._resubscribe_slots.values() if deadline not in watchdogs]
                for deadline in deadlines:
                    watchdogs.add(deadline)
                    arm(max(0.0, deadline - time.monotonic()), partial(resubscribe_timed_out, deadline))

            def retry_hint_due(deadline: float) -> None:
                if watchdogs_alive["value"]:
                    self.retry_due_subscriptions(deadline)

            def stop_resubscribe_watchdogs() -> None:
                watchdogs_alive["value"] = False
                for handle in watchdog_handles:
                    handle.cancel()

            async def read_inbound() -> None:
                async for raw in socket:
                    if raw == "lunora-pong":
                        continue
                    try:
                        frame = json.loads(raw)
                    except (ValueError, TypeError, RecursionError):
                        # RecursionError: CPython's parser raises it on a deeply
                        # nested frame; that is a malformed frame, not a reason
                        # to end the read loop.
                        continue
                    # `_handle_data` already routes a codec rejection to the
                    # subscription that owns it. This is the backstop for
                    # everything else — a frame shape no branch expects, or a
                    # user callback that raises — because an exception out of
                    # here terminates the read loop and silently stops every
                    # subscription on the client.
                    try:
                        descriptor = self._handle_frame(frame, attach_generation)
                    except Exception:
                        _log.exception("lunora: frame handler raised")
                        continue
                    arm_resubscribe_watchdogs()
                    hint = descriptor.get("retryAfterMs")
                    # Arm for the deadline the error recorded before its callbacks ran, so a slow
                    # callback does not add its own duration to the server's hint.
                    armed = self._retries.deadlines.get(descriptor.get("id")) if hint is not None else None
                    if armed is not None:
                        # Pass the deadline this timer stands for: a loop may run a handle up to its
                        # clock resolution early, and re-reading the clock then would find nothing
                        # due and lose the retry. A later frame that replaced or cancelled the
                        # deadline still makes this a no-op.
                        delay = max(0.0, armed - time.monotonic())
                        # Kept with the watchdogs so it dies with this socket: left running, it would
                        # free the next socket's pacing slots early.
                        arm(delay, partial(retry_hint_due, armed))

            # A new token re-flushes this shard (see `auth_token`). Scheduled on
            # the loop, since the setter may run on any thread.
            # The tasks are held until they finish: the loop keeps only a weak
            # reference, so an unheld task can be collected mid-flush.
            flushes: set = set()

            def finished(task: asyncio.Task) -> None:
                flushes.discard(task)
                if not task.cancelled() and task.exception() is not None:
                    _log.warning("lunora: a background offline flush failed", exc_info=task.exception())

            # A transient refusal the server ANSWERED leaves the socket up, so
            # nothing reconnects to flush again: re-flush after the server's
            # hint, or a bounded, jittered backoff when it sent none
            # (protocol/README.md 4.3). One timer per socket; progress resets the
            # backoff, and the timer dies with the socket: `alive` goes false when
            # this run ends, so a flush still in flight then arms nothing.
            retry: dict = {"alive": True, "attempts": 0, "timer": None}

            def schedule_retry(report: FlushReport) -> None:
                if not retry["alive"] or self._closed:
                    return

                # A flush that met the rate-limit window drained nothing and
                # reports what is left of it: wait that out too, or a timer that
                # fires a hair early would park the write after all.
                waited = report.retry_after_ms is not None and not (report.committed or report.rejected or report.requeued)

                if not report._answered and not waited:
                    if report.committed or report.rejected:
                        retry["attempts"] = 0
                    return

                if report._answered:
                    retry["attempts"] += 1
                delay_ms = report.retry_after_ms or replay_backoff_ms(retry["attempts"])
                if retry["timer"] is not None:
                    retry["timer"].cancel()
                retry["timer"] = (self._call_later or loop.call_later)(delay_ms / 1000, start_flush)

            async def flush_and_schedule() -> None:
                schedule_retry(await self.flush_offline_queue(shard_key))

            def start_flush() -> None:
                retry["timer"] = None
                if not retry["alive"]:
                    return
                task = loop.create_task(flush_and_schedule())
                flushes.add(task)
                task.add_done_callback(finished)

            def refreshed() -> None:
                with contextlib.suppress(RuntimeError):  # the loop is already closed
                    loop.call_soon_threadsafe(start_flush)

            attach_generation = self._attach(send, context, session, generation)
            try:
                self.resend_subscriptions()
            except BaseException:
                # The reader and writer tasks do not exist yet, so only the sender needs undoing.
                stop_resubscribe_watchdogs()
                self.detach_socket()
                raise
            arm_resubscribe_watchdogs()

            writer = loop.create_task(write_outbound())
            reader = loop.create_task(read_inbound())
            closer = loop.create_task(closed.wait())

            with self._lock:
                self._token_listeners.append(refreshed)

            code: Optional[int] = None
            reason: Optional[str] = None
            try:
                # The socket is back, so the backlog replays now — among itself in
                # submission order. It is NOT ordered against concurrent writes:
                # `attach_socket` above has already cleared the queue-it decision,
                # so a `submit` racing this flush goes straight over HTTP and can
                # land ahead of the backlog still replaying. The reference client
                # has the same window; closing it needs a flushing flag in the
                # queue-it decision, which is a protocol change, not a port fix.
                schedule_retry(await self.flush_offline_queue(shard_key))

                # `closer` finishing is `close()`: return, and let the `async
                # with` close the socket, rather than run on for a dead client.
                done, _ = await asyncio.wait({reader, writer, closer}, return_when=asyncio.FIRST_COMPLETED)

                # Re-raise whichever finished first. A `socket.send` that fails
                # has LOST that frame, so it must not leave a dead writer behind
                # a read loop still running as though the client were connected:
                # the caller sees the failure, reconnects, and
                # `resend_subscriptions` puts the subscriptions back.
                for task in done:
                    task.result()
            except Exception as failure:
                # A server close surfaces as the websockets `ConnectionClosed`, which
                # carries the close frame as `rcvd` (None when no frame arrived). Read it
                # here so detach_socket can classify it; the failure itself still propagates.
                rcvd = getattr(failure, "rcvd", None)
                if rcvd is not None:
                    code, reason = rcvd.code, rcvd.reason
                raise
            finally:
                with self._lock:
                    self._token_listeners.remove(refreshed)
                retry["alive"] = False
                if retry["timer"] is not None:
                    retry["timer"].cancel()
                stop_resubscribe_watchdogs()
                # A background flush still waiting on its post is ended with the
                # socket; its drained writes go back on the queue for the
                # reconnect, or are settled if the client closed.
                for task in list(flushes):
                    task.cancel()
                await asyncio.gather(*flushes, return_exceptions=True)
                # Writes submitted after this point queue instead of failing, and
                # the writer never outlives the socket it writes to.
                self.detach_socket(code, reason)
                if time.monotonic() - opened_at >= SOCKET_STABLE_SECONDS:
                    self._stable_runs += 1
                for task in (reader, writer, closer):
                    task.cancel()
                await asyncio.gather(reader, writer, closer, return_exceptions=True)


def _percent(value: str) -> str:
    from urllib.parse import quote

    return quote(value, safe="")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Refuse to follow a redirect, so the bearer token is never replayed.

    CPython's default handler copies EVERY request header except ``content-*``
    onto the redirected request — ``authorization: Bearer ...`` included — and
    sends it to whatever host the ``Location`` names. The reference client's
    ``fetch`` drops ``Authorization`` on a cross-origin redirect per the Fetch
    standard, so a WAF challenge page, a misconfigured proxy or an open
    redirect on the real endpoint would harvest the caller's token here and
    nowhere else. An RPC POST has no legitimate 3xx: 301/302/303 also turn the
    POST into a GET, which would drop the call's own body. Refuse, and let the
    status surface as the non-2xx it is.
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ARG002
        return None


#: Module-level so the handler chain is built once; it holds no per-call state.
_NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirect)


#: The opener's request preprocessing, run on a pooled request so it carries exactly the headers
#: ``urlopen`` sends (``Host``, the opener's ``User-Agent``, the form ``Content-Type`` it defaults
#: to) but ``Connection: close``. Parented, not added: the opener's own handler chain is unchanged.
_HTTP_HANDLER = urllib.request.HTTPHandler()
_HTTP_HANDLER.add_parent(_NO_REDIRECT_OPENER)

#: Read when the opener's ``ProxyHandler`` read it, at import. A request it would send through a
#: proxy still goes through it, connection and all (see :func:`_urlopen_post`).
_PROXIES = urllib.request.getproxies()

#: The idempotency key the shard deduplicates writes on, spelled as the request sends it.
_REPLAY_KEY_HEADER = "X-Lunora-Mutation-Id"


def _dropped(connection: http.client.HTTPConnection) -> bool:
    """True when an idle connection is readable: no request is pending on it, so that is the
    server's close (or bytes nobody asked for), and the next request would be written into it."""

    sock = connection.sock
    if sock is None:
        return True
    # `poll` where there is one: `select` refuses a descriptor past FD_SETSIZE on POSIX.
    if hasattr(select, "poll"):
        poller = select.poll()
        poller.register(sock, select.POLLIN)
        return bool(poller.poll(0))
    return bool(select.select([sock], [], [], 0)[0])


class _Parked:
    """One worker thread's idle connection. Only that thread's ``threading.local`` holds it, so it
    is closed when the thread ends."""

    __slots__ = ("__weakref__", "connection", "key")

    def __init__(self) -> None:
        self.connection: Optional[http.client.HTTPConnection] = None
        self.key: Optional[tuple[str, str]] = None

    def __del__(self) -> None:
        if self.connection is not None:
            self.connection.close()


class _HttpPool:
    """The default poster, reusing a kept-alive connection instead of opening one per call.

    ``run_in_executor`` calls the poster from the loop's worker threads, and each thread keeps the
    connection of its last call between calls, so no two requests share a socket and at most one
    idle connection exists per worker. It is closed when its thread ends or by :meth:`close`.

    A reused connection can turn out stale: the server closed it while idle, or closes it as the
    request arrives. A readable idle connection is discarded before anything is written. A request
    that failed on a reused connection is sent once more on a fresh one only when running it twice
    is harmless: when the write itself failed, since a POST whose body never fully left cannot have
    run; or, for a failure while waiting for the reply, when it is a query (``read_only``, which
    only :meth:`LunoraClient.query` passes) or carries the idempotency key the shard deduplicates
    on, so a replayed write that did commit is answered from its recorded result, never run again.
    An action, or a mutation sent with no id, raises as it would on a fresh connection: either may
    have run. A timeout is never retried.
    """

    def __init__(self, timeout: float) -> None:
        self._timeout = timeout
        self._local = threading.local()
        self._lock = threading.Lock()
        self._parked: weakref.WeakSet = weakref.WeakSet()
        self._closed = False

    def post(self, url: str, headers: dict, body: bytes, read_only: bool = False) -> tuple[int, Any]:
        """``(status, parsed body)``, as :func:`_urlopen_post` returns it. A redirect is returned as its
        status, never followed. ``read_only`` says the call is a query, which may run twice."""

        request = urllib.request.Request(url, data=body, headers=headers, method="POST")
        if request.type not in ("http", "https") or (request.type in _PROXIES and not (request.host and urllib.request.proxy_bypass(request.host))):
            return _urlopen_post(request, self._timeout)

        _HTTP_HANDLER.do_request_(request)
        sent = dict(request.unredirected_hdrs)
        sent.update(request.headers)
        sent = {name.title(): value for name, value in sent.items()}
        key = (request.type, request.host)
        idle = self._take(key)
        while True:
            # A second pass is the one retry, and always on a fresh connection.
            reused = idle is not None
            if idle is not None:
                connection = idle
            else:
                factory = http.client.HTTPSConnection if request.type == "https" else http.client.HTTPConnection
                connection = factory(request.host, timeout=self._timeout)
            idle = None
            try:
                try:
                    connection.request("POST", request.selector, request.data, sent)
                except OSError as failure:
                    if reused and isinstance(failure, ConnectionError):
                        connection.close()
                        continue
                    # What `urlopen` raises for a refused connect, a connect timeout or a failed write.
                    raise urllib.error.URLError(failure) from failure
                try:
                    response = connection.getresponse()
                except ConnectionError:
                    if reused and (read_only or _REPLAY_KEY_HEADER in sent):
                        connection.close()
                        continue
                    raise
                try:
                    raw = _read_reply(response)
                except OSError:
                    # A refused redirect or a proxy's challenge page often closes the socket with no
                    # body, and resets a POST whose body it never read. The STATUS is what the
                    # caller needs; a failed body read must not replace it with a socket error.
                    if 200 <= response.status < 300:
                        raise
                    raw = b""
                    connection.close()
            except BaseException:
                connection.close()
                raise
            break

        # A response not yet closed has body bytes left unread on the socket.
        if response.will_close or connection.sock is None or not response.isclosed():
            connection.close()
        else:
            self._park(key, connection)
        return _parse_reply(response.status, raw.decode("utf-8", errors="replace"))

    def close(self) -> None:
        """Close every idle connection. A call still in flight closes its own when it returns."""

        with self._lock:
            self._closed = True
            idle = [parked.connection for parked in self._parked]
            for parked in self._parked:
                parked.connection = None
        for connection in idle:
            if connection is not None:
                connection.close()

    def _take(self, key: tuple[str, str]) -> Optional[http.client.HTTPConnection]:
        with self._lock:
            parked = getattr(self._local, "parked", None)
            if parked is None or parked.connection is None:
                return None
            connection = parked.connection
            parked.connection = None
            same = parked.key == key
        if same and not _dropped(connection):
            return connection
        connection.close()
        return None

    def _park(self, key: tuple[str, str], connection: http.client.HTTPConnection) -> None:
        with self._lock:
            if not self._closed:
                parked = getattr(self._local, "parked", None)
                if parked is None:
                    parked = self._local.parked = _Parked()
                    self._parked.add(parked)
                previous, parked.connection, parked.key = parked.connection, connection, key
            else:
                previous = connection
        if previous is not None:
            previous.close()


def _urllib_post(url: str, headers: dict, body: bytes, timeout: float = DEFAULT_HTTP_TIMEOUT) -> tuple[int, Any]:
    """One call over a connection of its own, closed before it returns: the default poster without reuse."""

    pool = _HttpPool(timeout)
    try:
        return pool.post(url, headers, body)
    finally:
        pool.close()


def _read_reply(response: Any) -> bytes:
    """The reply body, read no further than ``MAX_WS_FRAME_BYTES``: the bound the socket puts on one
    inbound message, so an HTTP reply cannot make the client buffer and parse more than a frame could.

    Past the bound, a 2xx raises ``REPLY_TOO_LARGE``: the call ran, so reporting it as a reply with
    no body would make it transient and replay a committed write into the same reply forever. Any
    other status is read as an empty body, which nothing reached a function to write.

    In steps, because one ``read(amt)`` of the whole bound allocates all of it up front for a reply
    delimited by the connection closing, however short that reply is.
    """

    chunks: list[bytes] = []
    size = 0
    while size <= MAX_WS_FRAME_BYTES:
        chunk = response.read(min(_READ_STEP, MAX_WS_FRAME_BYTES + 1 - size))
        if not chunk:
            # `read(amt)` ends a body cut short of its Content-Length quietly, where `read()` raised.
            if getattr(response, "length", None):
                raise http.client.IncompleteRead(b"".join(chunks), response.length)
            return b"".join(chunks)
        chunks.append(chunk)
        size += len(chunk)
    if 200 <= response.status < 300:
        raise LunoraError(REPLY_TOO_LARGE, f"the reply is longer than {MAX_WS_FRAME_BYTES} bytes")
    return b""


def _parse_reply(status: int, raw: str) -> tuple[int, Any]:
    """``(status, parsed body)`` for a reply read in full.

    A 2xx body is whatever the JSON parses to — ``parse_rpc_response`` reads only a ``dict`` — or
    ``None`` when it is not JSON at all. A 2xx HTML page (a captive portal, a misrouted edge) raised
    ``JSONDecodeError`` out of here, past every handler written for this SDK's errors. The other
    failures ``json.loads`` raises count as not JSON too: ``RecursionError`` on a deeply nested
    body, ``ValueError`` on an integer past the interpreter's digit limit.

    Any other status keeps its JSON error envelope, or gets ``{}``: an HTML error page from a proxy,
    or a refused redirect's empty body. Reported as the status with NO envelope, never a synthesized
    one: `parse_rpc_response` raises an envelope-less non-2xx as `transient=True` precisely because
    nothing reached the shard, and a manufactured `INTERNAL` verdict is in neither of `submit`'s
    replayable code sets — it settles a queued durable write terminally against a body no Lunora
    function wrote.
    """

    if 200 <= status < 300:
        try:
            return status, json.loads(raw)
        except (ValueError, TypeError, RecursionError):
            return status, None
    try:
        return status, json.loads(raw) if raw else {}
    except (ValueError, TypeError, RecursionError):
        return status, {}


def _urlopen_post(request: urllib.request.Request, timeout: float) -> tuple[int, Any]:
    """:meth:`_HttpPool.post` for a request the opener sends through a proxy, which keeps its own
    connection handling. A timeout raises `socket.timeout` (`TimeoutError` from 3.10+), which is not
    an `HTTPError` and so is left to propagate — it is not a server response and must not be
    dressed up as one."""

    try:
        with _NO_REDIRECT_OPENER.open(request, timeout=timeout) as response:
            return _parse_reply(response.status, _read_reply(response).decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as exc:  # error envelopes still carry a JSON body
        try:
            raw = _read_reply(exc).decode("utf-8", errors="replace")
        except OSError:
            # As in `_HttpPool.post`: a failed body read must not replace the status.
            raw = ""
        finally:
            exc.close()
        return _parse_reply(exc.code, raw)
