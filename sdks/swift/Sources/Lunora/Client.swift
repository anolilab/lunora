import Foundation

/// The single endpoint every query/mutation/action posts to.
public let lunoraRPCPath = "/_lunora/rpc"

/// Where a flush of two or more queued writes goes: one hop carrying independent
/// calls.
public let lunoraRPCBatchPath = "/_lunora/rpc-batch"
/// The live-subscription endpoint.
public let lunoraWSPath = "/_lunora/ws"

/// How many un-applied poke buffers a client retains before evicting the oldest.
///
/// A buffer is only released at its `pokeEnd`; a socket that drops mid-poke never
/// sends one, so without a bound the abandoned buffers accumulate for the life of
/// the client — one per reconnect, and unbounded against a peer that opens pokes
/// it never closes. Concurrent in-flight pokes number in the low single digits,
/// so this is far above any legitimate working set.
public let lunoraMaxPendingPokes = 64

/// Which RPC method a call dispatches to. Generated code emits these cases
/// rather than raw strings, so a typo in a target template is a compile error
/// instead of a read silently sent over the write path.
public enum LunoraVerb: String, Sendable {
    case query
    case mutation
    case action
}

/// A coded error from an RPC error envelope.
public struct LunoraAPIError: Error, CustomStringConvertible {
    public let code: String
    public let message: String
    public let data: Any?

    /// The server's advice for a reader, each nil when the envelope carried none
    /// or one of the wrong type. A hint sent as a list of lines is one string,
    /// the lines joined by a newline.
    public let hint: String?
    public let why: String?
    public let docsUrl: String?

    /// Whether the call reached no verdict — a reply carrying no readable
    /// envelope at all (an edge error page, a WAF block, a proxy; a 413 aside),
    /// or no poster to send it with. A CODED envelope is never transient by
    /// status: its code alone decides.
    ///
    /// Set where the HTTP STATUS is still in scope, because nothing downstream
    /// can recover it: ``code`` alone cannot tell a `BAD_REQUEST` a function
    /// returned from the `INTERNAL` this client synthesises for a body that never
    /// came from one. See ``LunoraClient/isTransient(_:)``.
    public let transient: Bool

    /// The transport failure this error was raised over, when there is one: an
    /// online-only write refused because its send got no reply. Nil otherwise.
    public let underlying: Error?

    /// A reply the server SUCCEEDED with whose `result` does not decode. The call
    /// committed, so a queued write carrying it settles `committed` — with this
    /// error on its settled event — and is never retried.
    public static let wireDecodeFailed = "WIRE_DECODE_FAILED"

    public init(
        code: String, message: String, data: Any? = nil, hint: String? = nil, why: String? = nil, docsUrl: String? = nil,
        transient: Bool = false, underlying: Error? = nil
    ) {
        self.code = code
        self.message = message
        self.data = data
        self.hint = hint
        self.why = why
        self.docsUrl = docsUrl
        self.transient = transient
        self.underlying = underlying
    }

    public var description: String { "\(code): \(message)" }
}

/// A subscription-scoped error the server pushed. `data` is the wire-decoded
/// `data` of the frame; `hint`, `why` and `docsUrl` are as on ``LunoraAPIError``.
public struct LunoraSubscriptionError: Error, @unchecked Sendable {
    public let code: String?
    public let message: String
    public let data: Any?
    public let hint: String?
    public let why: String?
    public let docsUrl: String?

    init(code: String?, message: String, data: Any? = nil, hint: String? = nil, why: String? = nil, docsUrl: String? = nil) {
        self.code = code
        self.message = message
        self.data = data
        self.hint = hint
        self.why = why
        self.docsUrl = docsUrl
    }
}

/// The `data`, `hint`, `why` and `docsUrl` an error envelope or frame carries. A
/// field of the wrong type is absent rather than an error: it is advice for a
/// reader, and a malformed one must not hide the code. Data the codec refuses is
/// dropped for the same reason.
struct LunoraErrorDetail {
    let data: Any?
    let hint: String?
    let why: String?
    let docsUrl: String?

    init(_ envelope: [String: Any]) {
        data = envelope["data"].flatMap { $0 is NSNull ? nil : try? Wire.decode($0) }

        if let lines = envelope["hint"] as? [Any] {
            let text = lines.compactMap { $0 as? String }
            hint = text.count == lines.count ? text.joined(separator: "\n") : nil
        } else {
            hint = envelope["hint"] as? String
        }

        why = envelope["why"] as? String
        docsUrl = envelope["docsUrl"] as? String
    }
}

/// A joined room, made by ``LunoraClient/connectRoom(_:_:)``.
public struct LunoraRoom {
    let client: LunoraClient
    let topic: String
    let leave: LunoraUnsubscribe
    /// Shared by every copy of this handle, so closing one closes them all.
    private let state = LunoraRoomState()

    /// Relays `message` to the room. False when no socket is attached, or the room is closed; nothing is queued.
    public func send(_ message: Any) throws -> Bool {
        guard !state.isClosed else { return false }
        return try client.whisper(topic, data: message)
    }

    /// Leaves the room. Safe to call more than once.
    public func close() {
        state.markClosed()
        leave()
    }
}

/// The closed flag of a room, behind a lock: a struct copy cannot carry a mutable flag on its own.
final class LunoraRoomState: @unchecked Sendable {
    private let lock = NSLock()
    private var closed = false

    var isClosed: Bool {
        lock.lock()
        defer { lock.unlock() }
        return closed
    }

    func markClosed() {
        lock.lock()
        defer { lock.unlock() }
        closed = true
    }
}

/// Performs one POST. Injected rather than assumed so the conformance suite runs
/// with no network and a consumer keeps its own session, timeouts and retries.
public typealias LunoraHTTPPoster = (_ url: String, _ headers: [String: String], _ body: Data) throws -> (status: Int, body: Data)

/// Writes one JSON frame to an open socket. Injected for the same reason: this
/// package stays Foundation-only and the caller picks a WebSocket library.
public typealias LunoraFrameSender = ([String: Any]) -> Void

/// Cancels a subscription and tells the server to stop.
public typealias LunoraUnsubscribe = () -> Void

/// Runs a release at most once. It takes the body out before running it, so a
/// release that re-enters itself through the stream's termination is a no-op.
private final class LunoraOnceRelease {
    private let lock = NSLock()
    private var body: (() -> Void)?

    init(_ body: @escaping () -> Void) {
        self.body = body
    }

    func run() {
        lock.lock()
        let work = body
        body = nil
        lock.unlock()

        work?()
    }
}

/// The one owner of the re-subscribes a retry hint asked for: the `ProcessInfo.systemUptime`
/// deadline of each, per query or shape id, and how many `TOO_MANY_FRAMES` refusals in a row were
/// answered by a re-send, which bounds them. The two end together (``cancel(_:)``), so no caller
/// clears one and forgets the other. Only a deadline that fires keeps its count, because the
/// refusal it re-sends has not been answered yet. The client's lock guards both.
struct LunoraRetryBook {
    private(set) var deadlines: [String: TimeInterval] = [:]
    private var refusals: [String: Int] = [:]

    /// The id was answered, unsubscribed or is sent anew.
    mutating func cancel(_ id: String) {
        deadlines[id] = nil
        refusals[id] = nil
    }

    /// The socket changed or the client closed.
    mutating func clear() {
        deadlines.removeAll()
        refusals.removeAll()
    }

    /// Records a refusal carrying a hint. A rate limit's retries used up leave the refusal reported
    /// and drop any pending retry, as does a refusal with no sender to fire one (`armable` false).
    mutating func refuse(_ id: String, delay: TimeInterval, rateLimited: Bool, armable: Bool) {
        if rateLimited {
            refusals[id, default: 0] += 1

            if refusals[id, default: 0] > LunoraClient.maxRateLimitRetries {
                deadlines[id] = nil

                return
            }
        }

        deadlines[id] = armable ? ProcessInfo.processInfo.systemUptime + delay : nil
    }

    /// Removes and returns the ids due at `now`, keeping their counts.
    mutating func takeDue(now: TimeInterval) -> [String] {
        let due = Array(deadlines.filter { $0.value <= now }.keys)

        for id in due { deadlines[id] = nil }

        return due
    }
}

/// A Lunora deployment client.
public final class LunoraClient {
    private let baseURL: String
    private let post: LunoraHTTPPoster?

    /// The bearer token sent on every RPC. Behind the lock like everything else,
    /// so an app thread can rotate it while a socket reader is mid-frame.
    ///
    /// A token names the user it belongs to, so it is refused while ``identity``
    /// is unset: set the identity first, then the token. Setting a new token under
    /// the same identity is a refresh, not a change of user, and keeps the queued
    /// writes. Refusing is a precondition failure, since a setter cannot throw. Nothing
    /// flushes on its own here: after setting it, call ``flushOfflineQueue(shardKey:)``
    /// as on a reconnect.
    ///
    /// ```swift
    /// client.identity = userID // the same id for a refresh, the new one for a switch
    /// client.authToken = token
    /// ```
    public var authToken: String? {
        get { withLock { storedAuthToken } }
        set {
            withLock {
                precondition(
                    !LunoraClient.refusesCredentials(identity: storedIdentity, token: newValue),
                    "a token needs its identity: set `identity` (the user id the token belongs to) before `authToken`"
                )

                storedAuthToken = newValue
            }
        }
    }

    /// The WebSocket session credential, sent as `connect.token` on every socket
    /// open. It is not the RPC bearer: ``authToken`` never changes it, and it never
    /// rides the socket URL. Setting a different value starts a new credential
    /// generation, so a refusal of the old one notifies ``onTokenExpired(_:)`` again.
    public var sessionToken: String? {
        get { withLock { storedSessionToken } }
        set {
            withLock {
                // An empty token is no token: nil and "" put the same connect frame on the wire, so they are one credential.
                let normalized = newValue?.isEmpty == false ? newValue : nil

                guard normalized != storedSessionToken else { return }

                storedSessionToken = normalized
                credentialGeneration += 1
            }
        }
    }

    /// Who a write queued now belongs to; call with the lock held. See
    /// ``LunoraIdentity/stamp(identity:)``.
    func identityFingerprintLocked() -> LunoraIdentity {
        LunoraIdentity.stamp(identity: storedIdentity)
    }

    /// Whether an identity and a token may be held together: a token is refused
    /// without its identity, and an identity is not cleared while a token is set.
    /// Both setters enforce this rule, and it is the one place it is written down.
    static func refusesCredentials(identity: String?, token: String?) -> Bool {
        token != nil && identity == nil
    }

    var storedAuthToken: String?
    var storedSessionToken: String?

    /// Advances each time ``sessionToken`` changes. A socket records the generation
    /// it opened under; a refusal notifies only for the generation in force.
    var credentialGeneration = 0
    var socketGeneration: Int?

    /// The generation a 4003 refusal last notified for. Nil until the first one,
    /// so a fresh client is never mistaken for one already notified.
    var lastNotifiedGeneration: Int?
    private var tokenExpiredListeners: [(id: Int, listener: () throws -> Void)] = []

    /// Topic to its listeners, oldest first. A topic is present exactly while it
    /// has a listener, and is joined with the server exactly then.
    private var whispers: [String: [WhisperListener]] = [:]
    /// The joined topics in the order they were first joined: a reconnect rejoins them in that order, as the
    /// reference does, so a shard over its topic cap refuses the newest and not an arbitrary set.
    private var whisperOrder: [String] = []
    /// The refusal each joined topic got, with the attachment of the socket that gave it.
    /// A later listener on the topic sends no join of its own, so it would never hear the
    /// verdict without it.
    private var whisperRefusals: [String: (attachment: Int, error: LunoraSubscriptionError)] = [:]
    /// The id of every registered whisper listener, so a refusal checks that its listener is
    /// still registered without scanning the topic.
    private var liveWhisperIDs: Set<Int> = []
    private var nextListenerID = 0

