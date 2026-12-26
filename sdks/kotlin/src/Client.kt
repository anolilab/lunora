package dev.lunora

import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/** The single endpoint every query/mutation/action posts to. */
const val RPC_PATH: String = "/_lunora/rpc"

/**
 * Where a flush of two or more queued writes goes: one hop carrying independent
 * calls.
 */
const val RPC_BATCH_PATH: String = "/_lunora/rpc-batch"

/** The live-subscription endpoint. */
const val WS_PATH: String = "/_lunora/ws"

/**
 * How many un-applied poke buffers to retain before evicting the oldest. A
 * buffer is only released at its `pokeEnd`; a socket that drops mid-poke never
 * sends one, so without a bound the abandoned buffers accumulate for the life of
 * the client — one per reconnect, and unbounded against a peer that opens pokes
 * it never closes. Concurrent in-flight pokes number in the low single digits,
 * so this is far above any legitimate working set.
 */
const val MAX_PENDING_POKES: Int = 64

/**
 * How many re-sent `subscribe` frames a reconnect keeps unanswered at once before it waits for a
 * reply. Each one runs its query server-side to build a snapshot, and most land on the one
 * default-shard Durable Object, so an unpaced burst can knock it over (RESUBSCRIBE_CONCURRENCY in
 * packages/client/src/client-tuning.ts, issue #796).
 */
const val RESUBSCRIBE_CONCURRENCY: Int = 3

/**
 * How long an unanswered re-subscribe holds its slot before the next one goes out without it. A
 * slot no reply ever frees would stop every queued re-subscribe until the next reconnect, which is
 * worse than the burst the pacing avoids.
 */
const val RESUBSCRIBE_ACK_TIMEOUT_NANOS: Long = 10_000_000_000L

/**
 * How many times in a row a subscribe refused for sending frames too fast is re-sent at the
 * server's hint before the refusal stays reported and nothing more is sent. Any answer to the id
 * restarts the count.
 */
const val MAX_RATE_LIMIT_RETRIES: Int = 5

/** The close code the server sends when the session credential has expired (protocol §5.2). */
private const val CLOSE_TOKEN_EXPIRED: Int = 4001

/** The close code for a refused credential (protocol §6). */
private const val CLOSE_REFUSED: Int = 4003

/** The 4003 reason that marks a socket which never sent `connect`: it refused no credential. */
private const val CONNECT_DEADLINE_REASON: String = "connect deadline"

/**
 * Which RPC method a call dispatches to. Generated code emits these entries
 * rather than raw strings, so a typo in a target template is a compile error
 * instead of a read silently sent over the write path.
 */
enum class Verb { QUERY, MUTATION, ACTION }

/**
 * The code a call fails with when the server's reply was a SUCCESS whose `result`
 * does not decode. The write behind it committed: a queued write settles
 * `COMMITTED` carrying this error, and is never replayed.
 */
const val WIRE_DECODE_FAILED: String = "WIRE_DECODE_FAILED"

/**
 * The one owner of the re-subscribes a retry hint asked for: the `System.nanoTime()` deadline of
 * each, per query or shape id, and how many `TOO_MANY_FRAMES` refusals in a row were answered by a
 * re-send, which bounds them. The two end together ([cancel]), so no caller clears one and forgets
 * the other. Only a deadline that fires keeps its count, because the refusal it re-sends has not
 * been answered yet. The client's lock guards both.
 */
private class RetryBook {
    val deadlines = HashMap<String, Long>()
    private val refusals = HashMap<String, Int>()

    /** The id was answered, unsubscribed or is sent anew. */
    fun cancel(id: String) {
        deadlines.remove(id)
        refusals.remove(id)
    }

    /** The socket changed or the client closed. */
    fun clear() {
        deadlines.clear()
        refusals.clear()
    }

    /**
     * Records a refusal carrying a hint. A rate limit's retries used up leave the refusal reported
     * and drop any pending retry. [armable] is false when no sender is attached, so a late frame
     * from a detached socket arms nothing.
     */
    fun refuse(id: String, delayNanos: Long, rateLimited: Boolean, armable: Boolean) {
        if (rateLimited && refusals.merge(id, 1, Int::plus)!! > MAX_RATE_LIMIT_RETRIES) {
            deadlines.remove(id)
            return
        }

        if (armable) deadlines[id] = System.nanoTime() + delayNanos
    }

    /** Puts back a retry taken but not sent; a newer hint recorded meanwhile wins. */
    fun restore(id: String, deadline: Long) {
        deadlines.putIfAbsent(id, deadline)
    }

    /** Removes and returns the ids due at [nowNanos], keeping their counts. */
    fun takeDue(nowNanos: Long): List<String> {
        val due = deadlines.filterValues { it - nowNanos <= 0 }.keys.toList()

        deadlines.keys.removeAll(due.toSet())

        return due
    }
}

/**
 * A coded error from an RPC error envelope.
 *
 * [transient] says the call never reached a verdict: a reply carrying NO envelope
 * at all — an edge error page, a WAF block, a proxy, a body that is not a JSON
 * object — whatever its status (a 413 excepted: that is `PAYLOAD_TOO_LARGE`, a
 * verdict on the request). It is set where the reply is still in scope, because
 * [code] alone cannot tell a `BAD_REQUEST` the function returned from the
 * `INTERNAL` this client synthesises for a body that never came from one. A CODED
 * envelope never sets it: its code is the whole classification, whatever the
 * status, so a coded 5xx is the server's verdict on the single-call path exactly
 * as it is on the batch path.
 */
class ApiException(
    val code: String,
    message: String,
    val data: WireValue? = null,
    val transient: Boolean = false,
    /** The server's advice for a reader, each null when the envelope carried none or one of the wrong type. */
    val hint: String? = null,
    val why: String? = null,
    val docsUrl: String? = null,
) : RuntimeException(message)

/**
 * A subscription-scoped error the server pushed. [data] is the wire-decoded `data` of the frame; [hint],
 * [why] and [docsUrl] are as on [ApiException].
 */
data class SubscriptionError(
    val code: String?,
    val message: String,
    val data: WireValue? = null,
    val hint: String? = null,
    val why: String? = null,
    val docsUrl: String? = null,
)

/**
 * A hint sent as a list of lines is one string, the lines joined by a newline; anything else that is not a
 * string is absent. Advice for a reader: a malformed one must not hide the code.
 */
internal fun errorHint(envelope: Map<*, *>): String? = when (val hint = envelope["hint"]) {
    is String -> hint
    is List<*> -> if (hint.all { it is String }) hint.joinToString("\n") else null
    else -> null
}

/** An error envelope's `data`, or null when the codec refuses it: the code is still the server's verdict. */
internal fun errorData(envelope: Map<*, *>): WireValue? = try {
    envelope["data"]?.let { Wire.decode(it) }
} catch (error: WireFormatException) {
    null
}

/** One HTTP response: the status matters, see [Client.parseRpcResponse]. */
data class HttpResponse(val status: Int, val body: String)

/**
 * Applies one frame read from the socket [Client.attachSocket] returned it for, as
 * [Client.handleFrame] does, and ignores it once that socket is detached or replaced.
 */
typealias FrameHandler = (String) -> String?

/**
 * A Lunora deployment client.
 *
 * The HTTP poster and the socket frame sender are injected rather than assumed,
 * so the conformance suite runs with no network and a consumer keeps its own
 * HTTP stack, timeouts and WebSocket library instead of inheriting ours.
 */