    /// One `whisperSubscribe` registration, with the refusal callbacks running for it.
    private typealias WhisperListener = (
        id: Int, listener: (Any) -> Void, onError: ((LunoraSubscriptionError) -> Void)?, refusals: WhisperRefusals
    )

    /// The refusal callbacks running for one whisper listener, on any threads. A callback is
    /// counted inside the client's lock, never the other way round.
    private final class WhisperRefusals {
        private let condition = NSCondition()
        private var running = 0

        func started() {
            condition.lock()
            running += 1
            condition.unlock()
        }

        func finished() {
            condition.lock()
            running -= 1
            if running == 0 { condition.broadcast() }
            condition.unlock()
        }

        /// Returns once none is running, calling `awaiting` first if one is. Called without the
        /// client's lock.
        func awaitIdle(_ awaiting: (() -> Void)?) {
            condition.lock()
            let idle = running == 0
            condition.unlock()

            if idle { return }

            awaiting?()
            condition.lock()
            while running > 0 { condition.wait() }
            condition.unlock()
        }
    }

    /// Test seam, nil otherwise: runs between a whisper refusal's registration check and its
    /// `onError`.
    var whisperRefusalChecked: (() -> Void)?

    /// Test seam, nil otherwise: runs when a whisper leave finds a refusal callback running on
    /// its listener on another thread, just before it waits for that callback.
    var whisperLeaveAwaitingRefusal: (() -> Void)?

    /// The thread-dictionary key under which a thread counts this client's refusal callbacks
    /// running on it. A leave made inside one does not wait for refusal callbacks on other
    /// threads: two callbacks that each close the other's room would wait for each other.
    private let refusalDepthKey = "dev.lunora.whisperRefusalDepth." + UUID().uuidString

    /// Internal rather than private: the offline-capable write path is an
    /// extension in `Submit.swift`, and a Swift extension in another file sees a
    /// type's internal members but not its private ones.
    var send: LunoraFrameSender?
    var subscriptions: [String: Subscription] = [:]

    /// The re-subscribes a retry hint asked for, per query or shape id. Guarded by the lock.
    var retries = LunoraRetryBook()

    /// How many times in a row a subscribe refused for sending frames too fast is re-sent at the
    /// server's hint before the refusal stays reported and nothing more is sent. Any answer to
    /// the id restarts the count.
    static let maxRateLimitRetries = 5

    /// How many re-sent `subscribe` frames a reconnect keeps unanswered at once before it waits
    /// for a reply. Each one runs its query server-side to build a snapshot, and most land on the
    /// one default-shard Durable Object, so an unpaced burst can knock it over
    /// (RESUBSCRIBE_CONCURRENCY in packages/client/src/client-tuning.ts, issue #796).
    public static let resubscribeConcurrency = 3

    /// Seconds an unanswered re-subscribe holds its slot before the next one goes out without it.
    /// A slot no reply ever frees would stop every queued re-subscribe until the next reconnect,
    /// which is worse than the burst the pacing avoids.
    public static let resubscribeAckTimeout: TimeInterval = 10

    /// Query subscription ids a reconnect has yet to re-send, in order, and the ones it has sent and
    /// not yet heard back about, each with the `ProcessInfo.systemUptime` deadline after which it
    /// stops holding a slot. See ``resendSubscriptions()``. Guarded by the lock.
    ///
    /// The queue is held in REVERSE, next id last: `popLast` is O(1) where `removeFirst` shifts
    /// the rest, which made draining a large reconnect quadratic under the lock.
    private var resubscribeQueue: [String] = []
    private var resubscribeSlots: [String: TimeInterval] = [:]
    /// Bumped by every attach and detach. A sender closure has no identity to compare, so a retry
    /// that wrote with the lock released checks this to learn its socket was replaced meanwhile.
    private var socketAttachment = 0
    private var shapes: [String: ShapeSubscription] = [:]
    private var pokes: [String: PokeBuffer] = [:]

    /// Insertion order of `pokes`, oldest first — a Swift `Dictionary` has no
    /// order of its own, so the eviction in `handleFrame` needs this to know
    /// which buffer is the oldest.
    private var pokeOrder: [String] = []
    private var nextID = 0
    private var nextShapeID = 0
    private var nextStreamID = 0

    /// How ``close()`` ends each live ``watch(_:args:shardKey:)``, by stream.
    private var streamFinishers: [Int: () -> Void] = [:]

    /// Serialises every mutable field above, and the `cursor`/`epoch`/row state
    /// hanging off `Subscription` and `ShapeSubscription`.
    ///
    /// Two threads normally drive this client: a socket reader calling
    /// ``handleFrame(_:)`` and the app thread calling ``subscribe(_:args:onData:onError:shardKey:)``.
    /// A Swift `Dictionary` is not atomic — a concurrent insert during a resize
    /// is a memory error, not a lost write.
    ///
    /// Frames and user callbacks are invoked OUTSIDE the lock, except the socket
    /// writes of ``attachSocket(_:context:)`` and of the whisper join, leave and
    /// send: those run under it, so a whisper cannot overtake `connect`. A sender
    /// on those paths must never call back into the client. `NSLock` is not
    /// recursive, so a callback that subscribes would deadlock if it ran under it.
    private let lock = NSLock()

    func withLock<T>(_ body: () throws -> T) rethrows -> T {
        lock.lock()
        defer { lock.unlock() }

        return try body()
    }

    final class Subscription {
        let functionPath: String
        let args: Any?
        /// The stable wire key of `args`, computed once at subscribe time so a
        /// write's optimistic targeting can compare without re-serialising every
        /// subscription's args on every write.
        let argsKey: String
        let shardKey: String?
        let onData: ((Any) -> Void)?
        let onError: ((LunoraSubscriptionError) -> Void)?
        var cursor: Any?
        var epoch: Any?
        /// Set by a row change that could not be merged into the held base. While
        /// set, delta frames are ignored whole so a later frame's cursor cannot move
        /// the resume position past the dropped change. A `data` frame or a
        /// resubscribe clears it.
        var poisoned = false
        /// The merged payload of a delta run (`more: true` frames) held until its last
        /// frame. The cursor only moves when a run commits, so a drop mid-run resumes
        /// from before it and the server replays the whole run; each held frame merges
        /// onto this, not onto the committed base.
        var pendingRun: Any?
        var hasPendingRun = false

        func discardRun() {
            pendingRun = nil
            hasPendingRun = false
        }
        /// The displayed value and its optimistic overlays. See ``LunoraOptimistic``.
        let state = LunoraOptimisticState()

        init(
            functionPath: String,
            args: Any?,
            shardKey: String?,
            onData: ((Any) -> Void)?,
            onError: ((LunoraSubscriptionError) -> Void)?
        ) {
            self.functionPath = functionPath
            self.args = args
            // A key that cannot be built (a value outside the wire codec) is the
            // empty string, which simply means no optimistic write targets this
            // subscription — never a wrong match, since a write's key is built the
            // same way and an unencodable write cannot be sent either.
            self.argsKey = (try? Wire.stableWireKey(args ?? [String: Any]())) ?? ""
            self.shardKey = shardKey
            self.onData = onData
            self.onError = onError

            if let onData { state.callbacks.append(onData) }
        }
    }

    /// One in-flight poke: the row ops buffered per shape, plus the shapes whose
    /// part carried `reset: true`.
    ///
    /// The flag is tracked per SHAPE, not per poke: one poke can re-seed one shape
    /// while delivering an ordinary diff to another on the same socket.
    private struct PokeBuffer {
        var parts: [String: [[String: Any]]] = [:]

        /// The shapes of `parts` in the order their first part arrived, which is the order the
        /// callbacks fire in: a dictionary walks them in an arbitrary one.
        var partOrder: [String] = []

        /// Shapes whose `rowsPatch` is the shape's COMPLETE membership rather than a
        /// diff, so the view has to be dropped before it is applied. A seed carries
        /// inserts only, so merging one leaves every row that left the shape while
        /// the socket was down on screen for the life of the client.
        var resets: Set<String> = []

        /// The `pokeStart`'s epoch and base checkpoint, and each shape's base —
        /// its part's `baseCheckpoint`, else the `pokeStart`'s: the checkpoint the
        /// server computed that shape's diff against.
        var epoch: Any?
        var baseCheckpoint: Any?
        var bases: [String: Any] = [:]

        /// The server's signature over the checkpoint this poke ends at, per shape, where one was sent.
        var sigs: [String: String] = [:]
    }

    private final class ShapeSubscription {
        let name: String
        /// Kept for the same reason a query keeps its `functionPath` and `args`:
        /// a reconnect has to REBUILD the subscribe frame, and a registry that
        /// only remembers the callbacks cannot.
        let args: Any?
        let onRows: (([Any]) -> Void)?
        let onError: ((LunoraSubscriptionError) -> Void)?
        var rows: [String: Any] = [:]
        var order: [String] = []
        var checkpoint: Any?
        /// The server's signature over `checkpoint`, opaque here: it is only handed back.
        var checkpointSig: Any?
        var epoch: Any?

        init(name: String, args: Any?, onRows: (([Any]) -> Void)?, onError: ((LunoraSubscriptionError) -> Void)?) {
            self.name = name
            self.args = args
            self.onRows = onRows
            self.onError = onError
        }

        /// The frame that re-opens the view from where it stands: a reconnect's resend and a retry
        /// hint's re-send both resume from the checkpoint and epoch it holds, with the signature that vouches for them.
        func resubscribeFrame(id: String) -> [String: Any]? {
            try? LunoraClient.buildShapeSubscribeFrame(
                id: id, name: name, args: args, sinceCheckpoint: checkpoint, sinceEpoch: epoch, sinceCheckpointSig: checkpointSig
            )
        }
    }

    /// Minted per INSTANCE, not per language. The shard namespaces an anonymous
    /// caller's idempotency rows by this value, so a shared constant would put
    /// every anonymous Swift client in one key space: two users calling the same
    /// mutation under the same caller-supplied id would collide, and the second
    /// write would short-circuit to the first one's cached result.
    var storedClientID = lunoraRandomID()
    var storedIdentity: String?
    var storedOfflineQueue = LunoraOfflineQueue()
    var wasEverConnected = false
    var closed = false

    /// `ProcessInfo.systemUptime` before which a flush is a no-op, set when a
    /// replay came back rate-limited and the envelope named a delay. Monotonic,
    /// so a wall-clock adjustment cannot strand a queue for hours.
    var storedFlushNotBefore: TimeInterval = 0
    var settledListeners: [(LunoraMutationSettled) -> Void] = []

    /// Identifies this client to the shard. It rides every write that carries an
    /// idempotency key, because an anonymous caller has no server-minted user id
    /// to namespace its de-duplication rows by.
    ///
    /// A fresh id is minted per instance. Pin a stable per-device one here when
    /// the offline queue is DURABLE: a write restored after a restart replays
    /// under the id that issued it, so leaving each session to mint its own means
    /// the server sees a namespace no live client answers to.
    public var clientID: String {
        get { withLock { storedClientID } }
        set { withLock { storedClientID = newValue } }
    }