class Client(
    private val baseUrl: String,
    private val post: ((String, Map<String, String>, ByteArray) -> HttpResponse)? = null,
    authToken: String? = null,
    /**
     * Identifies this client to the shard. It rides every write that carries an
     * idempotency key, because an anonymous caller has no server-minted user id to
     * namespace its de-duplication rows by.
     *
     * Minted PER INSTANCE, from the same generator that mints mutation ids. A
     * per-language constant would put every anonymous client in a process — and in
     * a fleet — into one namespace, so two unauthenticated callers passing the same
     * [SubmitOptions.mutationId] would collide on `(anon:<clientId>, <mutationId>)`
     * and the second write would short-circuit to the first one's cached result
     * without ever running.
     *
     * Pin a stable per-device value when the offline queue is DURABLE: a replayed
     * write namespaces under the id that ISSUED it (persisted on the record), and a
     * consumer that also wants pre-restart and post-restart writes to share one
     * namespace has to supply that continuity itself.
     */
    @Volatile var clientId: String = "client-${randomId()}",
    identity: String? = null,
) {
    /**
     * An opaque, stable, NON-SECRET stamp for whoever is signed in — a user id,
     * not a bearer token. It is persisted alongside every queued write and
     * re-checked before that write replays, so a restart cannot push one user's
     * queued writes as another. It is set before [authToken]: a token set with no
     * identity is refused, and an identity is not cleared while a token is set.
     * Any string is accepted.
     *
     * Changing it FROM a set value to a different one — a sign-out, or another
     * user signing in — evicts the previous session: every query and shape
     * subscription drops its resume cursor and epoch, so the next resubscribe is a
     * cold one, and every shape view is emptied and its callback told so (`[]`).
     * Those cursors were the previous identity's position in the changelog and
     * those rows were what IT could see; resuming from them asks the server for a
     * diff against a view the new identity never held. A first sign-in (from
     * null) and re-asserting the same identity evict nothing.
     *
     * @throws IllegalStateException clearing it while [authToken] is set: call
     * `authToken = null` first. The identity is left unchanged.
     */
    @Volatile
    var identity: String? = identity
        set(value) {
            val cleared = synchronized(lock) {
                if (value == null && authToken != null) {
                    throw IllegalStateException("the identity cannot be cleared while a token is set: set authToken = null first")
                }

                val previous = field

                field = value

                if (previous == null || previous == value) return

                evictPreviousIdentitySession()
            }

            for (run in cleared) run()
        }

    /**
     * Supplies the session credential, read on every socket open and sent as
     * `connect.token`. It never enters the socket URL. Null sends none.
     *
     * Assigning it starts a new credential generation, which re-arms the one 4003
     * refusal report [onTokenExpired] makes per generation. A provider that reads a
     * mutable token needs a fresh assignment to re-arm it.
     */
    @Volatile
    var wsToken: (() -> String?)? = null
        set(value) {
            synchronized(lock) {
                field = value
                credentialGeneration++
            }
        }

    /**
     * Supplies the ephemeral admin ticket, read on every [wsUrl] call and sent as
     * the `?token=` query parameter. Null sends none.
     */
    @Volatile
    var wsTicket: (() -> String?)? = null

    /**
     * The bearer token every RPC carries; the next call picks up a new one.
     *
     * A token names the user it belongs to, so it is refused unless [identity] is
     * set first: an [IllegalStateException] is thrown and the token is not set.
     * Null clears it. Setting a token is a refresh, not a change of user, so it
     * evicts nothing and flushes nothing: the app calls [flushOfflineQueue] after
     * a refresh, as on a reconnect.
     *
     * @throws IllegalStateException a non-null token while [identity] is unset.
     */
    @Volatile
    var authToken: String? = authToken
        set(value) {
            synchronized(lock) {
                if (value != null && identity == null) {
                    throw IllegalStateException("a token needs its identity: set identity before authToken")
                }

                field = value
            }
        }

    init {
        if (authToken != null && identity == null) {
            throw IllegalStateException("a token needs its identity: pass identity alongside authToken")
        }
    }

    /**
     * Who a write queued now belongs to; call with [lock] held: [identity] when
     * set, else [Identity.SignedOut] — the reference's `identityFingerprint`. A
     * token is never the identity.
     */
    internal fun effectiveIdentity(): Identity = identity?.let { Identity.Of(it) } ?: Identity.SignedOut

    /**
     * Guards every field below, and the `cursor`/`epoch`/row state hanging off
     * [Subscription] and [Shape].
     *
     * Two threads normally drive this client: a socket reader calling
     * [handleFrame] and the app thread calling [subscribe]. A [LinkedHashMap]
     * resized from both corrupts silently — its Go equivalent is what made this
     * visible, because Go answers the same race with an unrecoverable fatal error
     * rather than a wrong answer.
     *
     * Frames and user callbacks are dispatched OUTSIDE the lock: a sender writes a
     * socket the consumer owns, and holding the lock across a callback would let
     * one slow consumer stall the socket reader.
     *
     * `internal` rather than private, along with the state below it, because the
     * write path lives in `Submit.kt` as extension functions and must take the same
     * monitor — a second lock over one logical operation is how a deadlock gets
     * built. Nothing outside this module sees them.
     */
    internal val lock = Any()

    /**
     * Per thread, the frames a sender handed [handleFrame] from inside a write made holding [lock], applied by
     * [applyHeldFrames] once the thread releases it.
     */
    private val heldFrames = ThreadLocal.withInitial { ArrayDeque<() -> Unit>() }

    internal var send: ((Map<String, Any?>) -> Unit)? = null

    /** Bumped by every attach and detach, so an attach whose connect is still going out can tell it was superseded. */
    private var attachGeneration = 0L
    internal val subscriptions = LinkedHashMap<String, Subscription>()

    /** The re-subscribes a retry hint asked for, per query or shape id. Guarded by [lock]. */
    private val retries = RetryBook()

    /**
     * Query subscription ids a reconnect has yet to re-send, in subscribe order, and the ones it has
     * sent and not yet heard back about, each with the `System.nanoTime()` deadline after which it
     * stops holding a slot. See [resendSubscriptions]. Guarded by [lock].
     */
    private val resubscribeQueue = ArrayDeque<String>()
    private val resubscribeSlots = LinkedHashMap<String, Long>()

    /**
     * Marks a [pumpResubscribes] call draining the queue onto the socket of attach generation
     * [resubscribePumpGeneration]. Guarded by [lock].
     */
    private var resubscribePumping = false
    private var resubscribePumpGeneration = 0L
    private val shapes = LinkedHashMap<String, Shape>()
    private val pokes = LinkedHashMap<String, PokeBuffer>()

    /** The open [Watch]s, so [close] can end them. */
    private val streams = mutableSetOf<Watch>()
    private var nextId = 0
    private var nextShapeId = 0

    internal class Subscription(
        val functionPath: String,
        val args: WireValue,
        val shardKey: String?,
        val onData: ((WireValue) -> Unit)?,
        val onError: ((SubscriptionError) -> Unit)?,
    ) {
        var cursor: Any? = null
        var epoch: Any? = null

        /**
         * Set when a row change could not be merged into the held base. Later deltas are then
         * ignored, cursor included, so the resume position stays before the dropped change.
         * Cleared by a `data` frame (a snapshot) or by a resubscribe, whose replay re-applies it.
         */
        var poisoned: Boolean = false

        /**
         * The payload of a run of `more: true` deltas, merged but not yet committed. Frames of a run
         * merge onto this rather than onto the base, and cursor, epoch and the layers move only when
         * the run's last frame commits it, so a reconnect mid-run resumes from before the whole run.
         */
        var heldRun: WireValue? = null

        /**
         * The stable wire key of [args], computed once at subscribe time so a
         * write's optimistic targeting can compare without re-serialising every
         * subscription's args on every write.
         */
        val argsKey: String = Key.stableWireKey(args)

        /** The displayed value and its optimistic overlays. See [Optimistic]. */
        val state = Optimistic.State().also { state ->
            onData?.let { state.callbacks.add(it) }
        }
    }

    /**
     * One in-flight poke: the row ops buffered per shape, plus the shapes whose
     * part carried `reset: true`.
     *
     * The flag is tracked per SHAPE, not per poke: one poke can re-seed one shape
     * while delivering an ordinary diff to another on the same socket.
     */
    private class PokeBuffer(val epoch: Any?, val baseCheckpoint: Any?) {
        val parts = LinkedHashMap<String, MutableList<Map<String, Any?>>>()

        /**
         * Per shape, the checkpoint the server computed this diff against: the
         * part's own `baseCheckpoint`, else the `pokeStart`'s.
         */
        val bases = mutableMapOf<String, Any>()

        /** The server's signature over the checkpoint this poke ends at, per shape, where one was sent. */
        val sigs = mutableMapOf<String, String>()

        /**
         * Shapes whose `rowsPatch` is the shape's COMPLETE membership rather than a
         * diff, so the view has to be dropped before it is applied. A seed carries
         * inserts only, so merging one leaves every row that left the shape while
         * the socket was down on screen for the life of the client.
         */
        val resets = mutableSetOf<String>()
    }

    /**
     * [name] and [args] are KEPT, not merely used to build the first frame: a
     * reconnect has to re-send `shape_subscribe` for every live shape, and a
     * registry holding only the callbacks cannot build that frame at all.
     */
    private class Shape(val name: String, val args: WireValue?, val onRows: ((List<WireValue>) -> Unit)?, val onError: ((SubscriptionError) -> Unit)?) {
        val rows = LinkedHashMap<String, WireValue>()
        var checkpoint: Any? = null

        /** The server's signature over [checkpoint], opaque here: it is only handed back. */
        var checkpointSig: Any? = null
        var epoch: Any? = null

        /** The frame that re-opens the view from where it stands: a reconnect's resend and a retry hint's re-send both resume from the checkpoint and epoch it holds, with the signature that vouches for them. */
        fun resubscribeFrame(id: String) = buildShapeSubscribeFrame(id, name, args, checkpoint, epoch, checkpointSig)
    }

    companion object {
        /**
         * Builds the `POST /_lunora/rpc` body. [shardKey] is omitted when null —
         * and when EMPTY.
         *
         * The runtime treats an empty string as a valid NAMED shard
         * (`idFromName("")` is its own Durable Object), while this client treats
         * absent and empty as the default shard throughout — see [sameShard],
         * which is what makes a `""` write drain on a null-shard flush and target
         * a null-shard subscription. Sending the key would split those two apart
         * at the boundary: the write would land on a shard neither the overlay nor
         * the flush ever refers to.
         */
        fun buildRpcBody(functionPath: String, args: WireValue?, shardKey: String? = null): Map<String, Any?> {
            val body = LinkedHashMap<String, Any?>()

            body["args"] = Wire.encode(args ?: WireValue.Obj(emptyList()))
            body["functionPath"] = functionPath
            namedShard(shardKey)?.let { body["shardKey"] = it }

            return body
        }

        /** The shard key as the wire carries it: null for the default shard, empty included. */
        internal fun namedShard(shardKey: String?): String? = shardKey?.takeIf { it.isNotEmpty() }

        /**
         * Returns the decoded result, or throws [ApiException].
         *
         * [status] is required for correctness, not diagnostics:
         * `protocol/README.md` §4.2 says a non-2xx whose body carries no `error`
         * envelope surfaces as an INTERNAL transport error. Without it a 502
         * with body `{"message":"…"}` returns null and throws nothing — the
         * caller believes its mutation committed.
         */
        fun parseRpcResponse(body: Map<*, *>, status: Int): WireValue {
            checkRpcResponse(body, status)

            return decodeResult(body["result"])
        }

        /**
         * Throws the verdict a response carries, if any: its coded envelope, or —
         * with none — the transport error its non-2xx status stands for.
         *
         * A coded envelope is classified by its CODE alone ([isTransient]), never
         * by the status beside it: the batch path has no per-slot status to read,
         * so a status rule here made a coded 5xx a retry when a write was queued
         * alone and a verdict when it shared a flush.
         */
        internal fun checkRpcResponse(body: Map<*, *>, status: Int) {
            val envelope = body["error"]

            if (envelope is Map<*, *>) throw envelopeError(envelope, "request failed")

            if (status !in 200..299) throw envelopeless(status)
        }

        /**
         * The coded error an envelope carries — a single call's, a batch slot's or a
         * whole batch's — defaulting a missing code to `INTERNAL`.
         *
         * `data` the codec refuses is DROPPED, not thrown: the envelope is still the
         * server's verdict and its code still classifies it. Throwing the codec's
         * exception made it look like a transport failure on the single-call path
         * (re-queued at the head of the queue forever) and aborted a batch's demux.
         */
        internal fun envelopeError(envelope: Map<*, *>, fallback: String): ApiException = ApiException(
            envelope["code"] as? String ?: "INTERNAL",
            envelope["message"] as? String ?: fallback,
            errorData(envelope),
            hint = errorHint(envelope),
            why = envelope["why"] as? String,
            docsUrl = envelope["docsUrl"] as? String,
        )

        /**
         * A non-2xx reply with no envelope: nothing a Lunora function returned.
         *
         * A 413 is a verdict on the REQUEST whatever its body — an edge or proxy
         * refuses an oversized body with its own page long before the worker could
         * write the coded one — so it is `PAYLOAD_TOO_LARGE`, terminal for a lone
         * write and the split signal for a batch. Anything else reached no verdict:
         * transport, and transient.
         */
        internal fun envelopeless(status: Int): ApiException = if (status == 413) {
            ApiException(PAYLOAD_TOO_LARGE, "HTTP 413 without an error envelope")
        } else {
            ApiException("INTERNAL", "HTTP $status without an error envelope", transient = true)
        }

        /**
         * Decodes a success's `result`, failing with the SDK's own
         * [WIRE_DECODE_FAILED] rather than the codec's exception: the call
         * SUCCEEDED, and a caller — or the replay — has to be able to tell that
         * apart from a call that never reached the server.
         */
        internal fun decodeResult(raw: Any?): WireValue = try {
            Wire.decode(raw)
        } catch (error: WireFormatException) {
            throw ApiException(WIRE_DECODE_FAILED, "the call succeeded but its result could not be decoded: ${error.message}")
        }

        /**
         * The capability tokens this client announces. Only `pageDelta`: the server sends row-change
         * deltas to a client that announces it, and [RowDelta] merges them. `refreshBatch` is not
         * announced because batchStart/batchEnd frames are not handled.
         */
        val CAPABILITIES: List<String> = listOf("pageDelta")

        fun buildConnectFrame(
            clientId: String? = null,
            context: Map<String, Any?>? = null,
            token: String? = null,
            caps: List<String>? = null,
        ): Map<String, Any?> {
            val frame = LinkedHashMap<String, Any?>()

            frame["id"] = "connect"
            frame["type"] = "connect"
            clientId?.let { frame["clientId"] = it }
            context?.let { frame["context"] = it }
            token?.let { frame["token"] = it }
            caps?.let { frame["caps"] = it }

            return frame
        }

        fun buildSubscribeFrame(
            id: String,
            functionPath: String,
            args: WireValue?,
            table: String? = null,
            sinceSeq: Any? = null,
            sinceEpoch: Any? = null,
        ): Map<String, Any?> {
            val query = LinkedHashMap<String, Any?>()

            query["args"] = Wire.encode(args ?: WireValue.Obj(emptyList()))
            query["functionPath"] = functionPath
            query["table"] = table ?: functionPath
            sinceSeq?.let { query["sinceSeq"] = it }
            sinceEpoch?.let { query["sinceEpoch"] = it }

            return linkedMapOf("id" to id, "query" to query, "type" to "subscribe")
        }

        fun buildUnsubscribeFrame(id: String): Map<String, Any?> = linkedMapOf("id" to id, "type" to "unsubscribe")

        fun buildWhisperSubscribeFrame(topic: String): Map<String, Any?> = linkedMapOf("topic" to topic, "type" to "whisper_subscribe")

        fun buildWhisperUnsubscribeFrame(topic: String): Map<String, Any?> = linkedMapOf("topic" to topic, "type" to "whisper_unsubscribe")

        fun buildWhisperFrame(topic: String, data: WireValue): Map<String, Any?> =
            linkedMapOf("data" to Wire.encode(data), "topic" to topic, "type" to "whisper")

        fun buildShapeSubscribeFrame(
            id: String,
            name: String,
            args: WireValue? = null,
            sinceCheckpoint: Any? = null,
            sinceEpoch: Any? = null,
            sinceCheckpointSig: Any? = null,
        ): Map<String, Any?> {
            val shape = LinkedHashMap<String, Any?>()

            shape["name"] = name
            args?.let { shape["args"] = Wire.encode(it) }

            val frame = linkedMapOf<String, Any?>("id" to id, "shape" to shape, "type" to "shape_subscribe")

            sinceCheckpoint?.let { frame["sinceCheckpoint"] = it }
            sinceEpoch?.let { frame["sinceEpoch"] = it }
            // The server's signature over the checkpoint, echoed unchanged: it resumes only from a checkpoint it signed
            // for this connection's claims and this shape, and re-seeds for anything else.
            sinceCheckpointSig?.let { frame["sinceCheckpointSig"] = it }

            return frame
        }

        fun buildShapeUnsubscribeFrame(id: String): Map<String, Any?> = linkedMapOf("id" to id, "type" to "shape_unsubscribe")

        /**
         * The CDC cursor a write committed at, echoed on a mutation's response.
         *
         * Null when the call was a read, or when the shard has CDC off — the
         * degraded case the optimistic engine falls back to one-shot behaviour for.
         */
        fun parseCommitCursor(body: Map<*, *>): Long? = (body["commitCursor"] as? Number)?.toLong()

        /**
         * Whether a failed replay may be retried rather than dropped.
         *
         * ONE predicate for the single-call and the batch path alike. Three ways
         * in: [ApiException.transient], set only for a reply carrying no envelope
         * (a coded envelope is classified by its code alone, whatever the status);
         * a shard code; or a rate limit, which is "not now" rather than "no" and is the
         * one verdict a durable queue must never honour — the write is valid and
         * the server asked for it later, so dropping it loses data for being
         * punctual.
         *
         * A raw exception from the injected poster is the network, not the server:
         * no verdict was reached, so the write is still good. `Exception`, not
         * `RuntimeException`: a poster is a bare function type with no exception
         * discipline, and every realistic one (HttpURLConnection, OkHttp) throws
         * a checked `IOException` on the dropped connection this loop exists for.
         *
         * A codec failure is the exception to that: it carries no code but is not
         * a blip either — the same arguments will fail to encode on every attempt,
         * so treating it as transient re-queues the write at the FRONT of the FIFO
         * forever. [flushOfflineQueue] settles such writes before the replay loop;
         * this arm is what keeps one surfacing from anywhere else terminal too.
         */
        fun isTransient(error: Exception): Boolean = when (error) {
            is ApiException ->
                error.transient ||
                    error.code in TRANSIENT_ERROR_CODES ||
                    error.code in RATE_LIMIT_ERROR_CODES ||
                    error.code in AUTH_REPLAY_ERROR_CODES
            is OfflineException -> false
            is WireFormatException -> false
            else -> true
        }
    }

    /** The durable write queue backing [submit]. */
    var offlineQueue: OfflineQueue = OfflineQueue()

    internal var wasEverConnected = false
    internal var closed = false

    /**
     * The `System.nanoTime()` reading before which a flush is a no-op, set when a
     * replay came back rate-limited and the envelope named a delay. Monotonic, so
     * a wall-clock adjustment cannot strand a queue for hours.
     */
    internal var flushNotBefore = 0L
    internal val settledListeners = mutableListOf<(MutationSettled) -> Unit>()

    /** Bumped by every assignment to [wsToken]; see [detachSocket]. */
    private var credentialGeneration = 0L

    /** The generation the open socket's `connect` was sent under. */
    private var socketGeneration = 0L

    /** The generation of the last 4003 refusal reported to [onTokenExpired]; null before any. */
    private var refusedGeneration: Long? = null

    private val tokenExpiredListeners = mutableListOf<TokenExpiredListener>()

    /** Joined topics and their listeners. A topic is present while it has at least one. */
    private val whisperTopics = LinkedHashMap<String, MutableList<WhisperListener>>()

    /** Topics whose join write failed; the next listener on one of them sends the join again. Guarded by [lock]. */
    private val unjoinedTopics = mutableSetOf<String>()

    /**
     * The refusal each joined topic got, with the attach generation of the socket that gave it. A later
     * listener on the topic sends no join of its own, so it would never hear the verdict without it. Guarded
     * by [lock].
     */
    private val whisperRefusals = mutableMapOf<String, Pair<Long, SubscriptionError>>()

    /**
     * Each topic's latest join write, as an identity: replaced before every join write and dropped when one fails.
     * A held topic refusal reaches only the attempt it arrived during, since a failed join can leave listeners on
     * the same list for a retry that gets its own verdict. Guarded by [lock].
     */
    private val whisperJoinAttempts = HashMap<String, Any>()

    private class WhisperListener(val onValue: (WireValue) -> Unit, val onError: ((SubscriptionError) -> Unit)?) {
        /** Cleared when it leaves its topic, by whatever path. Guarded by [lock]. */
        var active = true

        /** Guards [refusalsRunning]. Taken inside the client's lock when a refusal is counted, never the other way round. */
        private val refusals = ReentrantLock()
        private val refusalsDone = refusals.newCondition()

        /** The refusal callbacks running for this listener, on any threads. */
        private var refusalsRunning = 0

        fun refusalStarted() = refusals.withLock { refusalsRunning++ }

        fun refusalFinished() = refusals.withLock { if (--refusalsRunning == 0) refusalsDone.signalAll() }

        /** Returns once no refusal callback is running for this listener, running [awaiting] first if one is. */
        fun awaitRefusals(awaiting: (() -> Unit)?) {
            if (refusals.withLock { refusalsRunning == 0 }) return

            awaiting?.invoke()
            refusals.withLock { while (refusalsRunning > 0) refusalsDone.awaitUninterruptibly() }
        }
    }

    /** Test seam, null otherwise: runs between a whisper refusal's `active` check and its `onError`. */
    internal var whisperRefusalChecked: (() -> Unit)? = null

    /**
     * Test seam, null otherwise: runs when a whisper leave finds a refusal callback running on its listener on
     * another thread, just before it waits for that callback.
     */
    internal var whisperLeaveAwaitingRefusal: (() -> Unit)? = null

    /**
     * How many of this client's refusal callbacks are running on the current thread, null for none. A leave made inside
     * one does not wait for refusal callbacks on other threads: two callbacks that each close the other's room would
     * wait for each other.
     */
    private val whisperRefusalDepth = ThreadLocal<Int>()

    /** One token-expiry registration: its own object, so its handle removes only it. */
    private class TokenExpiredListener(val run: () -> Unit)

    /**
     * Registers the sender for this socket and writes its `connect` frame first. Call
     * it once per socket open, before [resendSubscriptions].
     *
     * It also latches "has connected at least once", which is what the write queue
     * gates on: a write made before the FIRST connect fails fast by default, so a
     * misconfigured endpoint surfaces on the first write instead of silently
     * filling a queue that will never flush.
     *
     * It sends the `connect` frame first, carrying [wsToken] resolved now, so every
     * open and every reconnect presents the session credential before any
     * subscription. The app must not send `connect` itself. [context], when given,
     * rides that frame: the server records it for the `onConnect` hooks, so it applies
     * to every open and reconnect. Pass nothing, or `null`, when there is none.
     *
     * After `connect`, every registered whisper topic is joined again. Subscriptions
     * are not: [resendSubscriptions] sends those, and the app calls it after attaching.
     *
     * It returns the handler for the frames this socket reads. Feed it every one: once the socket
     * is detached or replaced it ignores them, so a read loop still draining the old socket cannot
     * apply a stale frame to a subscription the next socket has re-sent.
     */
    fun attachSocket(context: Map<String, Any?>? = null, sender: (Map<String, Any?>) -> Unit): FrameHandler {
        // Writes queue while the connect frame goes out, so none can reach the socket this one replaces.
        // The credential generation is read with the attach generation: a rotation racing this attach
        // must not tag the socket with a generation newer than the credential it presents.
        // The provider is read with the generation, so a rotation racing this attach cannot tag the
        // socket with a generation newer than the credential it presents.
        val (generation, credential, provider) = synchronized(lock) {
            send = null
            retries.clear()
            clearResubscribes()
            discardHeldRuns()
            // The rejoins below hear this socket's own verdicts.
            whisperRefusals.clear()
            Triple(++attachGeneration, credentialGeneration, wsToken)
        }
        val handle: FrameHandler = { raw -> handleFrame(raw, generation) }

        sender(buildConnectFrame(clientId = clientId, context = context, token = provider?.invoke(), caps = CAPABILITIES))
        // A detach or a newer attach during the send supersedes this one: installing this sender would undo it,
        // so it is not installed and its whisper joins are not sent. The joins are written under the lock, so a
        // last-listener leave cannot unsubscribe between this snapshot and its join. A join that throws leaves
        // the client offline, and the error propagates.
        try {
            synchronized(lock) {
                if (generation != attachGeneration) return handle
                send = sender
                socketGeneration = credential
                wasEverConnected = true
                try {
                    for (topic in whisperTopics.keys.toList()) {
                        // A sender that detaches or re-attaches during a write supersedes this attach.
                        if (generation != attachGeneration) return handle
                        // A sender that closed this room during an earlier rejoin has left it on this socket already.
                        if (topic !in whisperTopics) continue
                        whisperJoinAttempts[topic] = Any()
                        sender(buildWhisperSubscribeFrame(topic))
                    }
                    unjoinedTopics.clear()
                } catch (failure: Throwable) {
                    // Retired before the finally applies its held frames, so a refusal the sender handed over during
                    // this failed attach is neither delivered nor kept for a listener added while offline. A
                    // replacement a reentrant sender attached is left alone, even one that reattached this sender.
                    if (generation == attachGeneration) {
                        send = null
                        attachGeneration++
                        whisperRefusals.clear()
                    }
                    throw failure
                }
            }
        } finally {
            applyHeldFrames()
        }

        return handle
    }

    /**
     * Forgets the sender, so subsequent writes queue rather than fail. Every detach
     * leaves the client offline.
     *
     * [closeCode] and [reason] are the close frame the socket ended with, when the
     * socket library reports one; null means none. They decide whether
     * [onTokenExpired] listeners hear of it:
     *  - 4001 (token expired): always.
     *  - 4003 (refused credential): once per credential generation, and only for a
     *    socket that opened under the current one: a socket opened under a superseded
     *    credential refused a credential no longer in force. A reason of exactly
     *    "connect deadline" refuses no credential, so it notifies nothing.
     *  - anything else: nothing.
     */
    fun detachSocket(closeCode: Int? = null, reason: String? = null) {
        val expired = synchronized(lock) {
            send = null
            attachGeneration++
            retries.clear()
            clearResubscribes()
            discardHeldRuns()
            whisperRefusals.clear()

            when {
                closeCode == CLOSE_TOKEN_EXPIRED -> true
                closeCode == CLOSE_REFUSED && reason != CONNECT_DEADLINE_REASON &&
                    socketGeneration == credentialGeneration && refusedGeneration != socketGeneration -> {
                    refusedGeneration = socketGeneration

                    true
                }

                else -> false
            }
        }

        if (expired) notifyTokenExpired()
    }

    /**
     * Observes token expiry: a 4001 close, a `TOKEN_EXPIRED` error frame, or a 4003
     * refusal (see [detachSocket]). Returns an unregister.
     */
    fun onTokenExpired(listener: () -> Unit): () -> Unit {
        // Each registration is its own entry, so two registrations of one function keep separate handles.
        val entry = TokenExpiredListener(listener)

        synchronized(lock) { tokenExpiredListeners.add(entry) }

        return { synchronized(lock) { tokenExpiredListeners.remove(entry) } }
    }

    private fun notifyTokenExpired() {
        val listeners = synchronized(lock) { tokenExpiredListeners.toList() }

        for (listener in listeners) {
            try {
                listener.run()
            } catch (error: Exception) {
                // One bad observer must not stop the rest, nor the socket teardown or
                // frame handling that reported the expiry.
            }
        }
    }

    /**
     * Joins [topic] and hands each relayed `whisper` value to [listener]. The join is
     * sent now when a socket is attached and again after every reconnect. Returns the
     * leave: removing the topic's last listener sends `whisper_unsubscribe`. A denied
     * join is silent; the overload taking `onError` hears the refusals the shard reports.
     */
    fun whisperSubscribe(topic: String, listener: (WireValue) -> Unit): () -> Unit = whisperSubscribe(topic, null, listener)

    /**
     * [whisperSubscribe], with [onError] receiving the refusals the shard does report:
     * `NOT_IMPLEMENTED` for a topic its delivery mode cannot serve, and
     * `TOO_MANY_WHISPER_TOPICS` when the socket has used its 256 whisper authorizations
     * (one per distinct topic joined and per distinct non-room topic sent to, since a
     * room send is authorized on each message and takes none; a reconnect resets
     * them), which every joined topic receives. A listener that joins a topic after
     * this socket's `NOT_IMPLEMENTED` refusal of it is handed that refusal too;
     * `TOO_MANY_WHISPER_TOPICS` reaches only the listeners registered when it arrives.
     *
     * A join whose write throws takes this listener with it before the exception propagates.
     *
     * [onError] has no default, so a two-argument call always resolves to the overload above.
     */
    fun whisperSubscribe(topic: String, onError: ((SubscriptionError) -> Unit)?, listener: (WireValue) -> Unit): () -> Unit {
        val entry = WhisperListener(listener, onError)

        // The join goes out under the lock, in the order the listener state changes, so a leave cannot overtake
        // it. A join that fails is retried by the next listener on the topic.
        val refusal = try {
            synchronized(lock) {
                val listeners = whisperTopics.getOrPut(topic) { mutableListOf() }
                val join = listeners.isEmpty() || topic in unjoinedTopics

                listeners.add(entry)

                val socket = send
                val generation = attachGeneration

                if (join && socket != null) {
                    // The shard answers this join itself. Forgotten before the write, because a sender can hand the
                    // client that answer before it returns.
                    whisperRefusals.remove(topic)

                    val attempt = Any()

                    whisperJoinAttempts[topic] = attempt

                    try {
                        socket(buildWhisperSubscribeFrame(topic))
                        unjoinedTopics.remove(topic)
                    } catch (failure: Throwable) {
                        whisperJoinAttempts.remove(topic, attempt)
                        rollBackWhisperJoin(topic, entry, generation)

                        throw failure
                    }
                }

                // A joining listener hears the shard's answer to its own join from the frame itself.
                if (join) null else whisperRefusals[topic]?.takeIf { it.first == attachGeneration }?.second
            }
        } finally {
            applyHeldFrames()
        }

        if (refusal != null && onError != null) {
            try {
                onError(refusal)
            } catch (failure: Exception) {
                // Isolated as on the frame path: a throwing onError must not fail the join.
            }
        }

        return {
            try {
                synchronized(lock) {
                    val listeners = whisperTopics[topic]

                    if (listeners != null && entry in listeners) {
                        if (listeners.size == 1) {
                            // The unsubscribe goes out before the topic is forgotten, so a write that throws leaves the
                            // leave retryable: the membership is not stranded on the server.
                            send?.invoke(buildWhisperUnsubscribeFrame(topic))
                            forgetWhisperTopic(topic)
                        } else {
                            listeners.remove(entry)
                        }
                        entry.active = false
                    }
                }
            } finally {
                applyHeldFrames()
            }

            // A refusal callback another thread started before active was cleared runs to its end before this
            // returns, unless this leave is made inside one of this client's refusal callbacks: a callback of its own
            // room is up its own stack, and returns only after this leave does. Waited for outside the client lock,
            // which the callback may need.
            if (whisperRefusalDepth.get() == null) entry.awaitRefusals(whisperLeaveAwaitingRefusal)
        }
    }

    /**
     * Takes back [entry], whose join, written on the socket of attach [generation], threw. The sender may have
     * re-attached during the write, and the new socket rejoined every topic, this one included: left with no
     * listener, the topic is left on that socket too. Left with listeners that joined during the write and sent
     * nothing, it is joined again by the next listener, unless a new socket has joined it already. Caller holds
     * [lock].
     */
    private fun rollBackWhisperJoin(topic: String, entry: WhisperListener, generation: Long) {
        val listeners = whisperTopics[topic] ?: return

        if (!listeners.remove(entry)) return

        entry.active = false

        if (listeners.isNotEmpty()) {
            if (generation == attachGeneration) unjoinedTopics.add(topic)

            return
        }

        forgetWhisperTopic(topic)

        if (generation != attachGeneration) {
            try {
                send?.invoke(buildWhisperUnsubscribeFrame(topic))
            } catch (failure: Exception) {
                // The join's own failure is what propagates; a socket that refuses this write too is replaced, and
                // its replacement does not rejoin a topic with no listener.
            }
        }
    }

    /** Caller holds [lock]. */
    private fun forgetWhisperTopic(topic: String) {
        whisperTopics.remove(topic)
        unjoinedTopics.remove(topic)
        whisperRefusals.remove(topic)
        whisperJoinAttempts.remove(topic)
    }

    /**
     * Relays [data] to [topic] over the attached socket. Returns false, and queues
     * nothing, when no socket is attached.
     */
    fun whisper(topic: String, data: WireValue): Boolean {
        val socket = synchronized(lock) { send } ?: return false

        socket(buildWhisperFrame(topic, data))

        return true
    }

    /** A joined room: [send] relays a message to it, [close] leaves it. */
    class Room internal constructor(private val relay: (WireValue) -> Boolean, private val leave: () -> Unit) {
        @Volatile
        private var closed = false

        /** Relays [message]; false when no socket is attached, or the room is closed. */
        fun send(message: WireValue): Boolean = !closed && relay(message)

        fun close() {
            closed = true
            leave()
        }
    }

    /**
     * Joins the room `room:<name>` and hands its messages to [listener]. Does not wait
     * for an ack: a room topic is never acknowledged.
     */
    fun connectRoom(name: String, listener: (WireValue) -> Unit): Room = connectRoom(name, null, listener)

    /** [connectRoom], with [onError] as in [whisperSubscribe]. */
    fun connectRoom(name: String, onError: ((SubscriptionError) -> Unit)?, listener: (WireValue) -> Unit): Room {
        val topic = "room:$name"
        val leave = whisperSubscribe(topic, onError, listener)

        return Room({ message -> whisper(topic, message) }, leave)
    }

    /**
     * Runs each refused listener's [WhisperListener.onError], in order. [generation] is the attach generation the
     * listeners were selected under: once a newer attach has replaced that socket, its replacement rejoins every
     * surviving listener and answers for itself. Called without [lock].
     */
    private fun deliverWhisperRefusal(refused: List<WhisperListener>, error: SubscriptionError, generation: Long) {
        for (listener in refused) {
            // An earlier handler, or another thread, may have left this listener's room: it hears nothing once its
            // close has returned. The callback is counted under the same hold of the lock as the check, and a leave
            // waits for the count after clearing active, so no thread can leave in between and return first.
            val current = synchronized(lock) {
                (listener.active && generation == attachGeneration).also { if (it) listener.refusalStarted() }
            }

            if (!current) continue

            val depth = whisperRefusalDepth.get()

            whisperRefusalDepth.set((depth ?: 0) + 1)

            try {
                whisperRefusalChecked?.invoke()

                try {
                    listener.onError?.invoke(error)
                } catch (failure: Exception) {
                    // The cap refusal reaches every joined topic: one handler must not keep it from the rest, nor
                    // end the read loop.
                }
            } finally {
                if (depth == null) whisperRefusalDepth.remove() else whisperRefusalDepth.set(depth)
                listener.refusalFinished()
            }
        }
    }

    /**
     * The `onError` handlers an id-less error frame reaches. Whisper frames carry no id. The socket's
     * authorization cap reaches every topic, whether or not the frame names one; `NOT_IMPLEMENTED` reaches the
     * topic it names, and is kept for the listeners that join it later. A frame from a socket a newer attach or a
     * detach has replaced reaches nobody and is not kept: the listeners registered now belong to the replacement
     * ([readUnder] is the attach generation a socket's frame was read under; null, for [handleFrame]'s, means the
     * attached socket). A held frame's cap refusal reaches only the [registeredOnArrival] still registered, and its
     * `NOT_IMPLEMENTED` only a topic membership that has lasted since it arrived ([joinedOnArrival] holds each topic's
     * listener list then; a last leave drops that list, and a fresh join starts another) and answers the join attempt
     * in [attemptsOnArrival]. No other id-less error is a whisper verdict. Caller holds [lock].
     */
    private fun whisperRefused(
        topic: Any?,
        error: SubscriptionError,
        readUnder: Long?,
        registeredOnArrival: Set<WhisperListener>?,
        joinedOnArrival: Map<String, List<WhisperListener>>?,
        attemptsOnArrival: Map<String, Any>?,
    ): List<WhisperListener> {
        if (readUnder != null && readUnder != attachGeneration) return emptyList()
        if (joinedOnArrival != null && error.code == "NOT_IMPLEMENTED" && topic is String &&
            (joinedOnArrival[topic] !== whisperTopics[topic] || attemptsOnArrival?.get(topic) !== whisperJoinAttempts[topic])
        ) {
            return emptyList()
        }

        val listeners = when {
            error.code == "TOO_MANY_WHISPER_TOPICS" ->
                whisperTopics.values.flatten().filter { registeredOnArrival == null || it in registeredOnArrival }
            error.code == "NOT_IMPLEMENTED" && topic is String -> whisperTopics[topic].orEmpty()
            else -> emptyList()
        }

        if (topic is String && error.code == "NOT_IMPLEMENTED" && listeners.isNotEmpty()) {
            whisperRefusals[topic] = attachGeneration to error
        }

        return listeners.filter { it.onError != null }
    }

    /** Whether a socket is currently attached. */
    fun online(): Boolean = synchronized(lock) { send != null }

    /** How many writes are waiting for the socket. */
    fun pendingMutationCount(): Int = synchronized(lock) { offlineQueue.size }

    /**
     * Observes every queued write's terminal verdict; returns an unsubscribe.
     *
     * This is the ONLY report a write restored from durable storage produces — its
     * original caller did not survive the restart.
     */
    fun onMutationSettled(listener: (MutationSettled) -> Unit): () -> Unit {
        synchronized(lock) { settledListeners.add(listener) }

        return { synchronized(lock) { settledListeners.remove(listener) } }
    }

    /**
     * Rejects every queued write so no caller waits on a dead client, and ends
     * every open [Watch], so a loop blocked on one returns instead of waiting
     * forever on a client nothing will deliver to again. Durable storage is
     * untouched: the next session restores those writes.
     */
    fun close() {
        val (discarded, open) = synchronized(lock) {
            closed = true
            send = null
            retries.clear()
            clearResubscribes()
            offlineQueue.clear() to streams.toList()
        }

        for (stream in open) stream.close()

        reportDiscarded(discarded)
    }

    fun query(functionPath: String, args: WireValue? = null, shardKey: String? = null): WireValue = rpc(functionPath, args, shardKey, null)

    fun mutation(functionPath: String, args: WireValue? = null, shardKey: String? = null, mutationId: String? = null): WireValue =
        rpc(functionPath, args, shardKey, mutationId)

    /**
     * Same envelope as a mutation, but never an idempotency key: an action
     * performs external side effects and is not replayed against the shard, so
     * claiming mutation-style de-duplication for it would be a lie.
     */
    fun action(functionPath: String, args: WireValue? = null, shardKey: String? = null): WireValue = rpc(functionPath, args, shardKey, null)

    /** Dispatches on [verb], which is what lets generated code stay uniform. */
    fun call(verb: Verb, functionPath: String, args: WireValue? = null, shardKey: String? = null): WireValue = when (verb) {
        Verb.QUERY -> query(functionPath, args, shardKey)
        Verb.ACTION -> action(functionPath, args, shardKey)
        Verb.MUTATION -> mutation(functionPath, args, shardKey)
    }

    private fun rpc(functionPath: String, args: WireValue?, shardKey: String?, mutationId: String?): WireValue =
        rpcFull(functionPath, args, shardKey, mutationId).value()

    /**
     * One RPC round-trip: the decoded result plus the commit cursor the response
     * echoed.
     *
     * [decodeError] is set, and [result] null, when the call SUCCEEDED but its
     * result does not decode. Returned rather than thrown so the commit cursor
     * survives it: the write committed, and its overlay is confirmed against that
     * cursor like any other.
     */
    data class RpcReply(val result: WireValue?, val commitCursor: Long?, val decodeError: ApiException? = null) {
        /** The result, or the [decodeError] thrown. */
        fun value(): WireValue {
            decodeError?.let { throw it }

            return checkNotNull(result)
        }
    }

    /**
     * One round-trip, keeping the echoed `commitCursor`.
     *
     * The cursor is what gates an optimistic overlay's removal, so it has to
     * survive the call rather than be discarded by [parseRpcResponse].
     * [issuingClientId] overrides this session's, so a replayed write namespaces
     * server-side under the id that ISSUED it. [token] is the bearer to send (null:
     * none); a replay passes the one its identity gate judged the pass against, so
     * a token swapped mid-flush cannot carry the rest of it.
     */
    internal fun rpcFull(
        functionPath: String,
        args: WireValue?,
        shardKey: String?,
        mutationId: String?,
        issuingClientId: String? = null,
        token: String? = authToken,
    ): RpcReply {
        val poster = post ?: throw ApiException("INTERNAL", "no HTTP poster configured")
        val headers = LinkedHashMap<String, String>()

        headers["content-type"] = "application/json"
        token?.let { headers["authorization"] = "Bearer $it" }

        if (mutationId != null) {
            headers["x-lunora-mutation-id"] = mutationId
            // Rides WITH the idempotency key, never alone. An anonymous caller has
            // no server-minted user id, so the shard namespaces its de-duplication
            // rows by this client id instead; without one every anonymous client
            // shares a single key space and a colliding mutation id suppresses
            // another client's write.
            headers["x-lunora-client-id"] = issuingClientId ?: clientId
        }

        val payload = Json.write(buildRpcBody(functionPath, args, shardKey))
        val response = poster(join(RPC_PATH), headers, payload.toByteArray(StandardCharsets.UTF_8))
        // A body that is not a JSON object carries neither a result nor an
        // envelope — an HTML error page, a proxy's `null` — so it is read the way
        // every envelope-less reply is, as the SDK's own error, never as the JSON
        // parser's or a cast's exception escaping every handler the caller wrote.
        val body = readObject(response.body) ?: throw if (response.status in 200..299) {
            ApiException("INTERNAL", "HTTP ${response.status} with a body that is not a JSON object", transient = true)
        } else {
            envelopeless(response.status)
        }

        checkRpcResponse(body, response.status)

        val cursor = parseCommitCursor(body)

        return try {
            RpcReply(decodeResult(body["result"]), cursor)
        } catch (error: ApiException) {
            RpcReply(null, cursor, error)
        }
    }

    /** [raw] parsed as a JSON object, or null when it is not one (or not JSON at all). */
    private fun readObject(raw: String): Map<*, *>? = try {
        Json.parse(raw) as? Map<*, *>
    } catch (error: IllegalArgumentException) {
        null
    }

    /**
     * POSTs one `/_lunora/rpc-batch` chunk, returning the status and the parsed
     * body — null when the body is not a JSON object. The status is kept because
     * a 413 is a verdict on the request whatever its body says.
     *
     * No `x-lunora-mutation-id` on the request: a batch is ONE transport hop
     * carrying independent calls, so each entry carries its own idempotency key
     * and client id in the body. A single outer header would name one write and
     * de-duplicate the whole chunk against it. [token] as for [rpcFull].
     */
    internal fun rpcBatch(calls: List<Any?>, token: String?): Pair<Int, Map<*, *>?> {
        val poster = post ?: throw ApiException("INTERNAL", "no HTTP poster configured")
        val headers = LinkedHashMap<String, String>()

        headers["content-type"] = "application/json"
        token?.let { headers["authorization"] = "Bearer $it" }

        val payload = Json.write(mapOf("calls" to calls))
        val response = poster(join(RPC_BATCH_PATH), headers, payload.toByteArray(StandardCharsets.UTF_8))

        return response.status to readObject(response.body)
    }

    /**
     * Opens a live query.
     *
     * [shardKey] does NOT ride the subscribe frame: the protocol selects a
     * shard per SOCKET, via the `?shard=` parameter [wsUrl] builds. It is
     * accepted so the generated surface is identical across languages, and is
     * otherwise unused — this client holds one socket, so it must already be
     * the shard that socket was opened against.
     */
    fun subscribe(
        functionPath: String,
        args: WireValue?,
        onData: ((WireValue) -> Unit)?,
        onError: ((SubscriptionError) -> Unit)? = null,
        shardKey: String? = null,
    ): () -> Unit {
        val (id, socket) = synchronized(lock) {
            nextId++

            val id = "sub_$nextId"

            subscriptions[id] = Subscription(functionPath, args ?: WireValue.Obj(emptyList()), shardKey, onData, onError)

            id to send
        }

        socket?.invoke(buildSubscribeFrame(id, functionPath, args))

        return {
            val (current, generation, released) = synchronized(lock) {
                subscriptions.remove(id)
                retries.cancel(id)

                // Its frame will never be answered now, so the slot it holds goes to the next one.
                Triple(send, attachGeneration, releaseResubscribeSlot(id))
            }

            if (current != null) {
                try {
                    current(buildUnsubscribeFrame(id))
                } finally {
                    // Pumped even after a failed unsubscribe write: the freed slot must not strand the queue.
                    if (released) pumpResubscribes(current, generation, null, raiseErrors = false)
                }
            }
        }
    }

    /**
     * One item delivered by [stream]: a value, or the subscription error the
     * server pushed.
     *
     * One queue carrying both, rather than a value queue plus an error queue: a
     * consumer polling two of them can read them out of order, and the whole
     * point of a stream is that what arrived first is delivered first.
     */
    data class WatchEvent(val value: WireValue?, val error: SubscriptionError?)

    /**
     * A live query as a closeable [Sequence], for `for (event in stream)`.
     *
     * Iterating BLOCKS waiting for the next frame, which is what makes the loop
     * the whole consumer. [close] unsubscribes and ends the loop, so it belongs
     * in a `use { }` — otherwise the subscription outlives the loop and the
     * iterator blocks forever.
     *
     * A `Sequence` and a `BlockingQueue` rather than a `Flow` and a `Channel`:
     * `Flow` lives in kotlinx-coroutines, and this transport takes no
     * dependencies beyond the JDK.
     */
    class Watch internal constructor() :
        Sequence<WatchEvent>,
        AutoCloseable {
        // Unbounded, so the frame dispatcher never blocks on a slow consumer; the
        // trade is that one which stops reading without closing grows the buffer.
        internal val events = LinkedBlockingQueue<WatchEvent>()

        // The sentinel the iterator stops on. A distinct instance rather than a
        // null, because LinkedBlockingQueue rejects nulls outright.
        private val end = WatchEvent(null, null)
        private val closed = AtomicBoolean()
        internal var unsubscribe: () -> Unit = {}

        override fun iterator(): Iterator<WatchEvent> = object : Iterator<WatchEvent> {
            private var next: WatchEvent? = null

            override fun hasNext(): Boolean {
                if (next != null) return true

                next = events.take()

                return next !== end
            }

            override fun next(): WatchEvent {
                if (!hasNext()) throw NoSuchElementException("the stream is closed")

                return checkNotNull(next).also { next = null }
            }
        }

        override fun close() {
            if (!closed.compareAndSet(false, true)) return

            unsubscribe()
            // Wakes a consumer blocked in `take()` so the loop ends instead of
            // hanging on a subscription nothing will ever deliver to again.
            events.add(end)
        }
    }

    /**
     * Opens a live query as a [Watch].
     *
     * Each call opens its OWN subscription — at CALL time, so a frame arriving
     * before the loop starts is not lost — and [Watch.close] tears it down. Use
     * [subscribe] directly when the value outlives one loop.
     */
    fun watch(functionPath: String, args: WireValue? = null, shardKey: String? = null): Watch {
        val stream = Watch()
        val unsubscribe = subscribe(
            functionPath,
            args,
            { value -> stream.events.add(WatchEvent(value, null)) },
            { error -> stream.events.add(WatchEvent(null, error)) },
            shardKey,
        )

        stream.unsubscribe = {
            synchronized(lock) { streams.remove(stream) }
            unsubscribe()
        }
        synchronized(lock) { streams.add(stream) }

        return stream
    }

    /**
     * Opens a partially-replicated keyed view. [onRows] fires once per applied
     * poke with the view's full contents, in insertion order.
     */
    fun subscribeShape(
        name: String,
        args: WireValue? = null,
        onRows: ((List<WireValue>) -> Unit)?,
        onError: ((SubscriptionError) -> Unit)? = null,
    ): () -> Unit {
        val (id, socket) = synchronized(lock) {
            nextShapeId++

            val id = "shape_$nextShapeId"

            shapes[id] = Shape(name, args, onRows, onError)

            id to send
        }

        socket?.invoke(buildShapeSubscribeFrame(id, name, args))

        return {
            val current = synchronized(lock) {
                shapes.remove(id)
                retries.cancel(id)
                send
            }

            current?.invoke(buildShapeUnsubscribeFrame(id))
        }
    }

    /**
     * Re-subscribes everything after a reconnect, carrying each resume cursor.
     *
     * Query subscriptions go out at most [RESUBSCRIBE_CONCURRENCY] at a time, in subscribe order, as
     * the reference client sends them: each of the rest is sent once the socket's [FrameHandler]
     * sees a frame for one already sent, or once [retryDueSubscriptions] finds one has gone
     * unanswered for [RESUBSCRIBE_ACK_TIMEOUT_NANOS] (the deadline is included in
     * [nextSubscriptionRetryAtNanos]). Shape subscriptions all go out here.
     *
     * A write that throws propagates, and the query it failed to write goes back to the front of the
     * queue, so the next reply or due deadline on a socket that stays open sends it.
     */
    fun resendSubscriptions() {
        val sender: (Map<String, Any?>) -> Unit
        val generation: Long
        val shapeFrames: List<Map<String, Any?>>

        // The frames are BUILT under the lock, not just the iteration: each one reads
        // `cursor`/`epoch`, which the frame handler writes.
        synchronized(lock) {
            sender = send ?: return

            // BOTH registries. A resend that walks only the queries leaves every shape view
            // subscribed to a socket that no longer exists — silently, and for the rest of the
            // process's life. Shapes are not paced.
            shapeFrames = shapes.map { (id, shape) -> shape.resubscribeFrame(id) }
            clearResubscribes()
            resubscribeQueue.addAll(subscriptions.keys)
            generation = attachGeneration
        }

        pumpResubscribes(sender, generation, null, raiseErrors = true)

        for (frame in shapeFrames) {
            // A query write above may have replaced the socket, whose own resend sends these.
            if (synchronized(lock) { attachGeneration != generation || closed }) return

            sender(frame)
        }
    }

    /** A queued re-subscribe built for sending, with the freeze its send lifted. */
    private class Resubscribe(val id: String, val subscription: Subscription, val frame: Map<String, Any?>, val wasPoisoned: Boolean)

    /** Forgets the paced re-subscribe. Runs with the lock held. */
    private fun clearResubscribes() {
        resubscribeQueue.clear()
        resubscribeSlots.clear()
    }

    /** Frees the slot [id]'s re-subscribe holds, and reports whether it held one. Runs with the lock held. */
    private fun releaseResubscribeSlot(id: String): Boolean = resubscribeSlots.remove(id) != null

    /**
     * Takes the next queued re-subscribe that fits in a free slot, builds its frame and claims the
     * slot, or returns null when none fits. Runs with the lock held.
     *
     * The frame is BUILT here, at the moment it goes out, not when it was queued: it reads the
     * cursor and epoch the frame handler writes, and an identity change can clear them while the
     * subscription waits its turn.
     */
    private fun claimResubscribe(nowNanos: Long): Resubscribe? {
        while (resubscribeSlots.size < RESUBSCRIBE_CONCURRENCY && resubscribeQueue.isNotEmpty()) {
            val id = resubscribeQueue.removeFirst()
            // Unsubscribed while it waited its turn: nothing to re-send.
            val subscription = subscriptions[id] ?: continue
            val frame = buildSubscribeFrame(id, subscription.functionPath, subscription.args, null, subscription.cursor, subscription.epoch)
            // The replay from the old cursor re-applies the dropped change, and poisons again if it is
            // still unmergeable. Lifted only as its own frame goes out: a subscription still queued is
            // not replaying yet, so a delta reaching it must not move the cursor past the dropped change.
            val wasPoisoned = subscription.poisoned

            subscription.poisoned = false
            subscription.heldRun = null
            resubscribeSlots[id] = nowNanos + RESUBSCRIBE_ACK_TIMEOUT_NANOS

            return Resubscribe(id, subscription, frame, wasPoisoned)
        }

        return null
    }

    /**
     * Sends the queued re-subscribes that fit in the free slots on the socket of attach generation
     * [generation], one at a time and with the lock released, and returns how many it sent. Its
     * slots are dated from the later of [notBeforeNanos] and the clock when it starts: a late timer
     * passes the deadline it was armed for, and slots dated from that would already be (nearly)
     * expired and pace nothing.
     *
     * One pump drains a socket's queue at a time. A slot freed while it writes is filled by that
     * pump once the write returns, so the queue goes out in subscribe order however frames and
     * unsubscribes interleave with it, and a caller that finds a pump running returns at once. The
     * generation is checked before every claim, so a pump whose socket was replaced mid-drain writes
     * nothing more to it.
     *
     * A send that fails means the server never saw that replay, so its dropped change is still
     * unapplied and a later delta must not advance the cursor past it: its freeze comes back, its
     * slot is freed and it goes back to the front of the queue. A replaced socket's resend owns the
     * queue by then, so none of that happens once the generation has moved on. Off the caller's own
     * resend ([raiseErrors] false) the failure is not thrown: an exception out of the frame handler
     * ends the socket read loop, and the dead socket's detach starts the next resend anyway.
     */
    private fun pumpResubscribes(socket: (Map<String, Any?>) -> Unit, generation: Long, notBeforeNanos: Long?, raiseErrors: Boolean): Int {
        synchronized(lock) {
            if (attachGeneration != generation || closed || (resubscribePumping && resubscribePumpGeneration == generation)) return 0

            resubscribePumping = true
            resubscribePumpGeneration = generation
        }

        val clock = System.nanoTime()
        val nowNanos = if (notBeforeNanos != null && notBeforeNanos - clock > 0) notBeforeNanos else clock
        var sent = 0

        // Runs with the lock held, and only while this socket is current: a newer generation's pump
        // owns the flag otherwise.
        fun stop() {
            if (attachGeneration == generation) resubscribePumping = false
        }

        while (true) {
            val item = synchronized(lock) {
                val next = if (attachGeneration == generation && !closed) claimResubscribe(nowNanos) else null

                if (next == null) stop()
                next
            } ?: return sent

            try {
                socket(item.frame)
            } catch (failure: Exception) {
                synchronized(lock) {
                    if (attachGeneration == generation && !closed) {
                        if (item.wasPoisoned) item.subscription.poisoned = true
                        resubscribeSlots.remove(item.id)
                        if (subscriptions[item.id] === item.subscription) resubscribeQueue.addFirst(item.id)
                    }

                    stop()
                }

                if (raiseErrors) throw failure

                return sent
            }

            sent++

            // The frame went out after the lock was released, so an unsubscribe on another thread may
            // have reached the socket first; follow it with another, or the server keeps a subscription
            // this client no longer holds.
            if (synchronized(lock) { subscriptions[item.id] !== item.subscription }) {
                try {
                    socket(buildUnsubscribeFrame(item.id))
                } catch (failure: Exception) {
                    synchronized(lock) { stop() }

                    if (raiseErrors) throw failure

                    return sent
                }
            }
        }
    }

    /**
     * Re-subscribes every query (cold) and shape (from its checkpoint) whose retry hint has come due
     * at [nowNanos], a `System.nanoTime()` reading, and returns how many frames it sent. Nothing is sent, and nothing is dropped, while
     * no socket is attached. The caller arms its own timer for [nextSubscriptionRetryAtNanos].
     * A sender that throws stops the batch and the retries not yet written stay due; an attach,
     * detach or close while the batch is sent stops it too.
     *
     * It also frees each slot of [resendSubscriptions]' pacing that has gone unanswered past its
     * deadline, and sends (and counts) the queued re-subscribes that then fit. Those keep their
     * resume cursor.
     */
    fun retryDueSubscriptions(nowNanos: Long = System.nanoTime()): Int {
        // Built under the lock for the same reason as resendSubscriptions: each cold frame
        // reads the entry the frame handler writes.
        val (sender, generation, frames) = synchronized(lock) {
            val sender = send ?: return 0
            val frames = mutableListOf<Pair<String, Map<String, Any?>>>()

            for (retryId in retries.takeDue(nowNanos)) {
                val subscription = subscriptions[retryId]

                if (subscription == null) {
                    // A shape view resumes from its checkpoint, as a reconnect's resend does.
                    shapes[retryId]?.let { shape ->
                        frames.add(retryId to shape.resubscribeFrame(retryId))
                    }

                    continue
                }

                subscription.cursor = null
                subscription.epoch = null
                frames.add(retryId to buildSubscribeFrame(retryId, subscription.functionPath, subscription.args))
            }

            Triple(sender, attachGeneration, frames)
        }

        var sent = 0

        for ((index, retry) in frames.withIndex()) {
            val (current, registered) = synchronized(lock) {
                (attachGeneration == generation && !closed) to
                    (subscriptions.containsKey(retry.first) || shapes.containsKey(retry.first))
            }

            if (!current) break
            if (!registered) continue

            try {
                sender(retry.second)
            } catch (failure: Exception) {
                // Kotlin has no checked exceptions, so a socket write can throw an IOException here.
                // Unless the socket has changed since, which cancels every retry, the frames not
                // written stay due; a newer hint or an unsubscribe has already decided the rest.
                synchronized(lock) {
                    if (attachGeneration == generation && !closed) {
                        for ((id, _) in frames.subList(index, frames.size)) {
                            if (subscriptions.containsKey(id) || shapes.containsKey(id)) retries.restore(id, nowNanos)
                        }
                    }
                }

                throw failure
            }

            sent++
        }

        // Pumped only now: a slot claimed before a write above failed would keep its slot and lose
        // its freeze without ever going out. A socket attached while the frames above were written
        // has its own pacing, which this run must neither expire nor drain onto the socket it
        // captured.
        val current = synchronized(lock) {
            val live = attachGeneration == generation && !closed

            if (live) resubscribeSlots.values.removeIf { it - nowNanos <= 0 }
            live
        }

        if (!current) return sent

        return sent + pumpResubscribes(sender, generation, nowNanos, raiseErrors = true)
    }

    /**
     * The earliest pending retry or paced re-subscribe deadline in `System.nanoTime()` terms, or
     * null when none is pending.
     */
    fun nextSubscriptionRetryAtNanos(): Long? {
        synchronized(lock) {
            var earliest: Long? = null

            for (deadline in retries.deadlines.values + resubscribeSlots.values) {
                val current = earliest

                if (current == null || deadline - current < 0) earliest = deadline
            }

            return earliest
        }
    }

    /**
     * The server's retry hint on a subscription error in nanoseconds, or null when it names no delay
     * this client can honour. [Json] parses numbers to Double and booleans to Boolean, so a boolean
     * is not a Number and falls through.
     */
    private fun retryAfterNanos(envelope: Map<*, *>): Long? {
        val delay = (envelope["retryAfterMs"] as? Number)?.toDouble() ?: return null

        if (delay.isNaN() || delay.isInfinite() || delay < 0) return null

        return (minOf(delay, MAX_RETRY_AFTER_MS.toDouble()) * 1_000_000).toLong()
    }

    /**
     * Applies one server frame and returns its type. Unknown types are ignored,
     * per the protocol's forward-compatibility rule.
     *
     * It applies a frame whatever socket it came from. Frames read from a socket go through the
     * [FrameHandler] [attachSocket] returned for it instead, which ignores them once that socket is
     * detached or replaced.
     *
     * A frame a sender hands over from inside a whisper join or leave this client writes is applied once that
     * write returns, after the client's lock is released, and null is returned for it: no callback runs while
     * the lock is held.
     */
    fun handleFrame(raw: String): String? = handleFrame(raw, null)

    /**
     * Applies the frames [handleFrame] held on this thread, once it no longer holds [lock]. A frame's own
     * exception is dropped: the sender call that read it has returned, and the write that held it must not fail
     * for it.
     */
    private fun applyHeldFrames() {
        if (Thread.holdsLock(lock)) return

        val held = heldFrames.get()

        while (true) {
            val frame = held.removeFirstOrNull() ?: return

            try {
                frame()
            } catch (failure: Exception) {
                // See above: nobody is left to raise it to.
            }
        }
    }

    /**
     * [handleFrame], ignoring the frame when [generation] is given and that socket is no longer the attached one.
     * [registeredOnArrival] is the whisper listeners a held frame found when it arrived, [joinedOnArrival] each
     * topic's listener list then, and [attemptsOnArrival] each topic's join attempt; all are null for one applied as
     * it arrives.
     */
    private fun handleFrame(
        raw: String,
        generation: Long?,
        registeredOnArrival: Set<WhisperListener>? = null,
        joinedOnArrival: Map<String, List<WhisperListener>>? = null,
        attemptsOnArrival: Map<String, Any>? = null,
    ): String? {
        if (raw == "lunora-ping" || raw == "lunora-pong") return null

        // A sender handing over a frame from inside a write this client makes under the lock (a whisper join or
        // leave). Its callbacks would run under the lock, where one that waits on a thread needing it deadlocks,
        // so it is applied once this thread releases the lock.
        if (Thread.holdsLock(lock)) {
            // The socket and listeners the frame arrived to, since either can change before it is applied: a
            // replaced socket's frame is dropped, a cap refusal reaches only the listeners registered when it
            // arrived, and a topic refusal only a membership that has not been left since.
            val readUnder = generation ?: attachGeneration
            val registered = whisperTopics.values.flatten().toSet()
            val joined = HashMap<String, List<WhisperListener>>(whisperTopics)
            val attempts = HashMap<String, Any>(whisperJoinAttempts)

            heldFrames.get().add { handleFrame(raw, readUnder, registered, joined, attempts) }

            return null
        }

        val frame = try {
            Json.parse(raw) as? Map<*, *> ?: return null
        } catch (error: IllegalArgumentException) {
            // Non-JSON frames are ignored by the client parser, not fatal.
            return null
        }

        val kind = frame["type"] as? String ?: ""
        val id = frame["id"] as? String ?: ""

        // ANY frame bearing a re-sent subscription's id proves the server has taken it off its plate:
        // an `ack`, but equally the `error` that refuses it or a `data` that overtakes its ack.
        // Releasing here rather than per type keeps an unanticipated frame, or a case that returns
        // early, from stalling the drain.
        val (pacedSocket, pacedGeneration, released) = synchronized(lock) {
            // A superseded socket's late frame belongs to subscriptions the next socket has re-sent:
            // applying it would move their cursor, and it would free a slot the new socket's
            // re-subscribe still holds.
            if (generation != null && (attachGeneration != generation || closed)) return null

            Triple(send, attachGeneration, releaseResubscribeSlot(id))
        }

        // Pumped once this frame is applied, whichever branch returns: a write the pump makes can replace
        // the socket, and a frame read before that must not land after the new socket's.
        try {
            return dispatchFrame(frame, kind, id, generation, registeredOnArrival, joinedOnArrival, attemptsOnArrival)
        } finally {
            if (released && pacedSocket != null) pumpResubscribes(pacedSocket, pacedGeneration, null, raiseErrors = false)
        }
    }

    /**
     * Applies a frame [handleFrame] has accepted, and returns its type. [readUnder] is the attach generation of the
     * socket it was read from, or null for one taken as the attached socket's.
     */
    private fun dispatchFrame(
        frame: Map<*, *>,
        kind: String,
        id: String,
        readUnder: Long?,
        registeredOnArrival: Set<WhisperListener>?,
        joinedOnArrival: Map<String, List<WhisperListener>>?,
        attemptsOnArrival: Map<String, Any>?,
    ): String? {
        // The server answered this subscription, so a retry it was waiting on is moot. A `data`,
        // `delta`, `resume` or `settled` cancels it only once applied, below: one that cannot be
        // applied answers nothing, and the retry's snapshot is what unfreezes the subscription.
        if (kind == "ack") {
            synchronized(lock) {
                retries.cancel(id)
            }
        }

        // Each branch resolves the subscription UNDER the lock and hands the
        // callback back out, rather than looking `entry` up once up here: the app
        // thread can unsubscribe in between, and `advance` writes the very state
        // the lock exists to protect.
        when (kind) {
            "data", "delta" -> {
                // The frame type decides, as in every port: a delta whose payload is null is still a delta.
                val isDelta = kind == "delta"

                // The older of two seeds of one subscription (a re-sent subscribe) can land last; applied, it
                // rolls the value and the resume cursor back. It answers nothing, so a pending retry stays armed.
                if (!isDelta && synchronized(lock) { subscriptions[id]?.let { isStaleSeed(it, frame) } == true }) return kind

                val payload = frame["data"] ?: frame["delta"]
                val value = try {
                    Wire.decode(payload)
                } catch (error: WireFormatException) {
                    // One subscription's payload is one subscription's problem.
                    // Thrown out of here it ends the caller's read loop and with it
                    // EVERY other subscription on this client, so it is delivered
                    // to the addressed subscription's error callbacks instead and
                    // the frame is reported as the error it is.
                    val (handler, alreadyFrozen) = synchronized(lock) {
                        // A frame that cannot be read leaves the run incomplete, so it is not committed.
                        val entry = subscriptions[id]
                        val frozen = entry?.poisoned == true

                        entry?.heldRun = null

                        // A refused delta never reached the base, so a later delta would commit past it:
                        // the subscription freezes until a data frame or a resubscribe.
                        if (isDelta && entry != null) entry.poisoned = true

                        entry?.onError to frozen
                    }

                    // A frozen subscription ignores delta frames, so the refusal is not reported twice.
                    if (isDelta && alreadyFrozen) return "error"

                    val code = if (isDelta) WIRE_DECODE_FAILED else "INVALID_FRAME"

                    handler?.invoke(SubscriptionError(code, error.message ?: "subscription payload could not be decoded"))

                    return "error"
                }
                val deferred = mutableListOf<() -> Unit>()

                synchronized(lock) {
                    subscriptions[id]?.let { entry ->
                        // A snapshot is authoritative; a delta after an unmergeable one is dropped whole.
                        if (isDelta) {
                            if (entry.poisoned) return@let
                        } else {
                            entry.poisoned = false
                        }

                        // The merge applies to the server base (or the run held on top of it), never to
                        // the value the caller sees: the overlays are re-folded onto the result below.
                        val resolved = if (isDelta) {
                            RowDelta.resolve(value, entry.heldRun ?: if (entry.state.hasBase) entry.state.serverBase else null)
                        } else {
                            RowDelta.Resolution.Publish(value)
                        }

                        // An unmergeable row change keeps the previous value; see RowDelta.resolve.
                        // It also poisons the subscription so a later frame's cursor cannot skip it.
                        if (resolved !is RowDelta.Resolution.Publish) {
                            entry.poisoned = true
                            entry.heldRun = null
                            // Reported once, when the freeze starts: an app that stays silent shows a stale list.
                            val onError = entry.onError

                            if (onError != null) {
                                val notice =
                                    SubscriptionError(
                                        "delta_unmergeable",
                                        "row change could not be merged; subscription frozen until a snapshot or resubscribe",
                                    )
                                deferred.add { onError(notice) }
                            }

                            return@let
                        }

                        // Nothing of a run is visible until its last frame: publishing mid-run would show a
                        // half-applied change, and advancing the cursor would skip the rest on a reconnect.
                        if (isDelta && frame["more"] == true) {
                            entry.heldRun = resolved.value

                            return@let
                        }

                        // A data frame commits too, which is what discards a run it interrupts.
                        entry.heldRun = null
                        entry.state.serverBase = resolved.value
                        entry.state.hasBase = true
                        // Advanced only once the frame is applied: an unmergeable row change returned above
                        // must leave the resume cursor where it was, and `poisoned` keeps later frames
                        // from moving it, so a reconnect replays the dropped change.
                        retries.cancel(id)
                        advance(entry, frame)
                        // `cursor` is OPTIONAL on data/delta frames, and a frame
                        // that omits it — or sends an explicit null — must LEAVE
                        // the tracked cursor where it is: nulling it strands every
                        // pending layer, because the tracked cursor is what a later
                        // commit cursor is compared against, so the write renders
                        // twice until some later cursored frame happens to land.
                        (frame["cursor"] as? Number)?.let { entry.state.serverCursor = it.toLong() }
                        // Drop the overlays this frame has caught up with, then
                        // RE-FOLD the rest onto the new authoritative base rather
                        // than clobbering them: a still-queued write's predicted
                        // value has to survive an unrelated delta on this query.
                        Optimistic.dropConfirmedLayers(entry.state, entry.state.serverCursor)
                        Optimistic.notifySubscription(
                            entry.state,
                            Optimistic.fold(entry.state.serverBase, entry.state.layers),
                            deferred,
                        )
                    }
                }

                for (call in deferred) call()
            }
            "resume", "settled" -> {
                val deferred = mutableListOf<() -> Unit>()

                synchronized(lock) {
                    subscriptions[id]?.let { entry ->
                        // A poisoned subscription ignores these frames too: their cursor would
                        // move the resume position past the dropped row change.
                        if (entry.poisoned) return@let

                        // A run still held when `settled` arrives was cut short: its rest is
                        // not coming, so the held frames are void and the cursor stays at the
                        // last published state, or a reconnect would resume past the lost rows.
                        // It freezes the subscription, as an unmergeable row change does, silently.
                        if (kind == "settled" && entry.heldRun != null) {
                            entry.heldRun = null
                            entry.poisoned = true
                            return@let
                        }

                        entry.heldRun = null
                        retries.cancel(id)

                        advance(entry, frame)
                        // A resume/settled frame advances the cursor without a
                        // value change — but a write whose result was
                        // byte-identical for this query still committed at or
                        // under this cursor, so its overlay is confirmed. Sweep
                        // here too, not just on data frames, or a
                        // no-visible-change write leaves its prediction on screen
                        // until some unrelated write happens to produce a data
                        // frame — indefinitely on a quiet query.
                        (frame["cursor"] as? Number)?.let { entry.state.serverCursor = it.toLong() }

                        if (Optimistic.dropConfirmedLayers(entry.state, entry.state.serverCursor)) {
                            Optimistic.notifySubscription(
                                entry.state,
                                Optimistic.fold(entry.state.serverBase, entry.state.layers),
                                deferred,
                            )
                        }
                    }
                }

                for (call in deferred) call()
            }
            "error" -> {
                val envelope = frame["error"] as? Map<*, *> ?: emptyMap<String, Any?>()

                // Token expiry is the socket's signal, not a subscription's failure: the
                // server sends it just before closing 4001, and routing it would hand the
                // subscription an error the credential refresh is about to cure. Checked
                // before the id lookup, so an id-less frame still notifies.
                if (envelope["code"] == "TOKEN_EXPIRED") {
                    notifyTokenExpired()

                    return kind
                }

                val error = SubscriptionError(
                    envelope["code"] as? String,
                    frame["message"] as? String ?: envelope["message"] as? String ?: "subscription error",
                    errorData(envelope),
                    errorHint(envelope),
                    envelope["why"] as? String,
                    envelope["docsUrl"] as? String,
                )
                val delay = retryAfterNanos(envelope)
                var refusedUnder = 0L
                val (handlers, refused) = synchronized(lock) {
                    refusedUnder = attachGeneration

                    // A hint re-sends a query (cold) or a shape (from its checkpoint) once. A hint-less
                    // error ends the subscription, so an earlier hint's retry for it is dropped too. A
                    // refusal for sending frames too fast is re-sent a bounded number of times in a
                    // row, then stays reported.
                    if (subscriptions.containsKey(id) || shapes.containsKey(id)) {
                        if (delay == null) {
                            retries.cancel(id)
                        } else {
                            // A late frame from a detached or closed socket must not arm a retry no sender can fire.
                            retries.refuse(id, delay, error.code == "TOO_MANY_FRAMES", send != null)
                        }
                    }

                    val refused = if (frame.containsKey("id")) {
                        emptyList()
                    } else {
                        whisperRefused(frame["topic"], error, readUnder, registeredOnArrival, joinedOnArrival, attemptsOnArrival)
                    }

                    listOfNotNull(subscriptions[id]?.onError, shapes[id]?.onError) to refused
                }

                for (handler in handlers) handler(error)

                deliverWhisperRefusal(refused, error, refusedUnder)
            }
            "complete" -> {
                // NON-DESTRUCTIVE, and that is the whole point: removing the
                // entry takes it out of the map `resendSubscriptions` walks, so
                // the query froze for the life of the process across every
                // future reconnect, with nothing reported. Fan a cancellation to
                // the listener and leave the registration in place; the next
                // reconnect resubscribes it.
                val cancelled = synchronized(lock) { subscriptions[id]?.onError }

                cancelled?.invoke(SubscriptionError("SUBSCRIPTION_CANCELLED", "subscription was cancelled by the server"))
            }
            // A poke frame without a string `pokeId` names no poke, and one keyed by
            // its rendering ("null", "7.0") would be joined by an equally malformed
            // part or end.
            "pokeStart" -> synchronized(lock) {
                val pokeId = frame["pokeId"] as? String ?: return kind

                // Evict oldest-first at the cap. A LinkedHashMap iterates in
                // insertion order, so the first key is the oldest buffer; one
                // that old is no longer going to see its pokeEnd.
                val oldest = pokes.keys.iterator()

                while (pokes.size >= MAX_PENDING_POKES && oldest.hasNext()) {
                    oldest.next()
                    oldest.remove()
                }

                pokes[pokeId] = PokeBuffer(frame["epoch"], frame["baseCheckpoint"])
            }
            "pokePart" -> bufferPokePart(frame)
            "pokeEnd" -> applyPoke(frame)
            "whisper" -> {
                // A frame with no topic names no listeners, and a payload the codec refuses
                // is one bad frame, not a reason to end the read loop. Both are ignored.
                val topic = frame["topic"] as? String

                if (!topic.isNullOrEmpty()) {
                    val value = try {
                        Wire.decode(frame["data"])
                    } catch (error: WireFormatException) {
                        return kind
                    }
                    val listeners = synchronized(lock) { whisperTopics[topic]?.toList().orEmpty() }

                    for (listener in listeners) {
                        try {
                            listener.onValue(value)
                        } catch (error: Exception) {
                            // An app listener must not end the read loop, nor skip the listeners after it.
                        }
                    }
                }
            }
        }

        return kind
    }

    // --- Offline-capable writes ---------------------------------------------
    //
    // The write path itself (submit, the flush, the optimistic settle helpers)
    // lives in `Submit.kt` as extension functions over this class.

    /**
     * Restores writes persisted in a prior session; returns their shard keys.
     *
     * Open a socket for each returned key and flush it to replay them. A restored
     * write has no live caller and no settle handler of its own, so its verdict —
     * including an eviction the capacity cap makes during the restore — arrives
     * only through [onMutationSettled], stamped `hadAwaiter = false`.
     */
    fun hydrateOfflineQueue(): List<String?> {
        val hydrated = synchronized(lock) { offlineQueue.hydrate() }

        reportDiscarded(hydrated.evicted)

        return hydrated.shardKeys
    }

    /** Call with [lock] held: a dropped socket never delivers the rest of a run, so its held frames are void. */
    private fun discardHeldRuns() {
        for (entry in subscriptions.values) entry.heldRun = null
    }

    /**
     * Drops the resume state the previous identity left, under the lock; returns
     * the shape callbacks to tell (outside it) that their view is now empty.
     */
    private fun evictPreviousIdentitySession(): List<() -> Unit> {
        val deferred = mutableListOf<() -> Unit>()

        for (entry in subscriptions.values) {
            entry.cursor = null
            entry.epoch = null
            entry.poisoned = false
            entry.heldRun = null
            // A cached base belongs to the previous identity; a row change must not merge into it.
            entry.state.hasBase = false
            // What the subscriber displays is that identity's rows: blank it until the new identity's
            // snapshot arrives. The base goes too, or a layer rolled back later would re-fold onto it
            // and republish the previous identity's rows, and so do its pending layers: a constant
            // override built from its rows would otherwise fold onto the blank and keep displaying
            // them. A handle whose layer is gone settles as a no-op.
            entry.state.serverBase = WireValue.Null
            entry.state.layers.clear()
            Optimistic.notifySubscription(entry.state, WireValue.Null, deferred)
        }

        for (shape in shapes.values) {
            shape.rows.clear()
            shape.checkpoint = null
            shape.checkpointSig = null
            shape.epoch = null
            shape.onRows?.let { onRows -> deferred.add { onRows(emptyList()) } }
        }

        return deferred
    }

    /** Cursors compare only within one epoch, and only against a value the subscription holds. */
    private fun isStaleSeed(entry: Subscription, frame: Map<*, *>): Boolean {
        val cursor = (frame["cursor"] as? Number)?.toDouble()?.takeIf { it == Math.rint(it) && !it.isInfinite() } ?: return false
        val held = entry.cursor as? Double ?: return false
        val epoch = frame["epoch"] as? String ?: return false

        return entry.state.hasBase && epoch == entry.epoch && cursor < held
    }

    /**
     * Tracks a frame's resume position. A `cursor` that is not an integer is not
     * a cursor: resending it verbatim asks the server to resume from `"9"`, so it
     * leaves the tracked one where it was.
     */
    private fun advance(entry: Subscription, frame: Map<*, *>) {
        (frame["cursor"] as? Number)?.toDouble()?.takeIf { it == Math.rint(it) && !it.isInfinite() }?.let { entry.cursor = it }
        if (frame.containsKey("epoch")) entry.epoch = frame["epoch"]
    }

    /**
     * Parts buffer until `pokeEnd`: a poke is an atomic batch, so applying them
     * as they arrive would expose a torn view, and a socket dropping mid-poke
     * would leave it permanently half-applied.
     */
    private fun bufferPokePart(frame: Map<*, *>) {
        val operations = (frame["rowsPatch"] as? List<*>)?.filterIsInstance<Map<String, Any?>>() ?: emptyList()

        synchronized(lock) {
            // A part for an unknown poke is dropped: without its pokeStart there
            // is no batch to join, and guessing would apply a fragment of one.
            val buffer = pokes[frame["pokeId"] as? String ?: return] ?: return
            val shapeId = frame["shapeId"] as? String ?: return

            buffer.parts.getOrPut(shapeId) { mutableListOf() }.addAll(operations)

            // Recorded sticky (never cleared) so a server that splits one seed across
            // several parts still replaces rather than merges. `reset` is the ONLY
            // signal: a missing `baseCheckpoint` does not imply a seed, and a
            // retention re-seed arrives with the epoch unchanged.
            if (frame["reset"] == true) buffer.resets.add(shapeId)

            (frame["checkpointSig"] as? String)?.let { buffer.sigs[shapeId] = it }
            (frame["baseCheckpoint"] ?: buffer.baseCheckpoint)?.let { buffer.bases[shapeId] = it }
        }
    }

    private fun applyPoke(frame: Map<*, *>) {
        // The view is mutated under the lock; `onRows` fires after it is released,
        // with the row snapshot taken while still holding it — so a callback sees
        // one consistent poke even if the next one lands mid-delivery.
        val deliveries = synchronized(lock) {
            val buffer = pokes.remove(frame["pokeId"] as? String ?: return) ?: return
            val pending = mutableListOf<() -> Unit>()
            val sender = send

            for ((shapeId, operations) in buffer.parts) {
                val shape = shapes[shapeId] ?: continue

                // Every row is decoded BEFORE the view is touched: a poke applies
                // whole or not at all. Decoding inside the apply loop cleared the
                // view for a reset and then threw on the bad row, leaving it half
                // applied (or empty) with nothing reported — and the exception ended
                // the caller's read loop. Refused, the shape keeps its view, its
                // checkpoint and its epoch, so a resume still asks for the rows it
                // never held; its error callback hears why.
                val decoded = try {
                    operations.map { operation ->
                        operation to operation["value"]?.takeIf { operation["op"] != "delete" }?.let { Wire.decode(it) }
                    }
                } catch (error: WireFormatException) {
                    shape.onError?.let { onError ->
                        pending.add { onError(SubscriptionError(WIRE_DECODE_FAILED, error.message ?: "shape rows could not be decoded")) }
                    }

                    continue
                }

                // The server computed this diff against `base`. If the view is not at
                // that checkpoint — a poke was refused or dropped — or the changelog
                // epoch forked, splicing the ops on corrupts the view for good (the
                // missed rows never come again). Drop it, skip the ops, tell the
                // callback `[]` and re-subscribe COLD so the server re-seeds it. A
                // reset part is the full membership and settles either case itself.
                val base = buffer.bases[shapeId]
                val epochForked = buffer.epoch != null && shape.epoch != null && buffer.epoch != shape.epoch
                val baseDiverged = base != null && shape.checkpoint != null && shape.checkpoint != base

                if (shapeId !in buffer.resets && (epochForked || baseDiverged)) {
                    shape.rows.clear()
                    shape.checkpoint = null
                    shape.checkpointSig = null
                    shape.epoch = null
                    shape.onRows?.let { onRows -> pending.add { onRows(emptyList()) } }
                    sender?.let { pending.add { it(buildShapeSubscribeFrame(shapeId, shape.name, shape.args)) } }

                    continue
                }

                // A reset part is the shape's complete membership, so it is
                // authoritative on its own: drop what we hold before applying it.
                // `.global()` shapes re-seed in full on EVERY reconnect and an op-log
                // shape past changelog retention does too, so without this a row
                // deleted while the socket was down is never removed.
                if (shapeId in buffer.resets) {
                    shape.rows.clear()
                }

                for ((operation, value) in decoded) {
                    val key = operation["key"]?.toString() ?: continue

                    if (operation["op"] == "delete") {
                        shape.rows.remove(key)

                        continue
                    }

                    // A value-less upsert is membership-only; it must not blank an
                    // existing row.
                    if (value == null) continue

                    shape.rows[key] = value
                }

                if (frame.containsKey("checkpoint")) {
                    shape.checkpoint = frame["checkpoint"]
                    // The signature vouches for this checkpoint alone: a poke that carries none leaves nothing to echo.
                    shape.checkpointSig = buffer.sigs[shapeId]
                }
                if (frame.containsKey("epoch")) shape.epoch = frame["epoch"]

                shape.onRows?.let { onRows ->
                    val rows = shape.rows.values.toList() // insertion order; a parallel key list would make every delete a linear scan

                    pending.add { onRows(rows) }
                }
            }

            pending
        }

        for (delivery in deliveries) delivery()
    }

    /**
     * The socket URL: the origin with its scheme swapped, plus the shard and the
     * admin ticket as `?token=` when present. The session credential is never in
     * the URL; it travels in the `connect` frame.
     */
    fun wsUrl(shardKey: String? = null): String {
        var endpoint = join(WS_PATH)

        endpoint = when {
            endpoint.startsWith("https://") -> "wss://" + endpoint.removePrefix("https://")
            endpoint.startsWith("http://") -> "ws://" + endpoint.removePrefix("http://")
            else -> endpoint
        }

        val params = buildList {
            // Omitted when empty, for the same reason [buildRpcBody] omits it: the
            // runtime would open a socket against a shard named "" rather than the
            // default one this client resolves an empty key to.
            namedShard(shardKey)?.let { add("shard=" + URLEncoder.encode(it, StandardCharsets.UTF_8)) }
            wsTicket?.invoke()?.let { add("token=" + URLEncoder.encode(it, StandardCharsets.UTF_8)) }
        }

        if (params.isEmpty()) return endpoint

        return endpoint + (if (endpoint.contains('?')) "&" else "?") + params.joinToString("&")
    }

    private fun join(path: String): String = baseUrl.trimEnd('/') + path
}