    /// An opaque, stable, NON-SECRET stamp for whoever is signed in — a user id,
    /// not a bearer token. It is persisted alongside every queued write and
    /// re-checked before that write replays, so a restart cannot push one user's
    /// queued writes as another. Left nil, a write is stamped signed out. Any
    /// string is accepted.
    ///
    /// A token belongs to this identity, so it is set first: ``authToken`` is
    /// refused while this is nil, and this is refused clearing while a token is
    /// set (clear the token, then the identity). Refusing is a precondition
    /// failure, since a setter cannot throw.
    ///
    /// Changing it FROM a set value to a different one — a sign-out, or another
    /// user signing in — evicts what the previous identity left live: every
    /// query and shape subscription drops its resume cursor and epoch (the next
    /// resubscribe is a cold one), and every shape view is emptied and its
    /// `onRows` told so with `[]`. Those cursors were the previous identity's
    /// position in the changelog and those rows were what IT could see; resuming
    /// from them splices the new identity's diff onto someone else's view. A
    /// first sign-in and a same-value set evict nothing.
    public var identity: String? {
        get { withLock { storedIdentity } }
        set {
            let pending = withLock { () -> [() -> Void] in
                precondition(
                    !LunoraClient.refusesCredentials(identity: newValue, token: storedAuthToken),
                    "the identity cannot be cleared while a token is set: set `authToken` to nil first"
                )

                let previous = storedIdentity

                storedIdentity = newValue

                guard previous != nil, previous != newValue else { return [] }

                return evictSessionLocked()
            }

            for run in pending { run() }
        }
    }

    private func discardRunsLocked() {
        for entry in subscriptions.values { entry.discardRun() }
    }

    /// Drops every resume cursor and shape row, and blanks every query's displayed value; call with the
    /// lock held. Returns the callbacks for the caller to run once it has released it.
    private func evictSessionLocked() -> [() -> Void] {
        var deferred: LunoraOptimistic.Deferred = []

        for entry in subscriptions.values {
            entry.cursor = nil
            entry.epoch = nil
            entry.poisoned = false
            entry.discardRun()
            // A cached base belongs to the previous identity; a row change must not merge into it.
            entry.state.hasServerBase = false
            // What the subscriber displays is that identity's rows: blank it until the new identity's
            // snapshot arrives. Its pending layers go too: a constant override built from its rows would
            // otherwise fold onto the blank and keep displaying them. A handle whose layer is gone settles
            // as a no-op.
            entry.state.serverBase = NSNull()
            entry.state.layers.removeAll()
            LunoraOptimistic.notify(entry.state, NSNull(), &deferred)
        }

        for shape in shapes.values {
            shape.rows.removeAll()
            shape.order.removeAll()
            shape.checkpoint = nil
            shape.checkpointSig = nil
            shape.epoch = nil
        }

        return deferred + shapes.values.compactMap(\.onRows).map { onRows in { onRows([]) } }
    }

    /// The durable write queue backing ``submit(_:)``.
    public var offlineQueue: LunoraOfflineQueue {
        get { withLock { storedOfflineQueue } }
        set { withLock { storedOfflineQueue = newValue } }
    }

    public init(url: String, post: LunoraHTTPPoster? = nil, identity: String? = nil, authToken: String? = nil) {
        self.baseURL = url
        self.post = post
        self.storedIdentity = identity
        self.authToken = authToken
    }

    /// Opens the channel on a freshly opened socket, and marks the client online.
    /// The first frame is `connect`: the client id, `context` when given, and the
    /// session credential when one is set. Then comes a `whisper_subscribe` for
    /// every joined topic. Subscriptions follow via ``resendSubscriptions()``, so
    /// they always come after connect.
    ///
    /// The lock is held across these writes, so a whisper on another thread cannot
    /// write ahead of connect. A sender must never call back into the client.
    ///
    /// It also latches "has connected at least once", which is what the write
    /// queue gates on: a write made before the FIRST connect fails fast by
    /// default, so a misconfigured endpoint surfaces on the first write instead of
    /// silently filling a queue that will never flush.
    ///
    /// Returns this socket's frame handler: ``handleFrame(_:)``, except that a whisper topic
    /// refusal it reads once a later attach or a detach has replaced the socket reaches no
    /// listener and is not kept. Feed this socket's frames through it.
    @discardableResult
    public func attachSocket(_ sender: @escaping LunoraFrameSender, context: [String: Any]? = nil) -> (String) -> String? {
        let attachment = withLock { () -> Int in
            socketGeneration = credentialGeneration
            socketAttachment += 1
            retries.clear()
            clearResubscribesLocked()
            // A run cut off by a dropped or failed socket will be replayed in full.
            discardRunsLocked()
            // The rejoins below hear this socket's own verdicts.
            whisperRefusals.removeAll()
            sender(
                LunoraClient.buildConnectFrame(
                    clientID: storedClientID, context: context, token: storedSessionToken, caps: [LunoraRowDelta.pageDeltaCapability]
                )
            )

            for topic in whisperOrder {
                sender(LunoraClient.buildWhisperSubscribeFrame(topic: topic))
            }

            send = sender
            wasEverConnected = true

            return socketAttachment
        }

        return { [weak self] raw in self?.handleFrame(raw, readUnder: attachment) }
    }

    /// Forgets the sender, so subsequent writes queue rather than fail, and
    /// classifies the close that ended the socket. `closeCode` nil means no close
    /// frame.
    ///
    /// A 4001 is token expiry and always notifies ``onTokenExpired(_:)``. A 4003
    /// refuses the session credential, and notifies once per credential generation,
    /// but not for a reason of exactly "connect deadline" (a socket that never
    /// sent `connect` refused nothing), nor for a socket that opened under an
    /// earlier generation.
    public func detachSocket(closeCode: Int? = nil, reason: String? = nil) {
        let expired = withLock { () -> Bool in
            send = nil
            socketAttachment += 1
            retries.clear()
            clearResubscribesLocked()
            discardRunsLocked()
            whisperRefusals.removeAll()

            return expiryNotifiedByCloseLocked(closeCode, reason)
        }

        if expired { notifyTokenExpired() }
    }

    /// Whether this close is a token expiry; call with the lock held. A 4003
    /// refusal records the generation it notified for, so only the first one
    /// in a generation is reported.
    private func expiryNotifiedByCloseLocked(_ closeCode: Int?, _ reason: String?) -> Bool {
        if closeCode == 4001 { return true }

        guard closeCode == 4003, reason != "connect deadline" else { return false }
        guard socketGeneration == credentialGeneration, socketGeneration != lastNotifiedGeneration else { return false }

        lastNotifiedGeneration = socketGeneration

        return true
    }

    /// Registers a listener for token-expiry signals: a 4001 close, a
    /// `TOKEN_EXPIRED` error frame, and a refused session credential. The listener
    /// is expected to fetch a fresh credential and assign ``sessionToken``. Returns
    /// the handle that unregisters it.
    ///
    /// A listener that throws is contained: the others are still told, and the
    /// detach or frame that notified it carries on. The error is discarded.
    public func onTokenExpired(_ listener: @escaping () throws -> Void) -> LunoraUnsubscribe {
        let id = withLock { () -> Int in
            nextListenerID += 1
            tokenExpiredListeners.append((nextListenerID, listener))

            return nextListenerID
        }

        return { [weak self] in
            guard let self else { return }

            self.withLock { self.tokenExpiredListeners.removeAll { $0.id == id } }
        }
    }

    /// Runs the token-expiry listeners outside the lock, since one that assigns
    /// ``sessionToken`` takes the lock itself.
    private func notifyTokenExpired() {
        let listeners = withLock { tokenExpiredListeners.map { $0.listener } }

        for listener in listeners {
            try? listener()
        }
    }

    /// Whether a socket is currently attached.
    public var online: Bool { withLock { send != nil } }

    /// How many writes are waiting for the socket.
    public var pendingMutationCount: Int { withLock { storedOfflineQueue.size } }

    /// Observes every queued write's terminal verdict.
    ///
    /// This is the ONLY report a write restored from durable storage produces —
    /// its original caller did not survive the restart.
    public func onMutationSettled(_ listener: @escaping (LunoraMutationSettled) -> Void) {
        withLock { settledListeners.append(listener) }
    }

    /// Rejects every queued write so no caller waits on a dead client, and ENDS
    /// every live ``watch(_:args:shardKey:)`` — a `for await` loop over one
    /// would otherwise wait forever on a client that will never deliver again.
    /// Durable storage is untouched: the next session restores those writes.
    public func close() {
        let (queue, finishers) = withLock { () -> (LunoraOfflineQueue, [() -> Void]) in
            closed = true
            send = nil
            // Retires the last socket's attachment, so a refusal its reader drains after this reaches
            // nobody, and no listener is handed a verdict cached while it was attached.
            socketAttachment += 1
            whisperRefusals.removeAll()
            retries.clear()
            clearResubscribesLocked()
            discardRunsLocked()

            let finishers = Array(streamFinishers.values)

            streamFinishers.removeAll()

            return (storedOfflineQueue, finishers)
        }

        for finish in finishers {
            finish()
        }

        reportDiscarded(withLock { queue.clear() })
    }

    // MARK: - RPC

    /// Builds the `POST /_lunora/rpc` body. `shardKey` is omitted when nil or
    /// empty, which routes to the default shard.
    ///
    /// Empty means ABSENT, not "the shard named `\"\"`". The runtime disagrees —
    /// it takes any string as a named shard and routes `""` to its own Durable
    /// Object — while this client treats `""` and nil as one shard everywhere it
    /// matches a subscription or drains the queue (``lunoraSameShard``). Sending
    /// it split those two views: a single-call replay of a write queued with
    /// `""` landed on a different Durable Object than a BATCHED replay of the
    /// same write (``LunoraSubmit`` already omitted it), and the optimistic
    /// overlay tracked neither.
    public static func buildRPCBody(functionPath: String, args: Any?, shardKey: String? = nil) throws -> [String: Any] {
        var body: [String: Any] = [
            "args": try Wire.encode(args ?? [String: Any]()),
            "functionPath": functionPath,
        ]
        if let key = namedShard(shardKey) { body["shardKey"] = key }
        return body
    }

    /// The shard key as the wire carries it: nil for the default shard, which an
    /// empty string also names. One place, so the RPC body and the socket URL
    /// cannot drift apart again.
    static func namedShard(_ shardKey: String?) -> String? {
        guard let shardKey, !shardKey.isEmpty else { return nil }
        return shardKey
    }

    /// Returns the decoded result, or throws ``LunoraAPIError``.
    ///
    /// `status` is required for correctness, not diagnostics: `protocol/README.md`
    /// §4.2 says a non-2xx whose body carries no `error` envelope surfaces as an
    /// INTERNAL transport error. Without it a 502 with body `{"message":"…"}`
    /// returns nil and throws nothing — the caller believes its mutation committed.
    public static func parseRPCResponse(_ body: [String: Any], status: Int) throws -> Any {
        try checkRPCResponse(body, status: status)

        return try decodeResult(body["result"])
    }

    /// Throws the verdict or transport error a reply carries, if any.
    ///
    /// A CODED envelope is classified by its code alone, whatever the HTTP
    /// status: a coded 5xx is the server's verdict, terminal on the single-call
    /// path exactly as on the batch path, so a durable write's fate does not
    /// depend on how many siblings were queued with it (`protocol/README.md`
    /// §4.3). A transient code (``LunoraOfflineCode/transient``) still re-queues.
    static func checkRPCResponse(_ body: [String: Any], status: Int) throws {
        if let envelope = body["error"] as? [String: Any] {
            throw batchSlotError(envelope, fallback: "request failed")
        }

        guard (200...299).contains(status) else { throw envelopelessError(status: status) }
    }

    /// The error for a reply with no readable envelope: not JSON, not an object,
    /// or an object without an `error` envelope on a non-2xx.
    ///
    /// Such a body never came from a Lunora function — an edge error page, a WAF
    /// block, a proxy — so nothing reached the shard: transport, and transient,
    /// on both replay paths. Except a 413: that is a verdict on the REQUEST
    /// whatever its body, and an edge refuses an oversized one with its own HTML
    /// long before the worker's coded `PAYLOAD_TOO_LARGE`. Re-queued, the next
    /// flush sent the identical body into the identical refusal, forever.
    static func envelopelessError(status: Int) -> LunoraAPIError {
        if status == 413 {
            return LunoraAPIError(code: LunoraOfflineCode.payloadTooLarge, message: "HTTP 413 without an error envelope")
        }

        return LunoraAPIError(code: "INTERNAL", message: "HTTP \(status) without a readable error envelope", transient: true)
    }

    /// Decodes a success reply's `result`, as ``LunoraAPIError/wireDecodeFailed``
    /// when it does not decode — never the codec's own error, which a replay
    /// would mistake for transport and retry forever.
    static func decodeResult(_ raw: Any?) throws -> Any {
        do {
            return try Wire.decode(raw)
        } catch {
            throw LunoraAPIError(code: LunoraAPIError.wireDecodeFailed, message: "result could not be decoded: \(error)")
        }
    }

    public func query(_ functionPath: String, args: Any? = nil, shardKey: String? = nil) throws -> Any {
        try rpc(functionPath, args: args, shardKey: shardKey, mutationID: nil)
    }

    public func mutation(_ functionPath: String, args: Any? = nil, shardKey: String? = nil, mutationID: String? = nil) throws -> Any {
        try rpc(functionPath, args: args, shardKey: shardKey, mutationID: mutationID)
    }

    /// Same envelope as a mutation, but never an idempotency key: an action
    /// performs external side effects and is not replayed against the shard, so
    /// claiming mutation-style de-duplication for it would be a lie.
    public func action(_ functionPath: String, args: Any? = nil, shardKey: String? = nil) throws -> Any {
        try rpc(functionPath, args: args, shardKey: shardKey, mutationID: nil)
    }

    private func rpc(_ functionPath: String, args: Any?, shardKey: String?, mutationID: String?) throws -> Any {
        let reply = try rpcFull(functionPath, args: args, shardKey: shardKey, mutationID: mutationID)

        if let decodeError = reply.decodeError { throw decodeError }

        return reply.result
    }

    /// The CDC cursor a write committed at, echoed on a mutation's response.
    ///
    /// Nil when the call was a read, or when the shard has CDC off — the degraded
    /// case the optimistic engine falls back to one-shot behaviour for.
    public static func parseCommitCursor(_ body: [String: Any]) -> Int? {
        intValue(body["commitCursor"])
    }

    /// A JSON number as an `Int`, or nil for anything else.
    ///
    /// Booleans are excluded explicitly: `NSNumber` bridges JSON `true` to `1`, so
    /// a peer sending `"commitCursor": true` would otherwise confirm every
    /// optimistic layer at cursor 1.
    static func intValue(_ value: Any?) -> Int? {
        guard let number = value as? NSNumber, NumberKind.of(number) != .boolean else { return nil }

        // `intValue` truncates 9.5 to 9, which would resume a subscription from a position the
        // server never sent; every other port keeps a fractional or out-of-range number off the cursor.
        let double = number.doubleValue

        guard double.isFinite, double == double.rounded(.towardZero), double >= Double(Int.min), double < 9_223_372_036_854_775_808 else { return nil }

        return number.intValue
    }

    /// The server's retry hint on a subscription error, in seconds, or nil when it sent none this
    /// client can honour. Booleans are excluded for the same reason as ``intValue(_:)``.
    static func retryAfterSeconds(_ envelope: [String: Any]) -> TimeInterval? {
        guard let number = envelope["retryAfterMs"] as? NSNumber, NumberKind.of(number) != .boolean else { return nil }

        let delay = number.doubleValue

        guard delay.isFinite, delay >= 0 else { return nil }

        return min(delay, Double(lunoraMaxRetryAfterMs)) / 1000
    }

    /// An integer from a JSON value, rejecting the `Bool` that bridges to `NSNumber`.
    ///
    /// The same guard ``parseCommitCursor(_:)`` uses, reused for a batch slot's
    /// `id` and `commitCursor` so a `true` cannot be read as `1`.
    static func parseSlotID(_ value: Any?) -> Int? {
        guard let number = value as? NSNumber, NumberKind.of(number) != .boolean else { return nil }

        return number.intValue
    }

    /// Rebuilds a ``LunoraAPIError`` from a slot's or a batch's error envelope,
    /// defaulting the way ``parseRPCResponse(_:status:)`` does.
    static func batchSlotError(_ envelope: [String: Any], fallback: String) -> LunoraAPIError {
        let detail = LunoraErrorDetail(envelope)

        return LunoraAPIError(
            code: envelope["code"] as? String ?? "INTERNAL",
            message: envelope["message"] as? String ?? fallback,
            data: detail.data,
            hint: detail.hint,
            why: detail.why,
            docsUrl: detail.docsUrl
        )
    }

    /// Thrown when no ``LunoraHTTPPoster`` was configured. A configuration gap,
    /// not a verdict on the write: TRANSIENT, so a queued write — alone or in a
    /// batch — stays durably queued for a client that has one.
    static var noPoster: LunoraAPIError {
        LunoraAPIError(code: "INTERNAL", message: "no HTTP poster configured", transient: true)
    }

    /// One round-trip, keeping the echoed `commitCursor`.
    ///
    /// The cursor is what gates an optimistic overlay's removal, so it has to
    /// survive the call rather than be discarded by ``parseRPCResponse(_:status:)``.
    /// `issuingClientID` overrides this session's, so a replayed write namespaces
    /// server-side under the id that ISSUED it.
    ///
    /// A success whose `result` does not decode is RETURNED, as `decodeError`
    /// beside the commit cursor, rather than thrown: the write committed, so its
    /// overlay must still be confirmed against that cursor and a queued write
    /// settled `committed` — never retried, since a replay can only return the
    /// same undecodable result.
    ///
    /// `bearer` is the token to send: left out (`.none`), the one held now. A
    /// replay passes the token its identity gate judged the pass against — `nil`
    /// included — so a token swapped mid-flush cannot carry the rest of it.
    func rpcFull(
        _ functionPath: String,
        args: Any?,
        shardKey: String?,
        mutationID: String?,
        issuingClientID: String? = nil,
        bearer: String?? = .none
    ) throws -> (result: Any, commitCursor: Int?, decodeError: LunoraAPIError?) {
        guard let post else { throw LunoraClient.noPoster }

        var headers = ["content-type": "application/json"]
        if let token = bearer ?? authToken { headers["authorization"] = "Bearer \(token)" }

        if let mutationID {
            headers["x-lunora-mutation-id"] = mutationID
            // Rides WITH the idempotency key, never alone. An anonymous caller has
            // no server-minted user id, so the shard namespaces its de-duplication
            // rows by this client id instead; without one every anonymous client
            // shares a single key space and a colliding mutation id suppresses
            // another client's write.
            headers["x-lunora-client-id"] = issuingClientID ?? clientID
        }

        let body = try LunoraClient.buildRPCBody(functionPath: functionPath, args: args, shardKey: shardKey)
        // The body is written by ``Wire/stableStringify(_:)`` — the same writer the
        // key uses — which cannot fail and spells every number and string the way
        // `JSON.stringify` does, a lone surrogate included.
        let (status, raw) = try post(join(lunoraRPCPath), headers, Data(Wire.stableStringify(body).utf8))

        // A body that is not JSON, or JSON that is not an object (`null`, `[]`, an
        // HTML page), is the SDK's own error — never the reader's, and never a
        // silent nil result the caller takes for a committed write.
        guard let parsed = (try? LunoraJSON.parse(raw)) as? [String: Any] else {
            throw LunoraClient.envelopelessError(status: status)
        }

        try LunoraClient.checkRPCResponse(parsed, status: status)

        let cursor = LunoraClient.parseCommitCursor(parsed)

        do {
            return (try LunoraClient.decodeResult(parsed["result"]), cursor, nil)
        } catch let error as LunoraAPIError {
            return (NSNull(), cursor, error)
        }
    }

    /// POSTs one `/_lunora/rpc-batch` chunk, returning the parsed body.
    ///
    /// No `x-lunora-mutation-id` on the request: a batch is ONE transport hop
    /// carrying independent calls, so each entry carries its own idempotency key
    /// and client id in the body. A single outer header would name one write and
    /// de-duplicate the whole chunk against it.
    ///
    /// Throws only what the poster throws (transport). An unreadable body comes
    /// back EMPTY with its status, so the caller can still classify it — a 413
    /// edge page splits the batch rather than re-queuing it whole.
    /// `bearer` as for ``rpcFull(_:args:shardKey:mutationID:issuingClientID:bearer:)``.
    func rpcBatch(_ calls: [Any], bearer: String?? = .none) throws -> (status: Int, body: [String: Any]) {
        guard let post else { throw LunoraClient.noPoster }

        var headers = ["content-type": "application/json"]
        if let token = bearer ?? authToken { headers["authorization"] = "Bearer \(token)" }

        let payload = Data(Wire.stableStringify(["calls": calls]).utf8)
        // The status is returned, not discarded: a whole-batch envelope is only
        // a verdict on its entries when the shard answered, and that is what the
        // status says.
        let (status, raw) = try post(join(lunoraRPCBatchPath), headers, payload)

        return (status, (try? LunoraJSON.parse(raw)) as? [String: Any] ?? [:])
    }

    /// Projects a generated model into the dictionary tree ``Wire/encode(_:depth:)``
    /// accepts, through its `Codable` conformance — the same field names the
    /// model declares, and therefore the names the server expects.
    ///
    /// The JSON bounce is safe HERE, unlike in the Go codec's struct path,
    /// because a generated model can never contain a wire wrapper: the
    /// generator refuses to emit a typed model for any schema carrying a
    /// `v.bigint()` or `v.bytes()` (see `hasUnrepresentableWireType`), which
    /// are exactly the values a JSON round-trip would flatten.
    ///
    /// `nullablePaths` repairs the one thing that bounce loses. Synthesized
    /// `Codable` OMITS a nil property, which is right for an unset
    /// `v.optional()` — the validator rejects an explicit null — and wrong for a
    /// required `v.nullable()`, which the validator needs present holding null. A
    /// struct whose `nickname` is explicitly nil encodes to `{"id":"r1"}`, so
    /// that argument could never be sent at all. Nothing in the rendered struct
    /// tells the two apart (both are `T?`, and the generated `init` gives neither
    /// a default), so the generated call site passes the paths the SCHEMA says
    /// are required-and-nullable; see `ModelNullPaths` in
    /// `packages/codegen/src/sdk/spec.ts`.
    ///
    /// Restoring is exact rather than a guess: at a REQUIRED path an absent key
    /// can only be a nil the encoder dropped, so putting the null back is the
    /// value the caller passed.
    public static func wireValue<T: Encodable>(_ value: T, nullablePaths: [[String]] = []) throws -> Any {
        let data = try JSONEncoder().encode(value)
        let tree = try LunoraJSON.parse(data)

        return nullablePaths.isEmpty ? tree : restoreNulls(tree, nullablePaths, [])
    }

    /// Whether `candidate`'s leading segments match `path`, treating `*` — the
    /// segment standing for an array element or record value — as any key.
    private static func matchesPrefix(_ candidate: [String], _ path: [String]) -> Bool {
        for (index, segment) in path.enumerated() where candidate[index] != "*" && candidate[index] != segment {
            return false
        }

        return true
    }

    private static func restoreNulls(_ value: Any, _ paths: [[String]], _ path: [String]) -> Any {
        if let dictionary = value as? [String: Any] {
            var result: [String: Any] = [:]

            for (key, item) in dictionary {
                result[key] = restoreNulls(item, paths, path + [key])
            }

            // Put back each required-nullable key of THIS object that the encoder
            // dropped. A `*` is never restored: a record's absent key was never
            // sent, and inventing one would put a null where the caller had
            // nothing at all.
            for candidate in paths where candidate.count == path.count + 1 && matchesPrefix(candidate, path) {
                let key = candidate[path.count]

                if key != "*" && result[key] == nil {
                    result[key] = NSNull()
                }
            }

            return result
        }

        if let array = value as? [Any] {
            return array.map { restoreNulls($0, paths, path + ["*"]) }
        }

        return value
    }

    // MARK: - Frame builders

    /// The `connect` frame ``attachSocket(_:context:)`` sends first on every open.
    /// `token` is the session credential: it rides here, never in the socket URL,
    /// and is omitted when nil or empty.
    public static func buildConnectFrame(clientID: String? = nil, context: [String: Any]? = nil, token: String? = nil, caps: [String] = []) -> [String: Any] {
        var frame: [String: Any] = ["id": "connect", "type": "connect"]
        if !caps.isEmpty { frame["caps"] = caps }
        if let clientID { frame["clientId"] = clientID }
        if let context { frame["context"] = context }
        // Empty is absent, matching `wsURL` and `buildRPCBody`.
        if let token, !token.isEmpty { frame["token"] = token }
        return frame
    }

    public static func buildSubscribeFrame(
        id: String,
        functionPath: String,
        args: Any?,
        table: String? = nil,
        sinceSeq: Any? = nil,
        sinceEpoch: Any? = nil
    ) throws -> [String: Any] {
        var query: [String: Any] = [
            "args": try Wire.encode(args ?? [String: Any]()),
            "functionPath": functionPath,
            "table": table ?? functionPath,
        ]
        if let sinceSeq { query["sinceSeq"] = sinceSeq }
        if let sinceEpoch { query["sinceEpoch"] = sinceEpoch }
        return ["id": id, "query": query, "type": "subscribe"]
    }

    public static func buildUnsubscribeFrame(id: String) -> [String: Any] {
        ["id": id, "type": "unsubscribe"]
    }

    public static func buildShapeSubscribeFrame(
        id: String,
        name: String,
        args: Any? = nil,
        sinceCheckpoint: Any? = nil,
        sinceEpoch: Any? = nil,
        sinceCheckpointSig: Any? = nil
    ) throws -> [String: Any] {
        var shape: [String: Any] = ["name": name]
        if let args { shape["args"] = try Wire.encode(args) }
        var frame: [String: Any] = ["id": id, "shape": shape, "type": "shape_subscribe"]
        if let sinceCheckpoint { frame["sinceCheckpoint"] = sinceCheckpoint }
        if let sinceEpoch { frame["sinceEpoch"] = sinceEpoch }
        // The server's signature over the checkpoint, echoed unchanged: it resumes only from a checkpoint it signed for
        // this connection's claims and this shape, and re-seeds for anything else.
        if let sinceCheckpointSig { frame["sinceCheckpointSig"] = sinceCheckpointSig }
        return frame
    }

    public static func buildShapeUnsubscribeFrame(id: String) -> [String: Any] {
        ["id": id, "type": "shape_unsubscribe"]
    }

    public static func buildWhisperSubscribeFrame(topic: String) -> [String: Any] {
        ["topic": topic, "type": "whisper_subscribe"]
    }

    public static func buildWhisperUnsubscribeFrame(topic: String) -> [String: Any] {
        ["topic": topic, "type": "whisper_unsubscribe"]
    }

    public static func buildWhisperFrame(topic: String, data: Any) throws -> [String: Any] {
        ["data": try Wire.encode(data), "topic": topic, "type": "whisper"]
    }

    // MARK: - Subscriptions

    @discardableResult
    public func subscribe(
        _ functionPath: String,
        args: Any?,
        onData: ((Any) -> Void)?,
        onError: ((LunoraSubscriptionError) -> Void)? = nil,
        shardKey: String? = nil
    ) -> LunoraUnsubscribe {
        let (id, sender) = withLock { () -> (String, LunoraFrameSender?) in
            nextID += 1
            let id = "sub_\(nextID)"
            subscriptions[id] = Subscription(
                functionPath: functionPath,
                args: args,
                shardKey: shardKey,
                onData: onData,
                onError: onError
            )

            return (id, send)
        }

        if let sender, let frame = try? LunoraClient.buildSubscribeFrame(id: id, functionPath: functionPath, args: args) {
            sender(frame)
        }

        return { [weak self] in
            guard let self else { return }

            let (sender, batch) = self.withLock { () -> (LunoraFrameSender?, [[String: Any]]) in
                self.subscriptions.removeValue(forKey: id)
                self.retries.cancel(id)

                // Its frame will never be answered now, so the slot it holds goes to the next one.
                guard self.resubscribeSlots.removeValue(forKey: id) != nil else { return (self.send, []) }

                return (self.send, self.takeResubscribesLocked(now: ProcessInfo.processInfo.systemUptime))
            }

            guard let sender else { return }

            sender(LunoraClient.buildUnsubscribeFrame(id: id))
            self.sendResubscribes(sender, batch)
        }
    }

    /// One item delivered by ``watch(_:args:shardKey:)``: a value, or the
    /// subscription error the server pushed.
    ///
    /// One sequence carrying both, rather than a value stream plus an error
    /// stream: a consumer awaiting two of them can read them out of order, and
    /// the whole point of a stream is that what arrived first is delivered first.
    public enum LunoraWatchEvent {
        case value(Any)
        case failure(LunoraSubscriptionError)
    }

    /// A live query as a sequence, for `for await event in watch`.
    ///
    /// Each call opens its OWN subscription at CALL time, so a frame arriving
    /// before the loop starts is not lost. The subscription is released by
    /// ``LunoraWatch/cancel()``, by the client closing, or when the stream
    /// finishes. Leaving the loop does NOT release it: a retained stream keeps
    /// running after a `break`, so a watch that is done must be cancelled.
    ///
    /// The buffer is UNBOUNDED, so the frame dispatcher never blocks on a slow
    /// consumer; the trade is that one which stops reading without cancelling
    /// grows the buffer.
    public func watch(_ functionPath: String, args: Any? = nil, shardKey: String? = nil) -> LunoraWatch {
        var release: LunoraOnceRelease?

        let stream = AsyncStream(LunoraWatchEvent.self, bufferingPolicy: .unbounded) { continuation in
            let unsubscribe = subscribe(
                functionPath,
                args: args,
                onData: { continuation.yield(.value($0)) },
                onError: { continuation.yield(.failure($0)) },
                shardKey: shardKey
            )
            let (token, alreadyClosed) = withLock { () -> (Int, Bool) in
                nextStreamID += 1
                if !closed { streamFinishers[nextStreamID] = { continuation.finish() } }

                return (nextStreamID, closed)
            }

            // Finishing the stream runs onTermination, which runs this again: the
            // once-guard makes that second run a no-op rather than a second unsubscribe.
            let once = LunoraOnceRelease {
                unsubscribe()
                continuation.finish()
            }

            release = once

            continuation.onTermination = { [weak self] _ in
                _ = self?.withLock { self?.streamFinishers.removeValue(forKey: token) }
                once.run()
            }

            if alreadyClosed { continuation.finish() }
        }

        // The builder runs synchronously inside AsyncStream's initializer, so `release` is set.
        guard let release else { preconditionFailure("AsyncStream runs its builder synchronously") }

        return LunoraWatch(stream: stream, release: release)
    }

    /// The sequence ``watch(_:args:shardKey:)`` returns.
    ///
    /// Iterating it yields each ``LunoraWatchEvent``. ``cancel()`` is the only
    /// way to release the subscription early; it works before the first value and
    /// after the loop has started.
    public struct LunoraWatch: AsyncSequence {
        public typealias Element = LunoraWatchEvent
        public typealias AsyncIterator = AsyncStream<LunoraWatchEvent>.Iterator

        private let stream: AsyncStream<LunoraWatchEvent>
        private let release: LunoraOnceRelease

        fileprivate init(stream: AsyncStream<LunoraWatchEvent>, release: LunoraOnceRelease) {
            self.stream = stream
            self.release = release
        }

        public func makeAsyncIterator() -> AsyncIterator {
            stream.makeAsyncIterator()
        }

        /// Unsubscribes and ends the sequence. Calling it again does nothing.
        public func cancel() {
            release.run()
        }
    }

    /// Opens a partially-replicated keyed view. `onRows` fires once per applied
    /// poke with the view's full contents, in insertion order.
    @discardableResult
    public func subscribeShape(
        _ name: String,
        args: Any? = nil,
        onRows: (([Any]) -> Void)?,
        onError: ((LunoraSubscriptionError) -> Void)? = nil
    ) -> LunoraUnsubscribe {
        let (id, sender) = withLock { () -> (String, LunoraFrameSender?) in
            nextShapeID += 1
            let id = "shape_\(nextShapeID)"
            shapes[id] = ShapeSubscription(name: name, args: args, onRows: onRows, onError: onError)

            return (id, send)
        }

        if let sender, let frame = try? LunoraClient.buildShapeSubscribeFrame(id: id, name: name, args: args) {
            sender(frame)
        }

        return { [weak self] in
            guard let self else { return }

            let sender = self.withLock { () -> LunoraFrameSender? in
                self.shapes.removeValue(forKey: id)
                self.retries.cancel(id)

                return self.send
            }

            sender?(LunoraClient.buildShapeUnsubscribeFrame(id: id))
        }
    }

    /// Re-subscribes everything after a reconnect, carrying each subscription's
    /// resume cursor so the server can skip results that have not changed.
    ///
    /// BOTH registries. A resend that walks only the queries leaves every shape
    /// view subscribed to a socket that no longer exists — silently, and for the
    /// rest of the process's life.
    ///
    /// Without this the `cursor`/`epoch` tracked on every `data` frame would be
    /// write-only state and a reconnect would silently re-seed from scratch.
    public func resendSubscriptions() {
        let (sender, batch, shapeFrames) = withLock { () -> (LunoraFrameSender?, [[String: Any]], [[String: Any]]) in
            guard let sender = send else { return (nil, [], []) }

            clearResubscribesLocked()
            // Subscribe order, reversed (see `resubscribeQueue`): `sub_N` ids compare by length
            // first, then digits.
            resubscribeQueue = subscriptions.keys.sorted { ($0.count, $0) > ($1.count, $1) }

            let batch = takeResubscribesLocked(now: ProcessInfo.processInfo.systemUptime)
            let shapeFrames = shapes.compactMap { id, entry in entry.resubscribeFrame(id: id) }

            return (sender, batch, shapeFrames)
        }

        guard let sender else { return }

        sendResubscribes(sender, batch)

        for frame in shapeFrames {
            sender(frame)
        }
    }

    /// Forgets the paced re-subscribe; call with the lock held.
    private func clearResubscribesLocked() {
        resubscribeQueue.removeAll()
        resubscribeSlots.removeAll()
    }

    /// Builds the queued re-subscribes that fit in the free slots and claims a slot for each; call
    /// with the lock held.
    ///
    /// Each frame is BUILT here, at the moment it goes out, not when it was queued: it reads the
    /// `cursor`/`epoch` the frame handler writes, and an identity change can clear them while the
    /// subscription waits its turn.
    private func takeResubscribesLocked(now: TimeInterval) -> [[String: Any]] {
        var batch: [[String: Any]] = []

        while resubscribeSlots.count < LunoraClient.resubscribeConcurrency, let id = resubscribeQueue.popLast() {

            // Unsubscribed while it waited its turn: nothing to re-send.
            guard let entry = subscriptions[id] else { continue }

            let built = try? LunoraClient.buildSubscribeFrame(
                id: id,
                functionPath: entry.functionPath,
                args: entry.args,
                sinceSeq: entry.cursor,
                sinceEpoch: entry.epoch
            )

            guard let frame = built else { continue }

            // The replay re-sends the whole run from the cursor before it.
            entry.discardRun()

            // The resume cursor sits before the dropped change, so the replay re-applies it.
            // Cleared only now: a queued subscription is not replaying yet, so a delta reaching it
            // must not move the cursor past the dropped change, and a frame that failed to build
            // leaves its subscription frozen.
            entry.poisoned = false
            batch.append(frame)
            resubscribeSlots[id] = now + LunoraClient.resubscribeAckTimeout
        }

        return batch
    }

    /// Sends what `takeResubscribesLocked(now:)` built, with the lock released.
    private func sendResubscribes(_ sender: LunoraFrameSender, _ batch: [[String: Any]]) {
        guard !batch.isEmpty else { return }

        for frame in batch {
            sender(frame)
        }

        // The frames went out after the lock was released, so an unsubscribe on another thread
        // may have reached the socket first; follow it with another, or the server keeps a
        // subscription this client no longer holds.
        let dropped = withLock { batch.compactMap { $0["id"] as? String }.filter { subscriptions[$0] == nil } }

        for id in dropped {
            sender(LunoraClient.buildUnsubscribeFrame(id: id))
        }
    }

    /// Re-subscribes every query whose retry hint has come due by `now`, on the
    /// `ProcessInfo.systemUptime` clock, and returns how many frames it sent. Nothing is sent, and
    /// nothing is dropped, while no socket is attached. The caller arms its own timer for
    /// ``nextSubscriptionRetryAt``.
    ///
    /// A query re-subscribe is cold: the hint asks for a fresh snapshot, so the stored resume cursor
    /// and epoch are cleared first. A shape re-subscribes from its checkpoint and epoch.
    ///
    /// It also frees each slot of ``resendSubscriptions()``' pacing that has gone unanswered past
    /// its deadline, and sends (and counts) the queued re-subscribes that then fit. Those keep their
    /// resume cursor.
    @discardableResult
    public func retryDueSubscriptions(now: TimeInterval = ProcessInfo.processInfo.systemUptime) -> Int {
        let (sender, attachment, frames) = withLock { () -> (LunoraFrameSender?, Int, [[String: Any]]) in
            guard let sender = send else { return (nil, socketAttachment, []) }

            var frames: [[String: Any]] = []

            for id in retries.takeDue(now: now) {
                guard let entry = subscriptions[id] else {
                    // A shape view resumes from its checkpoint, as a reconnect's resend does.
                    if let frame = shapes[id]?.resubscribeFrame(id: id) {
                        frames.append(frame)
                    }

                    continue
                }

                entry.cursor = nil
                entry.epoch = nil

                if let frame = try? LunoraClient.buildSubscribeFrame(id: id, functionPath: entry.functionPath, args: entry.args) {
                    frames.append(frame)
                }
            }

            return (sender, socketAttachment, frames)
        }

        guard let sender else { return 0 }

        for frame in frames {
            sender(frame)
        }

        // The frames went out after the lock was released, so an unsubscribe on another thread
        // may have reached the socket first; follow it with another, or the server keeps a
        // subscription this client no longer holds.
        let dropped = withLock { frames.filter { subscriptions[$0["id"] as? String ?? ""] == nil && shapes[$0["id"] as? String ?? ""] == nil } }

        for frame in dropped {
            guard let id = frame["id"] as? String else { continue }

            sender(frame["type"] as? String == "shape_subscribe" ? LunoraClient.buildShapeUnsubscribeFrame(id: id) : LunoraClient.buildUnsubscribeFrame(id: id))
        }

        let batch = withLock { () -> [[String: Any]] in
            // A socket attached while the frames above were written has its own pacing, which this
            // run must neither expire nor drain onto the socket it captured.
            guard socketAttachment == attachment else { return [] }

            resubscribeSlots = resubscribeSlots.filter { $0.value > now }

            return takeResubscribesLocked(now: now)
        }

        sendResubscribes(sender, batch)

        return frames.count + batch.count
    }

    /// The earliest pending retry or paced re-subscribe deadline on the `ProcessInfo.systemUptime`
    /// clock, or nil when none is pending. The caller calls ``retryDueSubscriptions(now:)`` at or
    /// after it.
    public var nextSubscriptionRetryAt: TimeInterval? {
        withLock { (Array(retries.deadlines.values) + Array(resubscribeSlots.values)).min() }
    }

    /// The layered value one live subscription displays.
    ///
    /// Internal: no consumer needs it — the conformance suite asserts layer counts
    /// and the tracked cursor on the state a REAL frame produced, rather than on a
    /// hand-built copy of one.
    func optimisticState(_ id: String) -> LunoraOptimisticState? {
        withLock { subscriptions[id]?.state }
    }

    // MARK: - Whispers

    /// Joins `topic` and delivers its whispers to `listener`. The first listener on
    /// a topic sends `whisper_subscribe` when a socket is attached, and every attach
    /// rejoins each joined topic. The returned handle removes this listener; removing
    /// the last one sends `whisper_unsubscribe` and forgets the topic. A denied join is
    /// silent; ``whisperSubscribe(_:_:onError:)`` also hears the refusals the shard reports.
    public func whisperSubscribe(_ topic: String, _ listener: @escaping (Any) -> Void) -> LunoraUnsubscribe {
        whisperSubscribe(topic, listener, onError: nil)
    }

    /// ``whisperSubscribe(_:_:)``, with `onError` receiving the refusals the shard does
    /// report: `NOT_IMPLEMENTED` for a topic its delivery mode cannot serve, and
    /// `TOO_MANY_WHISPER_TOPICS` when the socket has used its 256 whisper authorizations
    /// (one per distinct topic joined and per distinct non-room topic sent to, since a
    /// room send is authorized on each message and takes none; a reconnect resets
    /// them), which every joined topic receives. A listener that joins a topic after
    /// this socket's `NOT_IMPLEMENTED` refusal of it is handed that refusal too;
    /// `TOO_MANY_WHISPER_TOPICS` reaches only the listeners registered when it arrives.
    ///
    /// `onError` has no default, so a two-argument call or a `whisperSubscribe(_:_:)`
    /// reference always means the overload above.
    public func whisperSubscribe(
        _ topic: String,
        _ listener: @escaping (Any) -> Void,
        onError: ((LunoraSubscriptionError) -> Void)?
    ) -> LunoraUnsubscribe {
        let refusals = WhisperRefusals()
        let (id, refusal) = withLock { () -> (Int, LunoraSubscriptionError?) in
            nextListenerID += 1
            let id = nextListenerID
            let joining = whispers[topic] == nil

            if joining { whisperOrder.append(topic) }

            whispers[topic, default: []].append((id, listener, onError, refusals))
            liveWhisperIDs.insert(id)

            if joining { send?(LunoraClient.buildWhisperSubscribeFrame(topic: topic)) }

            guard !joining, let kept = whisperRefusals[topic], kept.attachment == socketAttachment else { return (id, nil) }

            return (id, kept.error)
        }

        // Outside the lock, as every whisper onError runs.
        if let refusal, let onError { onError(refusal) }

        return { [weak self] in
            guard let self else { return }

            self.withLock {
                self.whispers[topic]?.removeAll { $0.id == id }
                self.liveWhisperIDs.remove(id)

                // Not empty, or already gone: nothing to leave, and a second call is a no-op.
                guard self.whispers[topic]?.isEmpty == true else { return }

                self.whispers.removeValue(forKey: topic)
                self.whisperOrder.removeAll { $0 == topic }
                self.whisperRefusals.removeValue(forKey: topic)
                self.send?(LunoraClient.buildWhisperUnsubscribeFrame(topic: topic))
            }

            // A refusal callback another thread started before the listener was removed runs to
            // its end before this returns, unless this leave is made inside one of this client's
            // refusal callbacks: a callback of its own room is up its own stack, and returns only
            // after this leave does. Waited for outside the client lock, which the callback may
            // need.
            if Thread.current.threadDictionary[self.refusalDepthKey] == nil {
                refusals.awaitIdle(self.whisperLeaveAwaitingRefusal)
            }
        }
    }

    /// Relays `data` to the other members of `topic`. It is not queued: with no
    /// socket attached this returns false and sends nothing. `data` is
    /// wire-encoded, so an unencodable value throws before anything is sent.
    public func whisper(_ topic: String, data: Any) throws -> Bool {
        try withLock { () throws -> Bool in
            guard let send else { return false }

            send(try LunoraClient.buildWhisperFrame(topic: topic, data: data))

            return true
        }
    }

    /// Joins the room `name` (the topic `room:<name>`) and delivers its whispers to
    /// `listener`. A room is never acknowledged, so its ``LunoraRoom/send(_:)`` may
    /// be used at once.
    public func connectRoom(_ name: String, _ listener: @escaping (Any) -> Void) -> LunoraRoom {
        connectRoom(name, listener, onError: nil)
    }

    /// ``connectRoom(_:_:)``, with `onError` as in ``whisperSubscribe(_:_:onError:)``.
    public func connectRoom(
        _ name: String,
        _ listener: @escaping (Any) -> Void,
        onError: ((LunoraSubscriptionError) -> Void)?
    ) -> LunoraRoom {
        let topic = "room:\(name)"

        return LunoraRoom(client: self, topic: topic, leave: whisperSubscribe(topic, listener, onError: onError))
    }

    /// The `onError` handlers an id-less error frame reaches. Whisper frames carry no id. The
    /// socket's authorization cap reaches every topic, whether or not the frame names one;
    /// `NOT_IMPLEMENTED` reaches the topic it names, and is kept for the listeners that join it
    /// later. A frame from a socket a newer attach or a detach has replaced reaches nobody and is
    /// not kept: the listeners registered now belong to the replacement (`readUnder` is the
    /// attachment it was read under, nil for the attached socket's). No other id-less error is a
    /// whisper verdict. Each handler runs only if its listener is still registered when its turn
    /// comes, since an earlier handler may have removed it. Caller holds the lock.
    private func whisperRefusedLocked(topic: Any?, error: LunoraSubscriptionError, readUnder: Int?) -> [(LunoraSubscriptionError) -> Void] {
        guard readUnder == nil || readUnder == socketAttachment else { return [] }

        if error.code == "TOO_MANY_WHISPER_TOPICS" {
            return whispers.values.flatMap(whisperOnErrorsWhileListening)
        }

        guard error.code == "NOT_IMPLEMENTED", let topic = topic as? String, let listeners = whispers[topic] else { return [] }

        whisperRefusals[topic] = (socketAttachment, error)

        return whisperOnErrorsWhileListening(listeners)
    }

    /// Wraps each listener's `onError` so it runs only while that listener is still registered
    /// and the socket attached now is the one it was selected under: once a newer attach has
    /// replaced that socket, its replacement rejoins every surviving listener and answers for
    /// itself. The check takes the lock, so call the results without it. The callback is counted
    /// under the same hold of the lock as the check, and a leave waits for the count after
    /// removing the listener, so no thread can leave in between and return first. Caller holds
    /// the lock.
    private func whisperOnErrorsWhileListening(_ listeners: [WhisperListener]) -> [(LunoraSubscriptionError) -> Void] {
        let attachment = socketAttachment

        return listeners.compactMap { entry in
            guard let onError = entry.onError else { return nil }

            return { [weak self] error in
                guard let self else { return }

                let current = self.withLock { () -> Bool in
                    guard self.liveWhisperIDs.contains(entry.id), self.socketAttachment == attachment else { return false }

                    entry.refusals.started()

                    return true
                }

                guard current else { return }

                let key = self.refusalDepthKey
                let depth = Thread.current.threadDictionary[key] as? Int

                Thread.current.threadDictionary[key] = (depth ?? 0) + 1

                defer {
                    if let depth {
                        Thread.current.threadDictionary[key] = depth
                    } else {
                        Thread.current.threadDictionary.removeObject(forKey: key)
                    }

                    entry.refusals.finished()
                }

                self.whisperRefusalChecked?()
                onError(error)
            }
        }
    }

    // MARK: - Inbound frames

    /// Applies one server frame and returns its type. Unknown types are ignored,
    /// per the protocol's forward-compatibility rule.
    ///
    /// It cannot throw: an error out of here ends the caller's read loop, and
    /// with it every subscription on the client. A frame that is not JSON, not an
    /// object, or not shaped like any server frame is ignored; a payload that
    /// does not decode goes to its own subscription's `onError` as
    /// `INVALID_FRAME`.
    ///
    /// The frame is taken as the attached socket's. A socket's own reader passes its frames
    /// to the handler ``attachSocket(_:context:)`` returned instead, which knows the socket
    /// they came from.
    @discardableResult
    public func handleFrame(_ raw: String) -> String? {
        handleFrame(raw, readUnder: nil)
    }

    /// `readUnder` is the attachment of the socket the frame was read from, or nil for the
    /// attached socket's.
    private func handleFrame(_ raw: String, readUnder: Int?) -> String? {
        if raw == "lunora-ping" || raw == "lunora-pong" { return nil }
        guard let frame = try? LunoraJSON.parse(raw) as? [String: Any] else {
            // Non-JSON frames are ignored by the client parser, not fatal.
            return nil
        }

        return dispatch(frame, readUnder: readUnder)
    }

    private func dispatch(_ frame: [String: Any], readUnder: Int?) -> String? {
        let kind = frame["type"] as? String
        let id = frame["id"] as? String

        // ANY frame bearing a re-sent subscription's id proves the server has taken it off its
        // plate: an `ack`, but equally the `error` that refuses it or a `data` that overtakes its
        // ack. Releasing here rather than per type keeps an unanticipated frame, or a case that
        // returns early, from stalling the drain.
        if let id {
            let (sender, batch) = withLock { () -> (LunoraFrameSender?, [[String: Any]]) in
                guard resubscribeSlots.removeValue(forKey: id) != nil, let sender = send else { return (nil, []) }

                return (sender, takeResubscribesLocked(now: ProcessInfo.processInfo.systemUptime))
            }

            if let sender { sendResubscribes(sender, batch) }
        }

        // The server answered this subscription, so a retry it was waiting on is moot. A `data`,
        // `delta`, `resume` or `settled` cancels it only once applied, below: one that cannot be
        // applied answers nothing, and the retry's snapshot is what unfreezes the subscription.
        if let id, kind == "ack" {
            withLock {
                retries.cancel(id)
            }
        }

        // Every case below looks the subscription up UNDER the lock and hands the
        // callback back out, rather than resolving `entry` once up here: the app
        // thread can unsubscribe between the lookup and the call, and `advance`
        // writes state the lock exists to protect.
        switch kind {
        case "ack": return kind
        case "data", "delta":
            // The older of two seeds of one subscription (a re-sent subscribe), landing last: applied, it
            // rolls the value and the resume cursor back. It answers nothing, so a pending retry stays
            // armed. Cursors compare only within one epoch, and only against a value the subscription holds.
            if kind == "data", let id, let seedCursor = LunoraClient.intValue(frame["cursor"]),
                let seedEpoch = frame["epoch"] as? String
            {
                let stale = withLock { () -> Bool in
                    guard let entry = subscriptions[id], entry.state.hasServerBase,
                        let held = entry.cursor as? Int, entry.epoch as? String == seedEpoch
                    else { return false }

                    return seedCursor < held
                }

                if stale { return kind }
            }

            let payload = (frame["data"] is NSNull ? nil : frame["data"]) ?? frame["delta"]
            let value: Any

            do {
                value = try Wire.decode(payload)
            } catch {
                // Scoped to the subscription it was addressed to. Throwing out of
                // here ends the caller's read loop, and with it every OTHER
                // subscription on this client — one peer's malformed payload
                // silently taking the whole socket down.
                let notices = withLock { () -> [(handler: (LunoraSubscriptionError) -> Void, code: String)] in
                    guard let id, let entry = subscriptions[id] else { return [] }

                    // A refused row change never reaches the base, so the run is dropped and the
                    // subscription frozen; a later frame must not commit past it.
                    let isDeltaFrame = kind == "delta"

                    entry.discardRun()

                    if isDeltaFrame {
                        // Already frozen: the delta is ignored, and the freeze was reported once.
                        if entry.poisoned { return [] }

                        entry.poisoned = true
                    }

                    guard let onError = entry.onError else { return [] }

                    return [(onError, isDeltaFrame ? LunoraAPIError.wireDecodeFailed : "INVALID_FRAME")]
                }

                for notice in notices {
                    notice.handler(LunoraSubscriptionError(code: notice.code, message: "frame payload could not be decoded: \(error)"))
                }

                return "error"
            }

            let deferred = withLock { () -> LunoraOptimistic.Deferred in
                guard let id, let entry = subscriptions[id] else { return [] }

                // A snapshot is authoritative; a delta behind an unmergeable change
                // is dropped whole, cursor included.
                if kind == "data" {
                    entry.poisoned = false
                    entry.discardRun()
                } else if entry.poisoned {
                    return []
                }

                // A row-change delta merges into the SERVER base, not into what the
                // user sees; the pending layers are re-folded onto the result below.
                let resolution = LunoraRowDelta.resolve(
                    kind: kind,
                    payload: value,
                    base: entry.hasPendingRun ? entry.pendingRun as Any : entry.state.serverBase,
                    hasBase: entry.hasPendingRun || entry.state.hasServerBase
                )
                guard case .value(let merged) = resolution else {
                    entry.poisoned = true
                    entry.discardRun()

                    // Reported once, when the freeze starts: an app that stays silent shows a stale list.
                    guard let onError = entry.onError else { return [] }

                    let notice = LunoraSubscriptionError(
                        code: "delta_unmergeable",
                        message: "row change could not be merged; subscription frozen until a snapshot or resubscribe"
                    )

                    return [{ onError(notice) }]
                }

                // Held, not published: neither the cursor nor the optimistic layers move until
                // the run's last frame commits it.
                if kind == "delta", frame["more"] as? Bool == true {
                    entry.pendingRun = merged
                    entry.hasPendingRun = true

                    return []
                }

                entry.discardRun()
                retries.cancel(id)
                advance(entry, frame)

                var queued: LunoraOptimistic.Deferred = []

                entry.state.serverBase = merged
                entry.state.hasServerBase = true
                // Only when the frame CARRIES one: `cursor` is optional on
                // data/delta frames, and nulling the tracked cursor strands every
                // pending layer — a later `confirm(commitCursor)` has nothing to
                // compare against, so the overlay it should have dropped stays and
                // the write renders twice.
                if let cursor = LunoraClient.intValue(frame["cursor"]) { entry.state.serverCursor = cursor }
                // Drop the overlays this frame has caught up with, then RE-FOLD the
                // rest onto the new authoritative base rather than clobbering them:
                // a still-queued write's predicted value has to survive an
                // unrelated delta on the same query.
                LunoraOptimistic.dropConfirmedLayers(entry.state, entry.state.serverCursor)
                LunoraOptimistic.notify(
                    entry.state,
                    LunoraOptimistic.fold(entry.state.serverBase, entry.state.layers),
                    &queued
                )

                return queued
            }

            LunoraClient.runDeferred(deferred)

            return kind
        case "resume", "settled":
            let deferred = withLock { () -> LunoraOptimistic.Deferred in
                guard let id, let entry = subscriptions[id] else { return [] }

                // A poisoned subscription ignores these frames too: their cursor would move
                // the resume position past the dropped row change.
                guard !entry.poisoned else { return [] }

                if kind == "resume" { entry.discardRun() }

                // A settled mid-run means the run was cut short, so the frames held so far
                // are not a complete change: advancing would resume past the rest of it. The
                // freeze keeps a later delta from committing past the dropped part.
                if kind == "settled", entry.hasPendingRun {
                    entry.discardRun()
                    entry.poisoned = true

                    return []
                }

                retries.cancel(id)
                advance(entry, frame)

                // A resume/settled frame advances the cursor without a value
                // change — but a write whose result was byte-identical for this
                // query still committed at or under this cursor, so its overlay is
                // confirmed. Sweep here too, not just on data frames, or a
                // no-visible-change write leaves its prediction on screen until
                // some unrelated write happens to produce a data frame —
                // indefinitely on a quiet query.
                if let cursor = LunoraClient.intValue(frame["cursor"]) { entry.state.serverCursor = cursor }

                guard LunoraOptimistic.dropConfirmedLayers(entry.state, entry.state.serverCursor) else { return [] }

                var queued: LunoraOptimistic.Deferred = []

                LunoraOptimistic.notify(
                    entry.state,
                    LunoraOptimistic.fold(entry.state.serverBase, entry.state.layers),
                    &queued
                )

                return queued
            }

            LunoraClient.runDeferred(deferred)

            return kind
        case "error":
            let envelope = frame["error"] as? [String: Any] ?? [:]

            // A token expiry is a session signal, not a subscription's: it notifies
            // whether or not the frame names one, and is never routed to it.
            if envelope["code"] as? String == "TOKEN_EXPIRED" {
                notifyTokenExpired()

                return kind
            }

            let detail = LunoraErrorDetail(envelope)
            let error = LunoraSubscriptionError(
                code: envelope["code"] as? String,
                message: frame["message"] as? String ?? envelope["message"] as? String ?? "subscription error",
                data: detail.data,
                hint: detail.hint,
                why: detail.why,
                docsUrl: detail.docsUrl
            )
            let handlers = withLock { () -> [(LunoraSubscriptionError) -> Void] in
                guard let id else { return whisperRefusedLocked(topic: frame["topic"], error: error, readUnder: readUnder) }

                if subscriptions[id] != nil || shapes[id] != nil {
                    let delay = LunoraClient.retryAfterSeconds(envelope)

                    if let delay {
                        // A refusal for sending frames too fast is re-sent a bounded number of times in a
                        // row, then stays reported. A late frame from a detached or closed socket must
                        // not arm a retry no sender can fire: it would sit due until the next attach,
                        // or forever.
                        retries.refuse(id, delay: delay, rateLimited: error.code == "TOO_MANY_FRAMES", armable: !closed && send != nil)
                    } else {
                        // A hint-less error ends the subscription: drop an earlier hint's retry.
                        retries.cancel(id)
                    }
                }

                return [subscriptions[id]?.onError, shapes[id]?.onError].compactMap { $0 }
            }

            for handler in handlers {
                handler(error)
            }

            return kind
        case "complete":
            // NON-DESTRUCTIVE, and that is the whole point: removing the entry
            // takes it out of the dictionary `resendSubscriptions` walks, so
            // the query froze for the life of the process across every future
            // reconnect, with nothing reported. Fan a cancellation to the
            // listener and leave the registration in place; the next reconnect
            // resubscribes it.
            let cancelled = withLock { () -> ((LunoraSubscriptionError) -> Void)? in
                guard let id else { return nil }

                return subscriptions[id]?.onError
            }

            cancelled?(
                LunoraSubscriptionError(
                    code: "SUBSCRIPTION_CANCELLED",
                    message: "subscription was cancelled by the server"
                )
            )

            return kind
        case "whisper":
            // Dropped, never raised: a frame whose topic is not a non-empty string,
            // or whose data does not decode, must not end the read loop.
            guard let topic = frame["topic"] as? String, !topic.isEmpty else { return kind }

            let listeners = withLock { whispers[topic]?.map { $0.listener } ?? [] }

            // A frame with no `data` key is a whisper carrying `undefined` (JSON drops the key): delivered as
            // null, as the reference does, because the wire decoder reads a missing key as null.
            guard !listeners.isEmpty, let value = try? Wire.decode(frame["data"]) else { return kind }

            for listener in listeners {
                listener(value)
            }

            return kind
        case "pokeStart":
            withLock {
                if let pokeID = frame["pokeId"] as? String {
                    if pokes[pokeID] == nil { pokeOrder.append(pokeID) }

                    pokes[pokeID] = PokeBuffer(
                        epoch: LunoraClient.present(frame["epoch"]),
                        baseCheckpoint: LunoraClient.present(frame["baseCheckpoint"])
                    )

                    // Evict oldest-first at the cap; a poke that old is no
                    // longer going to see its `pokeEnd`.
                    while pokeOrder.count > lunoraMaxPendingPokes {
                        pokes.removeValue(forKey: pokeOrder.removeFirst())
                    }
                }
            }

            return kind
        case "pokePart":
            bufferPokePart(frame)
            return kind
        case "pokeEnd":
            applyPoke(frame)
            return kind
        default: return kind
        }
    }

    private func advance(_ entry: Subscription, _ frame: [String: Any]) {
        // Only an INTEGER cursor is a cursor. A string or a null one resent
        // verbatim asked the server to resume from `"9"`.
        if let cursor = LunoraClient.intValue(frame["cursor"]) { entry.cursor = cursor }
        if let epoch = frame["epoch"] { entry.epoch = epoch }
    }

    /// Parts buffer until `pokeEnd`: a poke is an atomic batch, so applying them
    /// as they arrive would expose a torn view, and a socket dropping mid-poke
    /// would leave it permanently half-applied.
    private func bufferPokePart(_ frame: [String: Any]) {
        withLock {
            guard let pokeID = frame["pokeId"] as? String,
                let shapeID = frame["shapeId"] as? String,
                // A part for an unknown poke is dropped: without its pokeStart
                // there is no batch to join, and guessing applies a fragment.
                pokes[pokeID] != nil
            else { return }

            let operations = (frame["rowsPatch"] as? [Any] ?? []).compactMap { $0 as? [String: Any] }
            if pokes[pokeID]?.parts[shapeID] == nil { pokes[pokeID]?.partOrder.append(shapeID) }
            pokes[pokeID]?.parts[shapeID, default: []].append(contentsOf: operations)

            // Recorded sticky (never cleared) so a server that splits one seed across
            // several parts still replaces rather than merges. `reset` is the ONLY
            // signal: a missing `baseCheckpoint` does not imply a seed, and a
            // retention re-seed arrives with the epoch unchanged.
            if frame["reset"] as? Bool == true { pokes[pokeID]?.resets.insert(shapeID) }

            if let signature = frame["checkpointSig"] as? String { pokes[pokeID]?.sigs[shapeID] = signature }

            if let base = LunoraClient.present(frame["baseCheckpoint"]) ?? pokes[pokeID]?.baseCheckpoint {
                pokes[pokeID]?.bases[shapeID] = base
            }
        }
    }

    /// A frame field that is actually there: absent and JSON null are both unset.
    static func present(_ value: Any?) -> Any? {
        guard let value, !(value is NSNull) else { return nil }

        return value
    }

    /// Whether two set wire values differ, compared by their JSON spelling.
    static func differ(_ left: Any, _ right: Any) -> Bool { Wire.stableStringify(left) != Wire.stableStringify(right) }

    /// Applies a buffered poke, WHOLE or not at all per shape.
    ///
    /// Every row a shape's part carries is decoded BEFORE its view is touched.
    /// Decoding mid-apply cleared a reset shape's view and then threw out of the
    /// read loop on the bad row — the view half-applied or empty, and nothing
    /// reported. A shape with an undecodable row keeps its view, checkpoint and
    /// epoch exactly as they were (so the next resume asks for the same rows
    /// again) and its `onError` hears `WIRE_DECODE_FAILED`; every other shape in
    /// the poke applies as usual.
    ///
    /// A part that is not a reset is refused, too, when it was computed against
    /// a view this client does not hold: its base checkpoint differs from the
    /// shape's, or the poke's epoch from the shape's. Splicing it on would lose
    /// the rows of a refused poke for good (the server believes it delivered
    /// them), so the view is dropped, its checkpoint and epoch cleared, `onRows`
    /// told `[]`, and a COLD `shape_subscribe` sent so the server re-seeds it.
    private func applyPoke(_ frame: [String: Any]) {
        typealias Delivery = (([Any]) -> Void, [Any])
        typealias Refusal = ((LunoraSubscriptionError) -> Void, String)

        // The view is mutated under the lock; callbacks fire after it is
        // released, with the row snapshot taken while still holding it — so a
        // callback sees one consistent poke even if the next one lands
        // mid-delivery.
        let (deliveries, refusals, reseeds, sender) = withLock { () -> ([Delivery], [Refusal], [[String: Any]], LunoraFrameSender?) in
            guard let pokeID = frame["pokeId"] as? String, let buffer = pokes.removeValue(forKey: pokeID) else { return ([], [], [], nil) }

            // Drop it from the eviction order too, or that array grows a stale
            // entry per completed poke and stops tracking the map.
            pokeOrder.removeAll { $0 == pokeID }

            var deliveries: [Delivery] = []
            var refusals: [Refusal] = []
            var reseeds: [[String: Any]] = []

            for shapeID in buffer.partOrder {
                guard let operations = buffer.parts[shapeID], let shape = shapes[shapeID] else { continue }

                // Decoded up front: (key, nil) is a delete, (key, value) an upsert.
                var decoded: [(String, Any?)] = []

                do {
                    for operation in operations {
                        guard let key = operation["key"] as? String else { continue }

                        if operation["op"] as? String == "delete" {
                            decoded.append((key, nil))
                            continue
                        }

                        // A value-less upsert is membership-only; it must not
                        // blank an existing row.
                        guard let value = operation["value"], !(value is NSNull) else { continue }

                        decoded.append((key, try Wire.decode(value)))
                    }
                } catch {
                    if let onError = shape.onError { refusals.append((onError, "\(error)")) }

                    continue
                }

                let epochForked = buffer.epoch.map { poke in shape.epoch.map { LunoraClient.differ(poke, $0) } ?? false } ?? false
                let baseDiverged = buffer.bases[shapeID].map { base in shape.checkpoint.map { LunoraClient.differ(base, $0) } ?? false } ?? false

                if !buffer.resets.contains(shapeID), epochForked || baseDiverged {
                    shape.rows.removeAll()
                    shape.order.removeAll()
                    shape.checkpoint = nil
                    shape.checkpointSig = nil
                    shape.epoch = nil

                    if let onRows = shape.onRows { deliveries.append((onRows, [])) }
                    if let cold = try? LunoraClient.buildShapeSubscribeFrame(id: shapeID, name: shape.name, args: shape.args) {
                        reseeds.append(cold)
                    }

                    continue
                }

                // A reset part is the shape's complete membership, so it is
                // authoritative on its own: drop what we hold before applying it.
                // `.global()` shapes re-seed in full on EVERY reconnect and an
                // op-log shape past changelog retention does too, so without this
                // a row deleted while the socket was down is never removed.
                if buffer.resets.contains(shapeID) {
                    shape.rows.removeAll()
                    shape.order.removeAll()
                }

                // Deleted slots are counted per key and dropped from `order` in one pass after the
                // ops: removing each as it goes would scan the whole view per delete. A key set again
                // after its delete is appended, so its stale slots always come before the live one.
                var stale: [String: Int] = [:]

                for (key, value) in decoded {
                    guard let value else {
                        if shape.rows.removeValue(forKey: key) != nil {
                            stale[key, default: 0] += 1
                        }
                        continue
                    }

                    if shape.rows[key] == nil { shape.order.append(key) }
                    shape.rows[key] = value
                }

                if !stale.isEmpty {
                    var kept: [String] = []
                    kept.reserveCapacity(shape.order.count)

                    for key in shape.order {
                        if let count = stale[key], count > 0 {
                            stale[key] = count - 1
                        } else {
                            kept.append(key)
                        }
                    }

                    shape.order = kept
                }

                if let checkpoint = LunoraClient.present(frame["checkpoint"]) {
                    shape.checkpoint = checkpoint
                    // The signature vouches for this checkpoint alone: a poke that carries none leaves nothing to echo.
                    shape.checkpointSig = buffer.sigs[shapeID]
                }
                if let epoch = LunoraClient.present(frame["epoch"]) { shape.epoch = epoch }

                if let onRows = shape.onRows {
                    deliveries.append((onRows, shape.order.compactMap { shape.rows[$0] }))
                }
            }

            return (deliveries, refusals, reseeds, send)
        }

        for (onError, reason) in refusals {
            onError(LunoraSubscriptionError(code: LunoraAPIError.wireDecodeFailed, message: "poke row could not be decoded: \(reason)"))
        }

        if let sender {
            for cold in reseeds {
                sender(cold)
            }
        }

        for (onRows, rows) in deliveries {
            onRows(rows)
        }
    }

    // MARK: - URLs

    /// The socket URL: the origin with its scheme swapped, plus the shard and
    /// admin-ticket query parameters when present. `wsTicket` is the ephemeral
    /// admin sub-token; the session credential never rides the URL —
    /// ``attachSocket(_:context:)`` carries it, in `connect`.
    public func wsURL(shardKey: String? = nil, wsTicket: String? = nil) -> String {
        var endpoint = join(lunoraWSPath)
        if endpoint.hasPrefix("https://") {
            endpoint = "wss://" + endpoint.dropFirst("https://".count)
        } else if endpoint.hasPrefix("http://") {
            endpoint = "ws://" + endpoint.dropFirst("http://".count)
        }

        var params: [String] = []
        // Empty is absent, matching `buildRPCBody` — see its comment.
        if let key = LunoraClient.namedShard(shardKey) { params.append("shard=\(percentEncode(key))") }
        if let wsTicket { params.append("token=\(percentEncode(wsTicket))") }
        if params.isEmpty { return endpoint }

        return endpoint + (endpoint.contains("?") ? "&" : "?") + params.joined(separator: "&")
    }

    private func percentEncode(_ value: String) -> String {
        value.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? value
    }

    /// Runs the notifications queued while the lock was held.
    static func runDeferred(_ deferred: LunoraOptimistic.Deferred) {
        for call in deferred {
            call()
        }
    }

    private func join(_ path: String) -> String {
        (baseURL.hasSuffix("/") ? String(baseURL.dropLast()) : baseURL) + path
    }
}

/// `dump(client)` reflects every stored property by default — the bearer token
/// included, into whatever log the dump lands in. The mirror names the token's
/// presence and never its value.
extension LunoraClient: CustomReflectable {
    public var customMirror: Mirror {
        Mirror(
            self,
            children: [
                "url": baseURL,
                "authToken": authToken == nil ? "nil" : "<redacted>",
                "sessionToken": sessionToken == nil ? "nil" : "<redacted>",
            ],
            displayStyle: .class
        )
    }
}
