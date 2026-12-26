package dev.lunora;

import dev.lunora.Offline.OfflineQueue;
import dev.lunora.Optimistic.QueryEntry;
import dev.lunora.Submit.FlushReport;
import dev.lunora.Submit.MutationOutcome;
import dev.lunora.Submit.MutationSettled;
import dev.lunora.Submit.SubmitOptions;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Consumer;
import java.util.function.Supplier;

/**
 * A Lunora deployment client.
 *
 * <p>The HTTP poster and the socket frame sender are injected rather than assumed, so the
 * conformance suite runs with no network and a consumer keeps its own HTTP stack, timeouts and
 * WebSocket library instead of inheriting ours.
 */
public final class Client {
    /** The single endpoint every query/mutation/action posts to. */
    public static final String RPC_PATH = "/_lunora/rpc";

    /** Where a flush of two or more queued writes goes: one hop carrying independent calls. */
    public static final String RPC_BATCH_PATH = "/_lunora/rpc-batch";

    /** The live-subscription endpoint. */
    public static final String WS_PATH = "/_lunora/ws";

    /**
     * How many un-applied poke buffers to retain before evicting the oldest. A buffer is only
     * released at its {@code pokeEnd}; a socket that drops mid-poke never sends one, so without a
     * bound the abandoned buffers accumulate for the life of the client — one per reconnect, and
     * unbounded against a peer that opens pokes it never closes. Concurrent in-flight pokes number
     * in the low single digits, so this is far above any legitimate working set.
     */
    public static final int MAX_PENDING_POKES = 64;

    /**
     * How many re-sent {@code subscribe} frames a reconnect keeps unanswered at once before it
     * waits for a reply. Each one runs its query server-side to build a snapshot, and most land on
     * the one default-shard Durable Object, so an unpaced burst can knock it over
     * (RESUBSCRIBE_CONCURRENCY in packages/client/src/client-tuning.ts, issue #796).
     */
    public static final int RESUBSCRIBE_CONCURRENCY = 3;

    /**
     * How long an unanswered re-subscribe holds its slot before the next one goes out without it. A
     * slot no reply ever frees would stop every queued re-subscribe until the next reconnect, which
     * is worse than the burst the pacing avoids.
     */
    public static final long RESUBSCRIBE_ACK_TIMEOUT_NANOS = 10_000_000_000L;

    /**
     * Which RPC method a call dispatches to. Generated code emits these constants rather than raw
     * strings, so a typo in a target template is a compile error instead of a read silently sent
     * over the write path.
     */
    public enum Verb {
        QUERY,
        MUTATION,
        ACTION
    }

    /** Performs one POST. */
    public interface HttpPoster {
        Response post(String url, Map<String, String> headers, byte[] body);
    }

    /** One HTTP response: the status matters, see {@link #parseRpcResponse}. */
    public record Response(int status, String body) {}

    /** Writes one JSON frame to an open socket. */
    public interface FrameSender {
        void send(Map<String, Object> frame);
    }

    /**
     * Applies one frame read from the socket it was returned for; see {@link #attachSocketHandler}.
     */
    public interface FrameHandler {
        String handle(String raw);
    }

    /** A coded error from an RPC error envelope. */
    public static class ApiException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        public final String code;
        public final transient Object data;

        /**
         * The server's advice for a reader, each null when the envelope carried none or one of the
         * wrong type. A hint sent as a list of lines is one string, the lines joined by a newline.
         */
        public final String hint;

        public final String why;
        public final String docsUrl;

        /**
         * Whether the call reached no verdict: a reply carrying no readable error envelope at all
         * (an edge error page, a WAF block, a proxy, a body that is not a JSON object) — except a
         * 413, which is a verdict on the request whatever its body.
         *
         * <p>Set where the reply's SHAPE is still in scope, because nothing downstream can recover
         * it: {@code code} alone cannot tell an {@code INTERNAL} the function returned from the
         * {@code INTERNAL} this client synthesises for a body that never came from one. A CODED
         * envelope never sets it, whatever its HTTP status: the server reached a verdict, and its
         * code alone classifies it (see {@link Submit#isTransient}).
         */
        public final boolean transientFailure;

        public ApiException(String code, String message, Object data, boolean transientFailure) {
            this(code, message, data, transientFailure, ErrorDetail.NONE);
        }

        ApiException(
                String code,
                String message,
                Object data,
                boolean transientFailure,
                ErrorDetail detail) {
            super(message);
            this.code = code;
            this.data = data;
            this.transientFailure = transientFailure;
            this.hint = detail.hint();
            this.why = detail.why();
            this.docsUrl = detail.docsUrl();
        }
    }

    /**
     * A subscription-scoped error the server pushed. {@code data} is the wire-decoded {@code data}
     * of the frame; {@code hint}, {@code why} and {@code docsUrl} are as on {@link ApiException}.
     */
    public record SubscriptionError(
            String code, String message, Object data, String hint, String why, String docsUrl) {
        public SubscriptionError(String code, String message) {
            this(code, message, null, null, null, null);
        }
    }

    /**
     * The {@code hint}, {@code why} and {@code docsUrl} an error envelope or frame carries. A field
     * of the wrong type is absent rather than an error: it is advice for a reader, and a malformed
     * one must not hide the code.
     */
    record ErrorDetail(String hint, String why, String docsUrl) {
        static final ErrorDetail NONE = new ErrorDetail(null, null, null);

        static ErrorDetail of(Map<?, ?> envelope) {
            String hint = envelope.get("hint") instanceof String text ? text : null;

            if (envelope.get("hint") instanceof List<?> lines
                    && lines.stream().allMatch(line -> line instanceof String)) {
                hint = String.join("\n", lines.stream().map(String.class::cast).toList());
            }

            return new ErrorDetail(
                    hint,
                    envelope.get("why") instanceof String text ? text : null,
                    envelope.get("docsUrl") instanceof String text ? text : null);
        }
    }

    /**
     * The code every port reports for a frame whose payload will not decode. Shared spelling
     * matters: this reaches the consumer's {@code onError}, which switches on it.
     */
    public static final String CODE_INVALID_FRAME = "INVALID_FRAME";

    /**
     * The code of the {@link ApiException} a call raises when the server answered SUCCESS but its
     * {@code result} does not decode. The write behind it committed: a replay settles it {@code
     * COMMITTED} carrying this error rather than retrying a result that can only come back the
     * same.
     */
    public static final String CODE_WIRE_DECODE_FAILED = "WIRE_DECODE_FAILED";

    /** The error code the server sends when the session credential has expired. */
    private static final String CODE_TOKEN_EXPIRED = "TOKEN_EXPIRED";

    /** Close code: the session has expired. */
    private static final int CLOSE_TOKEN_EXPIRED = 4001;

    /** Close code: the server refused the credential, or no {@code connect} arrived in time. */
    private static final int CLOSE_REFUSED = 4003;

    /** The 4003 reason for a socket that never sent {@code connect}: it refused no credential. */
    private static final String CONNECT_DEADLINE = "connect deadline";

    /**
     * A success whose {@code result} would not decode. It keeps the commit cursor the reply echoed,
     * because the write DID commit and its optimistic overlay confirms against that cursor.
     */
    static final class ResultDecodeException extends ApiException {
        private static final long serialVersionUID = 1L;

        final transient Long commitCursor;

        ResultDecodeException(RuntimeException cause, Long commitCursor) {
            super(
                    CODE_WIRE_DECODE_FAILED,
                    "result does not decode: " + cause.getMessage(),
                    null,
                    false);
            this.commitCursor = commitCursor;
        }
    }

    private final String baseUrl;
    private final HttpPoster poster;

    /**
     * Volatile so an app thread can rotate the token while a socket reader is mid-frame. Behind a
     * setter because, with no identity set, changing it is a change of user: see {@link
     * #authToken(String)}.
     */
    private volatile String authToken;

    /**
     * The session credential, sent as {@code connect.token} on every socket open. A provider so the
     * value is read fresh on each reconnect; it never enters the socket URL. Written under {@link
     * #lock} together with {@link #credentialGeneration}.
     */
    private volatile Supplier<String> wsTokenProvider;

    /**
     * Bumped on every {@link #wsToken} call. A refused credential is reported once per generation,
     * so a new credential re-arms the report. Guarded by {@link #lock}.
     */
    private int credentialGeneration;

    /** The generation the open socket was attached under. Guarded by {@link #lock}. */
    private int socketGeneration;

    /**
     * The generation a 4003 refusal was last reported for; -1 before the first. Guarded by {@link
     * #lock}.
     */
    private int refusedGeneration = -1;

    /** The {@link #onTokenExpired} listeners. Guarded by {@link #lock}. */
    private final List<Registration<Runnable>> tokenExpiredListeners = new ArrayList<>();

    /**
     * Topics whose join write failed, so the next listener on them sends the join again. Guarded by
     * {@link #lock}.
     */
    private final Set<String> unjoinedTopics = new LinkedHashSet<>();

    /** The {@link #whisperSubscribe} listeners, per topic. Guarded by {@link #lock}. */
    private final Map<String, List<WhisperRegistration>> whisperListeners = new LinkedHashMap<>();

    /**
     * The refusal each joined topic got, with the attach generation of the socket that gave it. A
     * later listener on the topic sends no join of its own, so it would never hear the verdict
     * without it. Guarded by {@link #lock}.
     */
    private final Map<String, WhisperRefusal> whisperRefusals = new HashMap<>();

    private record WhisperRefusal(long generation, SubscriptionError error) {}

    /**
     * Each topic's latest join write, as an identity: replaced before every join write and dropped
     * when one fails. A held topic refusal reaches only the attempt it arrived during, since a
     * failed join can leave listeners on the same list for a retry that gets its own verdict.
     * Guarded by {@link #lock}.
     */
    private final Map<String, Object> whisperJoinAttempts = new HashMap<>();

    /**
     * Test seam, null otherwise: runs between a whisper refusal's {@code active} check and its
     * {@code onError}, on the thread delivering the refusal.
     */
    Runnable whisperRefusalChecked;

    /**
     * Test seam, null otherwise: runs when a whisper leave finds a refusal callback running on its
     * registration on another thread, just before it waits for that callback.
     */
    Runnable whisperLeaveAwaitingRefusal;

    /**
     * How many of this client's refusal callbacks are running on the current thread, null for none.
     * A leave made inside one does not wait for refusal callbacks on other threads: two callbacks
     * that each close the other's room would wait for each other.
     */
    private final ThreadLocal<Integer> whisperRefusalDepth = new ThreadLocal<>();

    /** The ephemeral admin ticket, sent as {@code ?token=} on the socket URL by {@link #wsUrl}. */
    private volatile Supplier<String> wsTicketProvider;

    /**
     * Guards every field below, and the {@code cursor}/{@code epoch}/row state hanging off {@link
     * Subscription} and {@link Shape}.
     *
     * <p>Two threads normally drive this client: a socket reader calling {@link #handleFrame} and
     * the app thread calling {@link #subscribe}. A {@link LinkedHashMap} resized from both corrupts
     * silently — its Go equivalent is what made this visible, because Go answers the same race with
     * an unrecoverable fatal error rather than a wrong answer.
     *
     * <p>Frames and user callbacks are dispatched OUTSIDE the lock: a sender writes a socket the
     * consumer owns, and holding the lock across a callback would let one slow consumer stall the
     * socket reader.
     */
    final Object lock = new Object();

    /**
     * Per thread, the frames a sender handed {@link #handleFrame} from inside a write made holding
     * {@link #lock}, applied by {@link #applyHeldFrames} once the thread releases it.
     */
    private final ThreadLocal<Deque<Runnable>> heldFrames =
            ThreadLocal.withInitial(ArrayDeque::new);

    FrameSender sender;

    /**
     * Bumped by every attach and detach, so an attach whose connect is still going out can tell it
     * was superseded.
     */
    private long attachGeneration;

    private final Map<String, Subscription> subscriptions = new LinkedHashMap<>();

    /** The re-subscribes a retry hint asked for, per query or shape id. Guarded by {@code lock}. */
    private final RetryBook retries = new RetryBook();

    /**
     * How many times in a row a subscribe refused for sending frames too fast is re-sent at the
     * server's hint before the refusal stays reported and nothing more is sent.
     */
    public static final int MAX_RATE_LIMIT_RETRIES = 5;

    /**
     * The one owner of the re-subscribes a retry hint asked for: the {@link System#nanoTime}
     * deadline of each, and how many {@code TOO_MANY_FRAMES} refusals in a row were answered by a
     * re-send, which bounds them. The two end together ({@link #cancel}), so no caller clears one
     * and forgets the other. Only a deadline that fires keeps its count, because the refusal it
     * re-sends has not been answered yet.
     */
    private static final class RetryBook {
        final Map<String, Long> deadlines = new HashMap<>();
        private final Map<String, Integer> refusals = new HashMap<>();

        /** The id was answered, unsubscribed or is sent anew. */
        void cancel(String id) {
            deadlines.remove(id);
            refusals.remove(id);
        }

        /** The socket changed or the client closed. */
        void clear() {
            deadlines.clear();
            refusals.clear();
        }

        /**
         * Records a refusal carrying a hint. A rate limit's retries used up leave the refusal
         * reported and drop any pending retry. {@code armable} is false when no sender is attached,
         * so a late frame from a detached socket arms nothing.
         */
        void refuse(String id, long delayNanos, boolean rateLimited, boolean armable) {
            if (rateLimited && refusals.merge(id, 1, Integer::sum) > MAX_RATE_LIMIT_RETRIES) {
                deadlines.remove(id);
                return;
            }

            if (armable) {
                deadlines.put(id, System.nanoTime() + delayNanos);
            }
        }

        /** Puts back a retry taken but not sent; a newer hint recorded meanwhile wins. */
        void restore(String id, long deadline) {
            deadlines.putIfAbsent(id, deadline);
        }

        /** Removes and returns the ids due at {@code nowNanos}, keeping their counts. */
        List<String> takeDue(long nowNanos) {
            List<String> due = new ArrayList<>();

            for (Map.Entry<String, Long> retry : deadlines.entrySet()) {
                if (retry.getValue() - nowNanos <= 0) {
                    due.add(retry.getKey());
                }
            }

            deadlines.keySet().removeAll(due);

            return due;
        }
    }

    /**
     * Query subscription ids a reconnect has yet to re-send, in order, and the ones it has sent and
     * not yet heard back about, each with the {@link System#nanoTime} deadline after which it stops
     * holding a slot. See {@link #resendSubscriptions}. Guarded by {@code lock}.
     */
    private final ArrayDeque<String> resubscribeQueue = new ArrayDeque<>();

    private final Map<String, Long> resubscribeSlots = new LinkedHashMap<>();

    private final Map<String, Shape> shapes = new LinkedHashMap<>();
    private final Map<String, PokeBuffer> pokes = new LinkedHashMap<>();

    /** The streams {@link #close} ends. */
    private final Set<Watch> streams = new LinkedHashSet<>();

    private int nextId;
    private int nextShapeId;

    private static final class Subscription {
        final String functionPath;
        final Object args;

        /**
         * The stable wire key of {@code args}, computed once at subscribe time so a write's
         * optimistic targeting can compare without re-serialising every subscription's args on
         * every write.
         */
        final String argsKey;

        final String shardKey;
        final Consumer<Object> onData;
        final Consumer<SubscriptionError> onError;
        Object cursor;
        Object epoch;

        /**
         * Whether the server has sent this subscription a value (a null one counts), which is what
         * gives {@link #cursor} something to be older than.
         */
        boolean holdsValue;

        /**
         * Set by a row change that could not be merged into the held base. While set, delta frames
         * are ignored entirely (no cursor advance); a data frame or a resubscribe clears it.
         */
        boolean poisoned;

        /**
         * The server base with the frames of an unfinished {@code more} run merged in. Row changes
         * in a run build on it rather than on the committed base, but nothing is published and the
         * resume position stays put until the run's last frame: a drop mid-run must replay the
         * whole run from the cursor before it.
         */
        Object heldBase;

        boolean holding;

        /** The displayed value and its optimistic overlays. See {@link Optimistic}. */
        final Optimistic.State state = new Optimistic.State(null);

        Subscription(
                String functionPath,
                Object args,
                String shardKey,
                Consumer<Object> onData,
                Consumer<SubscriptionError> onError) {
            this.functionPath = functionPath;
            this.args = args;
            this.argsKey =
                    Key.stableWireKey(args == null ? new LinkedHashMap<String, Object>() : args);
            this.shardKey = shardKey;
            this.onData = onData;
            this.onError = onError;

            if (onData != null) {
                state.callbacks.add(onData);
            }
        }
    }

    /**
     * One in-flight poke: the row ops buffered per shape, plus the shapes whose part carried {@code
     * reset: true}.
     *
     * <p>The flag is tracked per SHAPE, not per poke: one poke can re-seed one shape while
     * delivering an ordinary diff to another on the same socket.
     */
    private static final class PokeBuffer {
        final Map<String, List<Map<String, Object>>> parts = new LinkedHashMap<>();

        /**
         * Shapes whose {@code rowsPatch} is the shape's COMPLETE membership rather than a diff, so
         * the view has to be dropped before it is applied. A seed carries inserts only, so merging
         * one leaves every row that left the shape while the socket was down on screen for the life
         * of the client.
         */
        final Set<String> resets = new LinkedHashSet<>();

        /**
         * The checkpoint each shape's diff was computed against: its part's {@code baseCheckpoint},
         * else the {@code pokeStart}'s.
         */
        final Map<String, Object> bases = new LinkedHashMap<>();

        /**
         * The server's signature over the checkpoint this poke ends at, per shape, where one was
         * sent.
         */
        final Map<String, String> sigs = new LinkedHashMap<>();

        /** The {@code pokeStart}'s {@code baseCheckpoint}, the default for every part. */
        final Object startBase;

        /** The {@code pokeStart}'s epoch, or null. */
        final String epoch;

        PokeBuffer(Object startBase, String epoch) {
            this.startBase = startBase;
            this.epoch = epoch;
        }
    }

    private static final class Shape {
        /**
         * The shape's name and args, kept so {@link #resendSubscriptions} can rebuild its subscribe
         * frame. Without them a reconnect has nothing to re-subscribe WITH, and every shape view
         * goes silent for the life of the client.
         */
        final String name;

        final Object args;

        final Map<String, Object> rows = new LinkedHashMap<>();
        final Consumer<List<Object>> onRows;
        final Consumer<SubscriptionError> onError;
        Object checkpoint;

        /** The server's signature over {@link #checkpoint}, opaque here: it is only handed back. */
        Object checkpointSig;

        Object epoch;

        /**
         * The frame that re-opens the view from where it stands: a reconnect's resend and a retry
         * hint's re-send both resume from the checkpoint and epoch it holds, with the signature
         * that vouches for them.
         */
        Map<String, Object> resubscribeFrame(String id) {
            return buildShapeSubscribeFrame(id, name, args, checkpoint, epoch, checkpointSig);
        }

        Shape(
                String name,
                Object args,
                Consumer<List<Object>> onRows,
                Consumer<SubscriptionError> onError) {
            this.name = name;
            this.args = args;
            this.onRows = onRows;
            this.onError = onError;
        }
    }

    /**
     * Identifies this client to the shard. It rides every write that carries an idempotency key,
     * because an anonymous caller has no server-minted user id to namespace its de-duplication rows
     * by.
     *
     * <p>Minted PER INSTANCE, from the same generator that mints mutation ids. A per-language
     * constant would put every anonymous client in the process — and in every other process running
     * this SDK — into ONE de-duplication namespace: two signed-out users calling the same mutation
     * with the same caller-supplied mutation id would collide, and the second write would
     * short-circuit to the first user's cached result without ever running.
     *
     * <p>Assign it to pin a stable per-device id, which a consumer using a DURABLE offline queue
     * should do: a write replays under the id that ISSUED it, so an id that changes every process
     * start makes each restored write its own namespace.
     */
    public volatile String clientId = Offline.randomId();

    /**
     * An opaque, stable, NON-SECRET stamp for whoever is signed in — a user id, not a bearer token.
     * It is persisted alongside every queued write and re-checked before that write replays, so a
     * restart cannot push one user's queued writes as another. It is set before {@link
     * #authToken(String)}: a token without an identity is refused, and an identity is not cleared
     * while a token is set. Any string is accepted.
     *
     * <p>Behind a setter because changing it is not just a store: see {@link #identity(String)}.
     */
    private volatile String identity;

    /** Who is signed in, as last set by {@link #identity(String)}; null when signed out. */
    public String identity() {
        return identity;
    }

    /**
     * Sets who is signed in. Changing it FROM a set value to a different one (another user, or
     * signed out) evicts the previous identity's session: every query and shape subscription drops
     * its resume cursor and epoch, so the next resubscribe is a cold one, and every shape view is
     * emptied with its callback told ({@code []}).
     *
     * <p>Those cursors were the previous identity's position in the changelog and those rows were
     * the rows IT could see; resuming from them under the new identity asks the server for a diff
     * against a view this identity never held and splices it onto someone else's rows. A first
     * sign-in (from unset) and re-asserting the same identity evict nothing.
     */
    public void identity(String next) {
        List<Delivery> deliveries = new ArrayList<>();
        List<Runnable> blanked = new ArrayList<>();

        synchronized (lock) {
            if (next == null && authToken != null) {
                throw new IllegalStateException(
                        "the identity cannot be cleared while a token is set: call authToken(null)"
                                + " first");
            }

            String previous = identity;

            identity = next;

            if (previous == null || previous.equals(next)) {
                return;
            }

            evictSession(deliveries, blanked);
        }

        blanked.forEach(Runnable::run);

        for (Delivery delivery : deliveries) {
            delivery.onRows().accept(delivery.rows());
        }
    }

    /** The bearer token every RPC carries; the next call picks up a new one. */
    public String authToken() {
        return authToken;
    }

    /**
     * Sets the provider for the session credential, read on every socket open and sent as {@code
     * connect.token}. Pass {@code null} to stop sending one.
     */
    public void wsToken(Supplier<String> provider) {
        synchronized (lock) {
            this.wsTokenProvider = provider;
            this.credentialGeneration++;
        }
    }

    /**
     * Sets the provider for the ephemeral admin ticket, read on every {@link #wsUrl} call and sent
     * as {@code ?token=}. Pass {@code null} to stop sending one.
     */
    public void wsTicket(Supplier<String> provider) {
        this.wsTicketProvider = provider;
    }

    /**
     * Sets the bearer token. A token names the user it belongs to, so it is refused unless {@link
     * #identity()} is set first ({@link IllegalStateException}; the token is not set). {@code null}
     * clears it.
     *
     * <p>This client never flushes on its own, so nothing is replayed here: call {@link
     * #flushOfflineQueue} after setting a fresh token, as after a reconnect. On an account switch
     * set the new identity first.
     */
    public void authToken(String next) {
        synchronized (lock) {
            if (next != null && identity == null) {
                throw new IllegalStateException(
                        "a token needs its identity: call identity(...) before authToken(...)");
            }

            authToken = next;
        }
    }

    /**
     * Who a write queued now belongs to: the identity when set, else signed out — the reference's
     * {@code identityFingerprint}. A token is never the identity. Read under {@link #lock}.
     */
    Offline.Identity identityFingerprint() {
        String subject = identity;

        return subject == null ? Offline.Identity.signedOut() : Offline.Identity.of(subject);
    }

    /** Call with {@link #lock} held. */
    private void discardRuns() {
        for (Subscription subscription : subscriptions.values()) {
            discardRun(subscription);
        }
    }

    /** Forgets a run's held frames; the server replays the whole run from the last cursor. */
    private static void discardRun(Subscription subscription) {
        subscription.holding = false;
        subscription.heldBase = null;
    }

    /** Drops every resume cursor and shape row; call with {@link #lock} held. */
    private void evictSession(List<Delivery> deliveries, List<Runnable> blanked) {
        for (Subscription subscription : subscriptions.values()) {
            discardRun(subscription);
            subscription.cursor = null;
            subscription.epoch = null;
            subscription.holdsValue = false;
            subscription.poisoned = false;
            // A cached base belongs to the previous identity; a row change must not merge into it.
            subscription.state.serverBase = null;
            // What the subscriber displays is that identity's rows: blank it until the new
            // identity's snapshot arrives. Its pending layers go too: a constant override built
            // from
            // its rows would otherwise fold onto the blank and keep displaying them. A handle whose
            // layer is gone settles as a no-op.
            subscription.state.layers.clear();
            Optimistic.notifySubscription(subscription.state, null, blanked);
        }

        for (Shape shape : shapes.values()) {
            shape.rows.clear();
            shape.checkpoint = null;
            shape.checkpointSig = null;
            shape.epoch = null;

            if (shape.onRows != null) {
                deliveries.add(new Delivery(shape.onRows, new ArrayList<>()));
            }
        }
    }

    OfflineQueue offlineQueue = new OfflineQueue();

    /**
     * The {@link System#nanoTime} reading before which a flush is a no-op, set when a replay came
     * back rate-limited and the envelope named a delay. Monotonic, so a wall-clock adjustment
     * cannot strand a queue for hours. Guarded by {@link #lock}.
     */
    long flushNotBefore = System.nanoTime();

    boolean wasEverConnected;
    boolean closed;
    final List<Consumer<MutationSettled>> settledListeners = new ArrayList<>();

    public Client(String baseUrl, HttpPoster poster) {
        this.baseUrl = baseUrl;
        this.poster = poster;
    }

    /**
     * Names the deployment and nothing else. Written out rather than inherited so that keeping the
     * bearer token out of a log line is a stated guarantee of this class, not an accident of {@code
     * Object.toString()} that a future field-dumping override would silently undo.
     */
    @Override
    public String toString() {
        return "Client(" + baseUrl + ")";
    }

    /**
     * Registers the sender used for subscription frames. Call once the socket is open.
     *
     * <p>It sends the {@code connect} frame first, carrying the session credential from {@link
     * #wsToken(Supplier)} resolved now, so every open and every reconnect presents it before any
     * subscription. The app must not send {@code connect} itself. Pass {@code null} for {@code
     * context} when there is none; a non-null {@code context} rides the {@code connect} frame,
     * where the server records it for the {@code onConnect} lifecycle hooks, so it applies to every
     * open and reconnect, not only the first.
     *
     * <p>It also latches "has connected at least once", which is what the write queue gates on: a
     * write made before the FIRST connect fails fast by default, so a misconfigured endpoint
     * surfaces on the first write instead of silently filling a queue that will never flush.
     *
     * <p>A reader that passes this socket's frames to {@link #handleFrame} cannot tell them from a
     * later socket's; {@link #attachSocketHandler} attaches the same way and returns a handler that
     * can.
     */
    public void attachSocket(FrameSender sender, Map<String, Object> context) {
        attachSocketHandler(sender, context);
    }

    /**
     * {@link #attachSocket}, returning this socket's frame handler: {@link #handleFrame}, except
     * that a whisper topic refusal it reads once a later attach or a detach has replaced the socket
     * reaches no listener and is not kept. Feed this socket's frames through it.
     */
    public FrameHandler attachSocketHandler(FrameSender sender, Map<String, Object> context) {
        Supplier<String> provider;
        long generation;
        int credential;

        // Writes queue while the connect frame goes out, so none can reach the socket this one
        // replaces. The credential is read with the attach generation: a rotation racing this
        // attach must not tag the socket with a generation newer than the credential it presents.
        synchronized (lock) {
            this.sender = null;
            discardRuns();
            generation = ++this.attachGeneration;
            retries.clear();
            clearResubscribes();
            // The rejoins below hear this socket's own verdicts.
            whisperRefusals.clear();
            provider = wsTokenProvider;
            credential = credentialGeneration;
        }

        long attached = generation;
        FrameHandler handle = raw -> handleFrame(raw, attached);

        sender.send(
                buildConnectFrame(
                        clientId,
                        context,
                        resolve(provider),
                        List.of(DeltaMerge.PAGE_DELTA_CAPABILITY)));

        // A detach or a newer attach during the send supersedes this one: installing this sender
        // would undo it, so it is not installed and its whisper joins are not sent. The joins are
        // written under the lock, so a last-listener leave cannot unsubscribe between this snapshot
        // and its join. Whisper joins follow connect and precede the resubscribe, as any frame on
        // the socket does. A join that throws leaves the client offline, and the error propagates.
        try {
            synchronized (lock) {
                if (generation != this.attachGeneration) {
                    return handle;
                }

                this.sender = sender;
                this.socketGeneration = credential;
                this.wasEverConnected = true;

                try {
                    for (String topic : new ArrayList<>(whisperListeners.keySet())) {
                        // A sender that detaches or re-attaches during a write supersedes this
                        // attach:
                        // the
                        // remaining joins are not written to a socket that is no longer attached.
                        if (generation != this.attachGeneration) {
                            return handle;
                        }

                        // A sender that closed this room during an earlier rejoin has left it on
                        // this socket already.
                        if (!whisperListeners.containsKey(topic)) {
                            continue;
                        }

                        whisperJoinAttempts.put(topic, new Object());
                        sender.send(buildWhisperSubscribeFrame(topic));
                    }

                    unjoinedTopics.clear();
                } catch (Throwable failure) {
                    // Retired before the finally applies its held frames, so a refusal the sender
                    // handed over during this failed attach is neither delivered nor kept for a
                    // listener added while offline. A replacement a reentrant sender attached is
                    // left alone, even one that reattached this same sender.
                    if (generation == this.attachGeneration) {
                        this.sender = null;
                        this.attachGeneration++;
                        whisperRefusals.clear();
                    }

                    throw failure;
                }
            }
        } finally {
            applyHeldFrames();
        }

        return handle;
    }

    /**
     * Forgets the sender, so subsequent writes queue rather than fail, and classifies the close.
     *
     * <p>A 4001 always reports token expiry. A 4003 reports it once per credential generation, and
     * only from a socket opened under the current one: a socket opened under an earlier generation
     * refused a credential no longer in force. The {@code connect deadline} close refuses no
     * credential. Any other close, or none ({@code null}), reports nothing. Either way the client
     * is offline until the next attach.
     */
    public void detachSocket(Integer closeCode, String reason) {
        boolean expired = false;

        synchronized (lock) {
            this.sender = null;
            this.attachGeneration++;
            retries.clear();
            clearResubscribes();
            discardRuns();
            whisperRefusals.clear();

            if (closeCode != null && closeCode == CLOSE_TOKEN_EXPIRED) {
                expired = true;
            } else if (closeCode != null
                    && closeCode == CLOSE_REFUSED
                    && !CONNECT_DEADLINE.equals(reason)
                    && socketGeneration == credentialGeneration
                    && socketGeneration != refusedGeneration) {
                refusedGeneration = socketGeneration;
                expired = true;
            }
        }

        if (expired) {
            notifyTokenExpired();
        }
    }

    /**
     * Observes token expiry: a 4001 close, a {@code TOKEN_EXPIRED} frame, or a refused session
     * credential (once per credential). Returns an unregister handle.
     *
     * <p>A listener that throws is contained, so it cannot break a detach or the frame reader.
     */
    public Runnable onTokenExpired(Runnable listener) {
        Registration<Runnable> registration = new Registration<>(listener);

        synchronized (lock) {
            tokenExpiredListeners.add(registration);
        }

        return () -> {
            synchronized (lock) {
                tokenExpiredListeners.remove(registration);
            }
        };
    }

    /** Runs every {@link #onTokenExpired} listener; call with {@link #lock} released. */
    private void notifyTokenExpired() {
        List<Registration<Runnable>> snapshot;

        synchronized (lock) {
            snapshot = new ArrayList<>(tokenExpiredListeners);
        }

        for (Registration<Runnable> registration : snapshot) {
            try {
                registration.listener.run();
            } catch (RuntimeException ignored) {
                // The app's listener must not end the socket reader or fail a detach.
            }
        }
    }

    /**
     * Joins the whisper {@code topic} and hands each delivered value to {@code listener}, decoded.
     * Returns an unregister handle; removing a topic's last listener leaves the topic.
     *
     * <p>The first listener on a topic sends {@code whisper_subscribe} if a socket is attached, and
     * every attach rejoins each topic after {@code connect}. Nothing is queued while detached, and
     * no acknowledgement is awaited: a room topic is never acked.
     */
    public Runnable whisperSubscribe(String topic, Consumer<Object> listener) {
        return whisperSubscribe(topic, listener, null);
    }

    /**
     * {@link #whisperSubscribe(String, Consumer)}, with {@code onError} receiving the refusals the
     * shard reports for the topic. A denied join is silent; the refusals that do answer are {@code
     * NOT_IMPLEMENTED} for a topic the shard's delivery mode cannot serve, and {@code
     * TOO_MANY_WHISPER_TOPICS} when the socket has used its 256 whisper authorizations (one per
     * distinct topic joined and per distinct non-room topic sent to, since a room send is
     * authorized on each message and takes none; a reconnect resets them), which every joined topic
     * receives. A listener that joins a topic after this socket's {@code NOT_IMPLEMENTED} refusal
     * of it is handed that refusal too; {@code TOO_MANY_WHISPER_TOPICS} reaches only the listeners
     * registered when it arrives. {@code onError} may be null.
     *
     * <p>A join whose write throws takes this registration with it before the exception propagates,
     * so its {@code onError} hears nothing later.
     */
    public Runnable whisperSubscribe(
            String topic, Consumer<Object> listener, Consumer<SubscriptionError> onError) {
        WhisperRegistration registration = new WhisperRegistration(listener, onError);
        SubscriptionError refusal;

        // The join goes out under the lock, in the order the listener state changes, so a leave
        // cannot overtake it. A join that fails is retried by the next listener on the topic.
        try {
            synchronized (lock) {
                List<WhisperRegistration> listeners =
                        whisperListeners.computeIfAbsent(topic, key -> new ArrayList<>());
                boolean join = listeners.isEmpty() || unjoinedTopics.contains(topic);
                FrameSender socket = sender;
                long generation = attachGeneration;
                boolean written = false;

                listeners.add(registration);

                if (join && socket != null) {
                    // The shard answers this join itself. Forgotten before the write, because a
                    // sender
                    // can hand the client that answer before it returns.
                    whisperRefusals.remove(topic);

                    Object attempt = new Object();

                    whisperJoinAttempts.put(topic, attempt);

                    // Any Throwable: a sender written in Kotlin can throw a checked exception,
                    // which
                    // must take this registration with it as an unchecked one does.
                    try {
                        socket.send(buildWhisperSubscribeFrame(topic));
                        written = true;
                    } finally {
                        if (written) {
                            unjoinedTopics.remove(topic);
                        } else {
                            whisperJoinAttempts.remove(topic, attempt);
                            rollBackWhisperJoin(topic, registration, generation);
                        }
                    }
                }

                // A joining listener hears the shard's answer to its own join from the frame
                // itself.
                WhisperRefusal kept = join ? null : whisperRefusals.get(topic);
                refusal =
                        kept != null && kept.generation() == attachGeneration ? kept.error() : null;
            }
        } finally {
            applyHeldFrames();
        }

        if (refusal != null && onError != null) {
            try {
                onError.accept(refusal);
            } catch (Exception ignored) {
                // Isolated as on the frame path: a throwing onError must not fail the join.
            }
        }

        return () -> leaveWhisper(topic, registration);
    }

    /**
     * Takes back the registration whose join, written on the socket of attach {@code generation},
     * threw. The sender may have re-attached during the write, and the new socket rejoined every
     * topic, this one included: left with no listener, the topic is left on that socket too. Left
     * with listeners that joined during the write and sent nothing, it is joined again by the next
     * listener, unless a new socket has joined it already. Caller holds {@link #lock}.
     */
    private void rollBackWhisperJoin(
            String topic, WhisperRegistration registration, long generation) {
        List<WhisperRegistration> listeners = whisperListeners.get(topic);

        if (listeners == null || !listeners.remove(registration)) {
            return;
        }

        registration.active = false;

        if (!listeners.isEmpty()) {
            if (generation == attachGeneration) {
                unjoinedTopics.add(topic);
            }

            return;
        }

        whisperListeners.remove(topic);
        unjoinedTopics.remove(topic);
        whisperRefusals.remove(topic);
        whisperJoinAttempts.remove(topic);

        if (generation != attachGeneration && sender != null) {
            try {
                sender.send(buildWhisperUnsubscribeFrame(topic));
            } catch (Exception ignored) {
                // The join's own failure is what propagates; a socket that refuses this write too
                // is replaced, and its replacement does not rejoin a topic with no listener.
            }
        }
    }

    /** Removes one registration; the last one on a topic also sends {@code whisper_unsubscribe}. */
    private void leaveWhisper(String topic, WhisperRegistration registration) {
        // The unsubscribe goes out under the lock, in the order the listener state changes. It is
        // sent
        // before the state is removed, so a write that throws leaves the listener registered and
        // the
        // leave can be retried: the membership is not stranded on the server.
        try {
            synchronized (lock) {
                List<WhisperRegistration> listeners = whisperListeners.get(topic);

                if (listeners != null && listeners.contains(registration)) {
                    if (listeners.size() > 1) {
                        listeners.remove(registration);
                    } else {
                        if (sender != null) {
                            sender.send(buildWhisperUnsubscribeFrame(topic));
                        }

                        whisperListeners.remove(topic);
                        unjoinedTopics.remove(topic);
                        whisperRefusals.remove(topic);
                        whisperJoinAttempts.remove(topic);
                    }

                    registration.active = false;
                }
            }
        } finally {
            applyHeldFrames();
        }

        // A refusal callback another thread started before active was cleared runs to its end
        // before this returns, unless this leave is made inside one of this client's refusal
        // callbacks: a callback of its own room is up its own stack, and returns only after this
        // leave does. Waited for outside the client lock, which the callback may need.
        if (whisperRefusalDepth.get() == null) {
            registration.awaitRefusals(whisperLeaveAwaitingRefusal);
        }
    }

    /**
     * Adds the {@code onError} handlers an id-less error frame reaches. Whisper frames carry no id.
     * The socket's authorization cap reaches every topic, whether or not the frame names one;
     * {@code NOT_IMPLEMENTED} reaches the topic it names, and is kept for the listeners that join
     * it later. A frame from a socket that a newer attach or a detach has replaced reaches nobody
     * and is not kept: the listeners registered now belong to the replacement ({@code generation}
     * is the attach generation the frame was read under, or -1 for the attached socket's). A held
     * frame's cap refusal reaches only the {@code registeredOnArrival} still registered, and its
     * {@code NOT_IMPLEMENTED} only a topic membership that has lasted since it arrived ({@code
     * joinedOnArrival} holds each topic's listener list then; a last leave drops that list, and a
     * fresh join starts another) and answers the join attempt in {@code attemptsOnArrival}. No
     * other id-less error is a whisper verdict. Caller holds {@link #lock}.
     */
    private void addWhisperRefusalHandlers(
            Object topic,
            SubscriptionError error,
            long generation,
            Set<WhisperRegistration> registeredOnArrival,
            Map<String, List<WhisperRegistration>> joinedOnArrival,
            Map<String, Object> attemptsOnArrival,
            List<WhisperRegistration> handlers) {
        if (generation != -1 && generation != attachGeneration) {
            return;
        }

        List<WhisperRegistration> refused = new ArrayList<>();

        if ("TOO_MANY_WHISPER_TOPICS".equals(error.code())) {
            for (List<WhisperRegistration> listeners : whisperListeners.values()) {
                for (WhisperRegistration registration : listeners) {
                    if (registeredOnArrival == null || registeredOnArrival.contains(registration)) {
                        refused.add(registration);
                    }
                }
            }
        } else if ("NOT_IMPLEMENTED".equals(error.code()) && topic instanceof String name) {
            if (joinedOnArrival != null
                    && (joinedOnArrival.get(name) != whisperListeners.get(name)
                            || attemptsOnArrival.get(name) != whisperJoinAttempts.get(name))) {
                return;
            }

            refused.addAll(whisperListeners.getOrDefault(name, List.of()));

            if (!refused.isEmpty()) {
                whisperRefusals.put(name, new WhisperRefusal(attachGeneration, error));
            }
        }

        for (WhisperRegistration registration : refused) {
            if (registration.onError != null) {
                handlers.add(registration);
            }
        }
    }

    /**
     * Runs each refused registration's {@code onError}, in order. {@code generation} is the attach
     * generation the registrations were selected under: once a newer attach has replaced that
     * socket, its replacement rejoins every surviving listener and answers for itself. Called
     * without {@link #lock}.
     */
    private void deliverWhisperRefusal(
            List<WhisperRegistration> refused, SubscriptionError error, long generation) {
        for (WhisperRegistration registration : refused) {
            // An earlier handler, or another thread, may have left this registration's room: it
            // hears nothing once its close has returned. The callback is counted under the same
            // hold of the lock as the check, and a leave waits for the count after clearing
            // active, so no thread can leave in between and return first.
            synchronized (lock) {
                if (!registration.active || generation != attachGeneration) {
                    continue;
                }

                registration.refusalStarted();
            }

            Integer depth = whisperRefusalDepth.get();

            whisperRefusalDepth.set(depth == null ? 1 : depth + 1);

            try {
                if (whisperRefusalChecked != null) {
                    whisperRefusalChecked.run();
                }

                try {
                    registration.onError.accept(error);
                } catch (Exception ignored) {
                    // The cap refusal reaches every joined topic: one handler must not keep it
                    // from the rest, nor end the socket reader. A Kotlin callback can raise a
                    // checked exception too.
                }
            } finally {
                if (depth == null) {
                    whisperRefusalDepth.remove();
                } else {
                    whisperRefusalDepth.set(depth);
                }

                registration.refusalFinished();
            }
        }
    }

    /**
     * Sends {@code data} to the other members of {@code topic}. Returns false, sending nothing,
     * when no socket is attached: a whisper is transient and is not queued. The data is encoded
     * first, so an unencodable value throws whether or not a socket is attached.
     */
    public boolean whisper(String topic, Object data) {
        Map<String, Object> frame = buildWhisperFrame(topic, data);
        FrameSender socket;

        synchronized (lock) {
            socket = sender;
        }

        if (socket == null) {
            return false;
        }

        socket.send(frame);

        return true;
    }

    /** A joined room. {@link #close} leaves it; {@link #send} is {@link #whisper} on its topic. */
    public static final class Room implements AutoCloseable {
        private final Client client;
        private final String topic;
        private final Runnable leave;
        private volatile boolean closed;

        private Room(Client client, String topic, Runnable leave) {
            this.client = client;
            this.topic = topic;
            this.leave = leave;
        }

        /**
         * Sends {@code message} to the room; false when no socket is attached, or the room is
         * closed.
         */
        public boolean send(Object message) {
            return !closed && client.whisper(topic, message);
        }

        /** Leaves the room. Idempotent. */
        @Override
        public void close() {
            closed = true;
            leave.run();
        }
    }

    /**
     * Joins the room {@code name} (the whisper topic {@code room:<name>}). It is never
     * acknowledged, so there is nothing to wait for before {@link Room#send}.
     */
    public Room connectRoom(String name, Consumer<Object> listener) {
        return connectRoom(name, listener, null);
    }

    /**
     * {@link #connectRoom(String, Consumer)}, with {@code onError} as in {@link
     * #whisperSubscribe(String, Consumer, Consumer)}.
     */
    public Room connectRoom(
            String name, Consumer<Object> listener, Consumer<SubscriptionError> onError) {
        String topic = "room:" + name;

        return new Room(this, topic, whisperSubscribe(topic, listener, onError));
    }

    /** A {@link #whisperSubscribe} registration, with the {@code onError} it was made with. */
    private static final class WhisperRegistration extends Registration<Consumer<Object>> {
        final Consumer<SubscriptionError> onError;

        /** Cleared when it leaves its topic, by whatever path. Guarded by {@link Client#lock}. */
        boolean active = true;

        /**
         * Guards {@link #refusalsRunning}. Taken inside {@link Client#lock} when a refusal is
         * counted, never the other way round.
         */
        private final ReentrantLock refusals = new ReentrantLock();

        private final Condition refusalsDone = refusals.newCondition();

        /** The refusal callbacks running for this registration, on any threads. */
        private int refusalsRunning;

        WhisperRegistration(Consumer<Object> listener, Consumer<SubscriptionError> onError) {
            super(listener);
            this.onError = onError;
        }

        void refusalStarted() {
            refusals.lock();

            try {
                refusalsRunning++;
            } finally {
                refusals.unlock();
            }
        }

        void refusalFinished() {
            refusals.lock();

            try {
                if (--refusalsRunning == 0) {
                    refusalsDone.signalAll();
                }
            } finally {
                refusals.unlock();
            }
        }

        /**
         * Returns once no refusal callback is running for this registration, running {@code
         * awaiting} first if one is. Called without {@link Client#lock}.
         */
        void awaitRefusals(Runnable awaiting) {
            refusals.lock();

            try {
                if (refusalsRunning == 0) {
                    return;
                }
            } finally {
                refusals.unlock();
            }

            if (awaiting != null) {
                awaiting.run();
            }

            refusals.lock();

            try {
                while (refusalsRunning > 0) {
                    refusalsDone.awaitUninterruptibly();
                }
            } finally {
                refusals.unlock();
            }
        }
    }

    /**
     * A listener registration. A holder rather than the listener itself: the same lambda registered
     * twice is two entries, and each handle removes only its own. Identity equality, so a record
     * (whose equality is by value) would not do.
     */
    private static class Registration<T> {
        final T listener;

        Registration(T listener) {
            this.listener = listener;
        }
    }

    /** Whether a socket is currently attached. */
    public boolean online() {
        synchronized (lock) {
            return sender != null;
        }
    }

    /** The durable write queue backing {@link #submit}. */
    public OfflineQueue offlineQueue() {
        synchronized (lock) {
            return offlineQueue;
        }
    }

    /** Replaces the write queue — to configure capacity, persistence, or an app version. */
    public void offlineQueue(OfflineQueue queue) {
        synchronized (lock) {
            this.offlineQueue = queue;
        }
    }

    /** How many writes are waiting for the socket. */
    public int pendingMutationCount() {
        synchronized (lock) {
            return offlineQueue.size();
        }
    }

    /**
     * Observes every queued write's terminal verdict; returns an unsubscribe.
     *
     * <p>This is the ONLY report a write restored from durable storage produces — its original
     * caller did not survive the restart.
     */
    public Runnable onMutationSettled(Consumer<MutationSettled> listener) {
        synchronized (lock) {
            settledListeners.add(listener);
        }

        return () -> {
            synchronized (lock) {
                settledListeners.remove(listener);
            }
        };
    }

    /**
     * Rejects every queued write so no caller waits on a dead client. Durable storage is untouched:
     * the next session restores those writes.
     */
    public void close() {
        List<Offline.Discarded> discarded;
        List<Watch> open;

        // Emptied under the monitor, settled outside it: `clear` mutates the same list every other
        // queue call does, while settling rolls optimistic layers back and notifies listeners.
        synchronized (lock) {
            closed = true;
            sender = null;
            retries.clear();
            clearResubscribes();
            discardRuns();
            discarded = offlineQueue.clear();
            open = new ArrayList<>(streams);
        }

        // Every open stream ends: a consumer blocked in its loop would otherwise wait forever on a
        // client that will never deliver again.
        for (Watch stream : open) {
            stream.close();
        }

        Submit.reportDiscarded(this, discarded);
    }

    /**
     * Builds the {@code POST /_lunora/rpc} body. {@code shardKey} is omitted when absent OR empty.
     *
     * <p>Empty as well as null, because the two are the same shard to this client (see {@link
     * Offline#sameShard}) but NOT to the runtime, which treats {@code ""} as a valid named shard
     * and routes it to its own Durable Object. Sending it through would mean a write that drains on
     * the default shard's flush lands on a different shard from the subscription whose overlay it
     * just updated — so the client resolves the ambiguity at the wire boundary, once, where every
     * call goes past.
     */
    public static Map<String, Object> buildRpcBody(
            String functionPath, Object args, String shardKey) {
        Map<String, Object> body = new LinkedHashMap<>();

        body.put("args", Wire.encode(args == null ? new LinkedHashMap<String, Object>() : args));
        body.put("functionPath", functionPath);

        if (shardKey != null && !shardKey.isEmpty()) {
            body.put("shardKey", shardKey);
        }

        return body;
    }

    /**
     * Returns the decoded result, or throws {@link ApiException}.
     *
     * <p>{@code status} is required for correctness, not diagnostics: {@code protocol/README.md}
     * §4.2 says a non-2xx whose body carries no {@code error} envelope surfaces as an INTERNAL
     * transport error. Without it a 502 with body {@code {"message":"…"}} returns null and throws
     * nothing — the caller believes its mutation committed.
     */
    @SuppressWarnings("unchecked")
    public static Object parseRpcResponse(Map<String, Object> body, int status) {
        Object envelope = body.get("error");

        if (envelope instanceof Map<?, ?> error) {
            Object rawData = ((Map<String, Object>) error).get("data");
            Object data = decodeErrorData(rawData);
            Object code = ((Map<String, Object>) error).get("code");
            Object message = ((Map<String, Object>) error).get("message");

            // Classified by its CODE alone, whatever the HTTP status: a coded 5xx is the server's
            // verdict exactly as a coded 4xx is, and the batch path — which never sees a slot's
            // status — already classified it that way. One predicate for both paths, so a durable
            // write's fate cannot depend on how many siblings shared its flush.
            throw new ApiException(
                    code instanceof String text ? text : "INTERNAL",
                    message instanceof String text ? text : "request failed",
                    data,
                    false,
                    ErrorDetail.of(error));
        }

        if (status < 200 || status > 299) {
            throw envelopeless(status);
        }

        try {
            return Wire.decode(body.get("result"));
        } catch (RuntimeException error) {
            // A SUCCESS whose result is unreadable: the call committed, so this is not a transport
            // failure to retry but a coded error carrying the cursor the write committed at.
            throw new ResultDecodeException(error, parseCommitCursor(body));
        }
    }

    /**
     * The error for a reply that carries no readable envelope: {@code body} is not a JSON object,
     * or it is a non-2xx object without an {@code error} envelope.
     *
     * <p>Such a body never came from a Lunora function — an edge error page, a WAF block, a proxy —
     * so it is transport rather than a verdict ({@code transientFailure}), and a queued write is
     * replayed. Except a 413: that is a verdict on the REQUEST whatever its body, since an edge
     * refuses an oversized body with its own page long before the worker could write its coded
     * {@code PAYLOAD_TOO_LARGE}. Re-queueing it sent the identical body into the identical refusal
     * forever.
     */
    static ApiException envelopeless(int status) {
        if (status == 413) {
            return new ApiException(
                    Offline.PAYLOAD_TOO_LARGE, "HTTP 413 without an error envelope", null, false);
        }

        return new ApiException(
                "INTERNAL", "HTTP " + status + " without a readable error envelope", null, true);
    }

    /**
     * An error envelope's {@code data}, decoded — or null when the codec refuses it. The envelope
     * is still the server's coded verdict: letting the codec's exception escape instead made it
     * read as a transport failure, or escape past every handler written for this SDK's errors.
     */
    static Object decodeErrorData(Object raw) {
        try {
            return raw == null ? null : Wire.decode(raw);
        } catch (RuntimeException error) {
            return null;
        }
    }

    /** {@code text} parsed, when it is a JSON object; null for anything else, never a throw. */
    @SuppressWarnings("unchecked")
    static Map<String, Object> parseObject(String text) {
        try {
            return text != null && Json.parse(text) instanceof Map<?, ?> map
                    ? (Map<String, Object>) map
                    : null;
        } catch (RuntimeException error) {
            return null;
        }
    }

    public Object query(String functionPath, Object args, String shardKey) {
        return rpc(functionPath, args, shardKey, null);
    }

    public Object mutation(String functionPath, Object args, String shardKey, String mutationId) {
        return rpc(functionPath, args, shardKey, mutationId);
    }

    /**
     * Same envelope as a mutation, but never an idempotency key: an action performs external side
     * effects and is not replayed against the shard, so claiming mutation-style de-duplication for
     * it would be a lie.
     */
    public Object action(String functionPath, Object args, String shardKey) {
        return rpc(functionPath, args, shardKey, null);
    }

    /** Dispatches on {@code verb}, which is what lets generated code stay uniform. */
    public Object call(Verb verb, String functionPath, Object args, String shardKey) {
        return switch (verb) {
            case QUERY -> query(functionPath, args, shardKey);
            case ACTION -> action(functionPath, args, shardKey);
            case MUTATION -> mutation(functionPath, args, shardKey, null);
        };
    }

    private Object rpc(String functionPath, Object args, String shardKey, String mutationId) {
        return rpcFull(functionPath, args, shardKey, mutationId, null, authToken).result();
    }

    /** One RPC round-trip: the decoded result plus the commit cursor the response echoed. */
    public record RpcReply(Object result, Long commitCursor) {}

    /**
     * One round-trip, keeping the echoed {@code commitCursor}.
     *
     * <p>The cursor is what gates an optimistic overlay's removal, so it has to survive the call
     * rather than be discarded by {@link #parseRpcResponse}. {@code clientId} overrides this
     * session's, so a replayed write namespaces server-side under the id that ISSUED it. {@code
     * token} is the bearer to send: a replay passes the token its identity gate judged the pass
     * against, so a token swapped mid-flush cannot carry the rest of it.
     */
    RpcReply rpcFull(
            String functionPath,
            Object args,
            String shardKey,
            String mutationId,
            String issuingClientId,
            String token) {
        if (poster == null) {
            throw new ApiException("INTERNAL", "no HTTP poster configured", null, false);
        }

        Map<String, String> headers = new LinkedHashMap<>();

        headers.put("content-type", "application/json");

        if (token != null) {
            headers.put("authorization", "Bearer " + token);
        }

        if (mutationId != null) {
            headers.put("x-lunora-mutation-id", mutationId);
            // Rides WITH the idempotency key, never alone. An anonymous caller has no
            // server-minted user id, so the shard namespaces its de-duplication rows by this
            // client id instead; without one every anonymous client shares a single key space and
            // a colliding mutation id suppresses another client's write.
            headers.put("x-lunora-client-id", issuingClientId != null ? issuingClientId : clientId);
        }

        String payload = Json.write(buildRpcBody(functionPath, args, shardKey));
        Response response =
                poster.post(join(RPC_PATH), headers, payload.getBytes(StandardCharsets.UTF_8));
        // A body that is not a JSON object — an HTML page, `null`, `[]` — is an error of THIS
        // SDK's type, never the parser's, cast's or a null dereference escaping every handler the
        // caller wrote for this SDK's errors.
        Map<String, Object> body = parseObject(response.body());

        if (body == null) {
            throw envelopeless(response.status());
        }

        return new RpcReply(parseRpcResponse(body, response.status()), parseCommitCursor(body));
    }

    /**
     * One {@code /_lunora/rpc-batch} reply: its status, and its body when that is a JSON object (an
     * empty map otherwise). The status is kept because a 413 is a verdict on the request whether or
     * not its body carries an envelope.
     */
    record BatchReply(int status, Map<String, Object> body) {}

    /**
     * POST one {@code /_lunora/rpc-batch} chunk.
     *
     * <p>No {@code x-lunora-mutation-id} on the request: a batch is ONE transport hop carrying
     * independent calls, so each entry carries its own idempotency key and client id in the body. A
     * single outer header would name one write and de-duplicate the whole chunk against it. {@code
     * token} as for {@link #rpcFull}.
     */
    BatchReply rpcBatch(List<Object> calls, String token) {
        if (poster == null) {
            throw new ApiException("INTERNAL", "no HTTP poster configured", null, false);
        }

        Map<String, String> headers = new LinkedHashMap<>();

        headers.put("content-type", "application/json");

        if (token != null) {
            headers.put("authorization", "Bearer " + token);
        }

        Map<String, Object> envelope = new LinkedHashMap<>();

        envelope.put("calls", calls);

        Response response =
                poster.post(
                        join(RPC_BATCH_PATH),
                        headers,
                        Json.write(envelope).getBytes(StandardCharsets.UTF_8));
        Map<String, Object> body = parseObject(response.body());

        return new BatchReply(response.status(), body == null ? new LinkedHashMap<>() : body);
    }

    /**
     * The CDC cursor a write committed at, echoed on a mutation's response.
     *
     * <p>Null when the call was a read, or when the shard has CDC off — the degraded case the
     * optimistic engine falls back to one-shot behaviour for.
     */
    public static Long parseCommitCursor(Map<String, Object> body) {
        Object cursor = body.get("commitCursor");

        return cursor instanceof Number number ? number.longValue() : null;
    }

    /**
     * The {@code connect} frame. {@code token} is the session credential; null omits it. {@code
     * caps} announces optional server behaviours and is omitted when null or empty.
     */
    public static Map<String, Object> buildConnectFrame(
            String clientId, Map<String, Object> context, String token, List<String> caps) {
        Map<String, Object> frame = new LinkedHashMap<>();

        frame.put("id", "connect");
        frame.put("type", "connect");

        if (clientId != null) {
            frame.put("clientId", clientId);
        }

        if (context != null) {
            frame.put("context", context);
        }

        if (token != null) {
            frame.put("token", token);
        }

        if (caps != null && !caps.isEmpty()) {
            frame.put("caps", caps);
        }

        return frame;
    }

    private static String resolve(Supplier<String> provider) {
        return provider == null ? null : provider.get();
    }

    /** The {@code whisper_subscribe} frame: joins {@code topic} on this socket. */
    public static Map<String, Object> buildWhisperSubscribeFrame(String topic) {
        Map<String, Object> frame = new LinkedHashMap<>();

        frame.put("topic", topic);
        frame.put("type", "whisper_subscribe");

        return frame;
    }

    /** The {@code whisper_unsubscribe} frame: leaves {@code topic}. */
    public static Map<String, Object> buildWhisperUnsubscribeFrame(String topic) {
        Map<String, Object> frame = new LinkedHashMap<>();

        frame.put("topic", topic);
        frame.put("type", "whisper_unsubscribe");

        return frame;
    }

    /** The {@code whisper} frame: {@code data} wire-encoded, sent to the topic's other members. */
    public static Map<String, Object> buildWhisperFrame(String topic, Object data) {
        Map<String, Object> frame = new LinkedHashMap<>();

        frame.put("data", Wire.encode(data));
        frame.put("topic", topic);
        frame.put("type", "whisper");

        return frame;
    }

    public static Map<String, Object> buildSubscribeFrame(
            String id,
            String functionPath,
            Object args,
            String table,
            Object sinceSeq,
            Object sinceEpoch) {
        Map<String, Object> query = new LinkedHashMap<>();

        query.put("args", Wire.encode(args == null ? new LinkedHashMap<String, Object>() : args));
        query.put("functionPath", functionPath);
        query.put("table", table == null ? functionPath : table);

        if (sinceSeq != null) {
            query.put("sinceSeq", sinceSeq);
        }

        if (sinceEpoch != null) {
            query.put("sinceEpoch", sinceEpoch);
        }

        Map<String, Object> frame = new LinkedHashMap<>();

        frame.put("id", id);
        frame.put("query", query);
        frame.put("type", "subscribe");

        return frame;
    }

    public static Map<String, Object> buildUnsubscribeFrame(String id) {
        Map<String, Object> frame = new LinkedHashMap<>();

        frame.put("id", id);
        frame.put("type", "unsubscribe");

        return frame;
    }

    /**
     * Builds a shape subscribe frame. {@code sinceCheckpointSig} is the server's signature over the
     * checkpoint, echoed unchanged: it resumes only from a checkpoint it signed for this
     * connection's claims and this shape, and re-seeds for anything else.
     */
    public static Map<String, Object> buildShapeSubscribeFrame(
            String id,
            String name,
            Object args,
            Object sinceCheckpoint,
            Object sinceEpoch,
            Object sinceCheckpointSig) {
        Map<String, Object> shape = new LinkedHashMap<>();

        shape.put("name", name);

        if (args != null) {
            shape.put("args", Wire.encode(args));
        }

        Map<String, Object> frame = new LinkedHashMap<>();

        frame.put("id", id);
        frame.put("shape", shape);
        frame.put("type", "shape_subscribe");

        if (sinceCheckpoint != null) {
            frame.put("sinceCheckpoint", sinceCheckpoint);
        }

        if (sinceEpoch != null) {
            frame.put("sinceEpoch", sinceEpoch);
        }

        if (sinceCheckpointSig != null) {
            frame.put("sinceCheckpointSig", sinceCheckpointSig);
        }

        return frame;
    }

    public static Map<String, Object> buildShapeUnsubscribeFrame(String id) {
        Map<String, Object> frame = new LinkedHashMap<>();

        frame.put("id", id);
        frame.put("type", "shape_unsubscribe");

        return frame;
    }

    /**
     * Opens a live query.
     *
     * <p>{@code shardKey} does NOT ride the subscribe frame: the protocol selects a shard per
     * SOCKET, via the {@code ?shard=} parameter {@link #wsUrl} builds. It is accepted so the
     * generated surface is identical across languages, and is otherwise unused — this client holds
     * one socket, so it must already be the shard that socket was opened against.
     */
    public Runnable subscribe(
            String functionPath,
            Object args,
            Consumer<Object> onData,
            Consumer<SubscriptionError> onError,
            String shardKey) {
        String id;
        FrameSender socket;

        synchronized (lock) {
            nextId++;
            id = "sub_" + nextId;

            subscriptions.put(id, new Subscription(functionPath, args, shardKey, onData, onError));
            socket = sender;
        }

        if (socket != null) {
            socket.send(buildSubscribeFrame(id, functionPath, args, null, null, null));
        }

        return () -> {
            FrameSender current;
            List<Resubscribe> batch = List.of();

            synchronized (lock) {
                subscriptions.remove(id);
                retries.cancel(id);
                current = sender;

                // Its frame will never be answered now, so the slot it holds goes to the next one.
                if (resubscribeSlots.remove(id) != null) {
                    batch = takeResubscribes(System.nanoTime());
                }
            }

            if (current != null) {
                // The batch holds slots this call claimed: a failed unsubscribe write must not
                // strand it.
                try {
                    current.send(buildUnsubscribeFrame(id));
                } finally {
                    sendResubscribes(current, batch, false);
                }
            }
        };
    }

    /**
     * One item delivered by {@link #stream}: a value, or the subscription error the server pushed.
     *
     * <p>One queue carrying both, rather than a value queue plus an error queue: a consumer polling
     * two of them can read them out of order, and the whole point of a stream is that what arrived
     * first is delivered first.
     */
    public record WatchEvent(Object value, SubscriptionError error) {}

    /**
     * A live query as a closeable {@link Iterable}, for {@code for (var event : stream)}.
     *
     * <p>{@link #iterator} BLOCKS waiting for the next frame, which is what makes the loop the
     * whole consumer. {@link #close} unsubscribes and ends the loop, so it belongs in a
     * try-with-resources — otherwise the subscription outlives the loop and the iterator blocks
     * forever.
     */
    public static final class Watch implements Iterable<WatchEvent>, AutoCloseable {
        // Unbounded, so the frame dispatcher never blocks on a slow consumer; the trade is that one
        // which stops reading without closing grows the buffer.
        private final LinkedBlockingQueue<WatchEvent> events = new LinkedBlockingQueue<>();
        // The sentinel the iterator stops on. A distinct instance rather than a null, because
        // LinkedBlockingQueue rejects nulls outright.
        private final WatchEvent end = new WatchEvent(null, null);
        private final AtomicBoolean closed = new AtomicBoolean();
        private Runnable unsubscribe = () -> {};

        private Watch() {}

        @Override
        public Iterator<WatchEvent> iterator() {
            return new Iterator<>() {
                private WatchEvent next;

                @Override
                public boolean hasNext() {
                    if (next != null) {
                        return true;
                    }

                    try {
                        next = events.take();
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();

                        return false;
                    }

                    return next != end;
                }

                @Override
                public WatchEvent next() {
                    if (!hasNext()) {
                        throw new NoSuchElementException("the stream is closed");
                    }

                    WatchEvent value = next;

                    next = null;

                    return value;
                }
            };
        }

        @Override
        public void close() {
            if (closed.compareAndSet(false, true)) {
                unsubscribe.run();
                // Wakes a consumer blocked in `take()` so the loop ends instead of hanging on a
                // subscription nothing will ever deliver to again.
                events.add(end);
            }
        }
    }

    /**
     * Opens a live query as a {@link Watch}.
     *
     * <p>Each call opens its OWN subscription — at CALL time, so a frame arriving before the loop
     * starts is not lost — and {@link Watch#close} tears it down. Use {@link #subscribe} directly
     * when the value outlives one loop.
     */
    public Watch watch(String functionPath, Object args, String shardKey) {
        Watch stream = new Watch();
        Runnable unsubscribe =
                subscribe(
                        functionPath,
                        args,
                        value -> stream.events.add(new WatchEvent(value, null)),
                        error -> stream.events.add(new WatchEvent(null, error)),
                        shardKey);

        synchronized (lock) {
            streams.add(stream);
        }

        stream.unsubscribe =
                () -> {
                    synchronized (lock) {
                        streams.remove(stream);
                    }

                    unsubscribe.run();
                };

        return stream;
    }

    /**
     * Opens a partially-replicated keyed view. {@code onRows} fires once per applied poke with the
     * view's full contents, in insertion order.
     */
    public Runnable subscribeShape(
            String name,
            Object args,
            Consumer<List<Object>> onRows,
            Consumer<SubscriptionError> onError) {
        String id;
        FrameSender socket;

        synchronized (lock) {
            nextShapeId++;
            id = "shape_" + nextShapeId;

            shapes.put(id, new Shape(name, args, onRows, onError));
            socket = sender;
        }

        if (socket != null) {
            socket.send(buildShapeSubscribeFrame(id, name, args, null, null, null));
        }

        return () -> {
            FrameSender current;

            synchronized (lock) {
                shapes.remove(id);
                retries.cancel(id);
                current = sender;
            }

            if (current != null) {
                current.send(buildShapeUnsubscribeFrame(id));
            }
        };
    }

    /**
     * Re-subscribes everything after a reconnect, carrying each resume cursor.
     *
     * <p>Query subscriptions go out at most {@link #RESUBSCRIBE_CONCURRENCY} at a time, as the
     * reference client sends them: each of the rest is sent once {@link #handleFrame} sees a frame
     * for one already sent, or once {@link #retryDueSubscriptions} finds one has gone unanswered
     * for {@link #RESUBSCRIBE_ACK_TIMEOUT_NANOS} (the deadline is included in {@link
     * #nextSubscriptionRetryAtNanos}). Shape subscriptions all go out here.
     */
    public void resendSubscriptions() {
        FrameSender socket;
        List<Resubscribe> batch;
        List<Map<String, Object>> shapeFrames = new ArrayList<>();

        synchronized (lock) {
            socket = sender;

            if (socket == null) {
                return;
            }

            clearResubscribes();
            resubscribeQueue.addAll(subscriptions.keySet());
            batch = takeResubscribes(System.nanoTime());

            // BOTH registries. A resend that walks only the queries leaves every shape view
            // subscribed to a socket that no longer exists — silently, and for the rest of the
            // process's life, because a shape only ever hears from the server through a poke.
            for (Map.Entry<String, Shape> entry : shapes.entrySet()) {
                Shape shape = entry.getValue();

                shapeFrames.add(shape.resubscribeFrame(entry.getKey()));
            }
        }

        sendResubscribes(socket, batch, true);

        for (Map<String, Object> frame : shapeFrames) {
            socket.send(frame);
        }
    }

    /** A queued re-subscribe built for sending, with the freeze its send lifted. */
    private record Resubscribe(
            String id, Subscription subscription, Map<String, Object> frame, boolean wasPoisoned) {}

    /** Forgets the paced re-subscribe. Runs with the lock held. */
    private void clearResubscribes() {
        resubscribeQueue.clear();
        resubscribeSlots.clear();
    }

    /**
     * Builds the queued re-subscribes that fit in the free slots and claims a slot for each. Runs
     * with the lock held.
     *
     * <p>Each frame is BUILT here, at the moment it goes out, not when it was queued: it reads the
     * {@code cursor}/{@code epoch} the frame handler writes, and an identity change can clear them
     * while the subscription waits its turn.
     */
    private List<Resubscribe> takeResubscribes(long nowNanos) {
        List<Resubscribe> batch = new ArrayList<>();

        while (resubscribeSlots.size() < RESUBSCRIBE_CONCURRENCY && !resubscribeQueue.isEmpty()) {
            String id = resubscribeQueue.poll();
            Subscription subscription = subscriptions.get(id);

            // Unsubscribed while it waited its turn: nothing to re-send.
            if (subscription == null) {
                continue;
            }

            // The replay from the old cursor re-applies the dropped change, and poisons again if
            // it is still unmergeable. Lifted only now: a queued subscription is not replaying
            // yet, so a delta reaching it must not move the cursor past the dropped change.
            boolean wasPoisoned = subscription.poisoned;

            subscription.poisoned = false;
            discardRun(subscription);
            batch.add(
                    new Resubscribe(
                            id,
                            subscription,
                            buildSubscribeFrame(
                                    id,
                                    subscription.functionPath,
                                    subscription.args,
                                    null,
                                    subscription.cursor,
                                    subscription.epoch),
                            wasPoisoned));
            resubscribeSlots.put(id, nowNanos + RESUBSCRIBE_ACK_TIMEOUT_NANOS);
        }

        return batch;
    }

    /**
     * Sends what {@link #takeResubscribes} built, with the lock released.
     *
     * <p>A send that fails means the server never saw that replay or any after it, so their dropped
     * changes are still unapplied and a later delta must not advance the cursor past them: their
     * freeze comes back. Off the caller's own resend ({@code raiseErrors} false) the failure is not
     * raised: an exception out of {@link #handleFrame} ends the socket read loop, and the dead
     * socket's detach starts the next resend anyway.
     */
    private void sendResubscribes(
            FrameSender socket, List<Resubscribe> batch, boolean raiseErrors) {
        if (batch.isEmpty()) {
            return;
        }

        int sent = 0;

        try {
            for (; sent < batch.size(); sent++) {
                socket.send(batch.get(sent).frame());
            }
        } catch (RuntimeException failure) {
            synchronized (lock) {
                // A replaced socket's resend owns these now: its replay must not be refrozen, and
                // its queue is not this one's to refill.
                if (sender == socket) {
                    List<Resubscribe> unsent = batch.subList(sent, batch.size());

                    for (Resubscribe entry : unsent) {
                        if (entry.wasPoisoned()) {
                            entry.subscription().poisoned = true;
                        }

                        resubscribeSlots.remove(entry.id());
                    }

                    // Back to the front of the line, in order, or nothing would ever send them on
                    // a socket that stays open.
                    for (int index = unsent.size() - 1; index >= 0; index--) {
                        if (subscriptions.containsKey(unsent.get(index).id())) {
                            resubscribeQueue.addFirst(unsent.get(index).id());
                        }
                    }
                }
            }

            if (raiseErrors) {
                throw failure;
            }

            return;
        }

        // The frames went out after the lock was released, so an unsubscribe on another thread
        // may have reached the socket first; follow it with another, or the server keeps a
        // subscription this client no longer holds.
        List<String> dropped = new ArrayList<>();

        synchronized (lock) {
            for (Resubscribe resubscribe : batch) {
                if (!subscriptions.containsKey(resubscribe.id())) {
                    dropped.add(resubscribe.id());
                }
            }
        }

        for (String id : dropped) {
            socket.send(buildUnsubscribeFrame(id));
        }
    }

    /**
     * Re-subscribes every query (cold) and shape (from its checkpoint) whose retry hint has come
     * due at {@link System#nanoTime}, and returns how many frames it sent. Nothing is sent, and
     * nothing is dropped, while no socket is attached. The caller arms its own timer for {@link
     * #nextSubscriptionRetryAtNanos}.
     *
     * <p>It also frees each slot of {@link #resendSubscriptions}' pacing that has gone unanswered
     * past its deadline, and sends (and counts) the queued re-subscribes that then fit. Those keep
     * their resume cursor.
     */
    public int retryDueSubscriptions() {
        return retryDueSubscriptions(System.nanoTime());
    }

    /** {@link #retryDueSubscriptions()} at an explicit {@link System#nanoTime} reading. */
    public int retryDueSubscriptions(long nowNanos) {
        FrameSender socket;
        List<Map<String, Object>> frames = new ArrayList<>();
        List<String> ids = new ArrayList<>();

        // Built under the lock for the same reason as resendSubscriptions: each cold frame
        // reads the entry the frame handler writes.
        synchronized (lock) {
            socket = sender;

            if (socket == null) {
                return 0;
            }

            for (String retryId : retries.takeDue(nowNanos)) {
                Subscription subscription = subscriptions.get(retryId);

                if (subscription == null) {
                    // A shape view resumes from its checkpoint, as a reconnect's resend does.
                    Shape shape = shapes.get(retryId);

                    if (shape != null) {
                        ids.add(retryId);
                        frames.add(shape.resubscribeFrame(retryId));
                    }

                    continue;
                }

                subscription.cursor = null;
                subscription.epoch = null;
                ids.add(retryId);
                frames.add(
                        buildSubscribeFrame(
                                retryId,
                                subscription.functionPath,
                                subscription.args,
                                null,
                                null,
                                null));
            }
        }

        int sent = 0;

        try {
            for (; sent < frames.size(); sent++) {
                socket.send(frames.get(sent));
            }
        } catch (RuntimeException failure) {
            // The frames not written yet stay due, unless a newer hint, an unsubscribe or a new
            // socket has decided their fate since.
            synchronized (lock) {
                if (sender == socket) {
                    for (String id : ids.subList(sent, ids.size())) {
                        if (subscriptions.containsKey(id) || shapes.containsKey(id)) {
                            retries.restore(id, nowNanos);
                        }
                    }
                }
            }

            throw failure;
        }

        // The frames went out after the lock was released, so an unsubscribe on another thread
        // may have reached the socket first; follow it with another, or the server keeps a
        // subscription this client no longer holds.
        List<Map<String, Object>> dropped = new ArrayList<>();

        synchronized (lock) {
            for (int index = 0; index < ids.size(); index++) {
                String id = ids.get(index);

                if (!subscriptions.containsKey(id) && !shapes.containsKey(id)) {
                    dropped.add(
                            "shape_subscribe".equals(frames.get(index).get("type"))
                                    ? buildShapeUnsubscribeFrame(id)
                                    : buildUnsubscribeFrame(id));
                }
            }
        }

        for (Map<String, Object> unsubscribe : dropped) {
            socket.send(unsubscribe);
        }

        // Claimed only now: a batch claimed before a send above failed would keep its slots and
        // lose its freeze without ever going out.
        List<Resubscribe> batch;

        synchronized (lock) {
            // A socket attached while the frames above were written has its own pacing, which this
            // run must neither expire nor drain onto the socket it captured.
            if (sender == socket) {
                resubscribeSlots.values().removeIf(deadline -> deadline - nowNanos <= 0);
                batch = takeResubscribes(nowNanos);
            } else {
                batch = List.of();
            }
        }

        sendResubscribes(socket, batch, true);

        return frames.size() + batch.size();
    }

    /**
     * The earliest pending retry or paced re-subscribe deadline in {@link System#nanoTime} terms,
     * or null if none.
     */
    public Long nextSubscriptionRetryAtNanos() {
        synchronized (lock) {
            Long earliest = null;

            for (Map<String, Long> deadlines : List.of(retries.deadlines, resubscribeSlots)) {
                for (long deadline : deadlines.values()) {
                    if (earliest == null || deadline - earliest < 0) {
                        earliest = deadline;
                    }
                }
            }

            return earliest;
        }
    }

    /**
     * The server's retry hint on a subscription error in nanoseconds, or null when it sent none
     * this client can honour. Booleans and strings are not numbers, so they fall through.
     */
    private static Long retryAfterNanos(Map<String, Object> envelope) {
        if (!(envelope.get("retryAfterMs") instanceof Number number)) {
            return null;
        }

        double delay = number.doubleValue();

        if (Double.isNaN(delay) || Double.isInfinite(delay) || delay < 0) {
            return null;
        }

        return (long) (Math.min(delay, Offline.MAX_RETRY_AFTER_MS) * 1_000_000L);
    }

    /**
     * Applies one server frame and returns its type — {@code "error"} for a frame whose payload
     * would not decode, since that one was not delivered. Unknown types are ignored, per the
     * protocol's forward-compatibility rule.
     *
     * <p>The frame is taken as the attached socket's. A socket's own reader passes its frames to
     * the {@link FrameHandler} {@link #attachSocketHandler} returned instead, which knows the
     * socket they came from.
     *
     * <p>A frame a sender hands over from inside a whisper join or leave this client writes is
     * applied once that write returns, after the client's lock is released, and null is returned
     * for it: no callback runs while the lock is held.
     */
    public String handleFrame(String raw) {
        return handleFrame(raw, -1);
    }

    /**
     * {@link #handleFrame(String)} for a frame read from the socket of attach {@code generation},
     * or, when it is -1, from whichever socket is attached.
     */
    private String handleFrame(String raw, long generation) {
        return handleFrame(raw, generation, null, null, null);
    }

    /**
     * {@link #handleFrame(String, long)}, with the whisper registrations a held frame found when it
     * arrived, or null for one applied as it arrives. A cap refusal reaches only those, and a topic
     * refusal only a topic still on the listener list in {@code joinedOnArrival} and the join
     * attempt in {@code attemptsOnArrival}.
     */
    @SuppressWarnings("unchecked")
    private String handleFrame(
            String raw,
            long generation,
            Set<WhisperRegistration> registeredOnArrival,
            Map<String, List<WhisperRegistration>> joinedOnArrival,
            Map<String, Object> attemptsOnArrival) {
        if ("lunora-ping".equals(raw) || "lunora-pong".equals(raw)) {
            return null;
        }

        // A sender handing over a frame from inside a write this client makes under the lock (a
        // whisper join or leave). Its callbacks would run under the lock, where one that waits on
        // a thread needing it deadlocks, so it is applied once this thread releases the lock.
        if (Thread.holdsLock(lock)) {
            // The socket and listeners the frame arrived to, since either can change before it is
            // applied: a replaced socket's refusal reaches nobody, a cap refusal reaches only
            // the listeners registered when it arrived, and a topic refusal only a membership that
            // has not been left since.
            long readUnder = generation == -1 ? attachGeneration : generation;
            Set<WhisperRegistration> registered = new HashSet<>();
            Map<String, List<WhisperRegistration>> joined = new HashMap<>(whisperListeners);
            Map<String, Object> attempts = new HashMap<>(whisperJoinAttempts);

            whisperListeners.values().forEach(registered::addAll);
            heldFrames.get().add(() -> handleFrame(raw, readUnder, registered, joined, attempts));

            return null;
        }

        // Non-JSON frames, and JSON that is not an object (`null`, `[]`, `42`), are ignored rather
        // than fatal: an exception out of here ends the socket read loop, and with it every
        // subscription on the client.
        Map<String, Object> frame = parseObject(raw);

        if (frame == null) {
            return null;
        }

        String kind = frame.get("type") instanceof String text ? text : "";
        String id = frame.get("id") instanceof String text ? text : "";

        // ANY frame bearing a re-sent subscription's id proves the server has taken it off its
        // plate: an `ack`, but equally the `error` that refuses it or a `data` that overtakes its
        // ack. Releasing here rather than per type keeps an unanticipated frame, or a case that
        // returns early, from stalling the drain.
        FrameSender pacedSocket;
        List<Resubscribe> paced = List.of();

        synchronized (lock) {
            pacedSocket = sender;

            if (resubscribeSlots.remove(id) != null && pacedSocket != null) {
                paced = takeResubscribes(System.nanoTime());
            }
        }

        sendResubscribes(pacedSocket, paced, false);

        // The server answered this subscription, so a retry it was waiting on is moot. A `data`,
        // `delta`, `resume` or `settled` cancels it only once applied, below: one that cannot be
        // applied answers nothing, and the retry's snapshot is what unfreezes the subscription.
        if ("ack".equals(kind)) {
            synchronized (lock) {
                retries.cancel(id);
            }
        }

        // Each case resolves the subscription UNDER the lock and hands the
        // callback back out, rather than looking `entry` up once up here: the app
        // thread can unsubscribe in between, and `advance` writes the very state
        // the lock exists to protect.
        switch (kind) {
            case "data", "delta" -> {
                if ("data".equals(kind)) {
                    synchronized (lock) {
                        Subscription known = subscriptions.get(id);

                        // The older of two seeds of one subscription (a re-sent subscribe) can land
                        // last; applied, it rolls the value and the resume cursor back. It answers
                        // nothing, so a pending retry stays armed.
                        if (known != null && isStaleSeed(known, frame)) {
                            return kind;
                        }
                    }
                }

                Object payload = frame.get("data") != null ? frame.get("data") : frame.get("delta");
                Object value;

                try {
                    value = Wire.decode(payload);
                } catch (RuntimeException error) {
                    // Same shape as the Json.parse guard above: Wire.decode can throw a
                    // Wire.WireFormatException OR an unwrapped RuntimeException from a
                    // nested decoder (e.g. Base64's IllegalArgumentException on a
                    // malformed bytes tag), and either must reach the consumer's error
                    // callback rather than vanish or escape handleFrame — silently
                    // dropping the frame trades a crash for a subscription that goes
                    // quietly stale.
                    Consumer<SubscriptionError> onError = null;
                    String code = CODE_INVALID_FRAME;

                    synchronized (lock) {
                        Subscription entry = subscriptions.get(id);

                        if (entry != null) {
                            // A refused row change never reaches the base, so drop any held run and
                            // freeze: a later frame cannot commit past the refused row.
                            boolean deltaFrame = "delta".equals(kind);

                            discardRun(entry);

                            if (deltaFrame) {
                                code = CODE_WIRE_DECODE_FAILED;

                                // Already frozen: the freeze was reported once.
                                if (!entry.poisoned) {
                                    entry.poisoned = true;
                                    onError = entry.onError;
                                }
                            } else {
                                onError = entry.onError;
                            }
                        }
                    }

                    if (onError != null) {
                        // Same code and same kind as the other seven ports: a
                        // consumer switching on error.code() got null from here
                        // alone, and a frame reported as "data" reads as one that
                        // was delivered.
                        onError.accept(
                                new SubscriptionError(
                                        code, "malformed wire value: " + error.getMessage()));
                    }

                    return "error";
                }

                List<Runnable> deferred = new ArrayList<>();

                frozen:
                synchronized (lock) {
                    Subscription entry = subscriptions.get(id);

                    if (entry == null) {
                        return kind;
                    }

                    // The merge applies to the SERVER base, not the displayed value: the layers
                    // are re-folded onto the merged result below, as for a data frame. A row
                    // change that cannot be merged leaves the base as it was; the reference
                    // re-snapshots here, this port has no such path, so the next data frame
                    // reconciles it.
                    if ("data".equals(kind)) {
                        // A snapshot is authoritative, so it ends any poisoning.
                        entry.poisoned = false;
                        discardRun(entry);
                        entry.state.serverBase = value;
                    } else {
                        if (entry.poisoned) {
                            // A dropped row change is only replayed if the resume cursor stays
                            // before it, and only the last frame of a run carries a cursor.
                            return kind;
                        }

                        Object base = entry.holding ? entry.heldBase : entry.state.serverBase;

                        if (DeltaMerge.resolve(base, value)
                                instanceof DeltaMerge.Outcome.Publish publish) {
                            if (Boolean.TRUE.equals(frame.get("more"))) {
                                // Neither the cursor nor the optimistic layers move until the run's
                                // last frame commits it.
                                entry.heldBase = publish.value();
                                entry.holding = true;

                                return kind;
                            }

                            discardRun(entry);
                            entry.state.serverBase = publish.value();
                        } else {
                            // The run cannot commit, and replaying it needs the cursor from before
                            // it.
                            discardRun(entry);
                            // Nothing changed, so nothing is published. Poisoned until a data
                            // frame or a resubscribe, so a later frame's cursor cannot move the
                            // resume position past the dropped change.
                            entry.poisoned = true;
                            // Reported once, when the freeze starts; the label exits the lock so
                            // the callback runs after it.
                            Consumer<SubscriptionError> handler = entry.onError;
                            if (handler != null) {
                                deferred.add(
                                        () ->
                                                handler.accept(
                                                        new SubscriptionError(
                                                                "delta_unmergeable",
                                                                "a row change could not be merged;"
                                                                    + " the subscription is frozen"
                                                                    + " until a snapshot or a"
                                                                    + " resubscribe")));
                            }
                            break frozen;
                        }
                    }

                    // Advanced only once the frame is applied: a poisoned subscription returned
                    // above and leaves the resume cursor where it was.
                    retries.cancel(id);
                    entry.holdsValue = true;
                    advance(entry, frame);

                    // `cursor` is OPTIONAL on data/delta frames, so a frame without one LEAVES the
                    // tracked cursor where it was. Nulling it strands every pending layer: the
                    // tracked cursor is what a write's commitCursor is compared against, so a
                    // confirm that should drop the overlay keeps it instead and the write renders
                    // twice until some later cursored frame happens to land.
                    if (frame.get("cursor") instanceof Number number) {
                        entry.state.serverCursor = number.longValue();
                    }

                    // Drop the overlays this frame has caught up with, then RE-FOLD the rest onto
                    // the new authoritative base rather than clobbering them: a still-queued
                    // write's predicted value has to survive an unrelated delta on this query.
                    Optimistic.dropConfirmedLayers(entry.state, entry.state.serverCursor);
                    Optimistic.notifySubscription(
                            entry.state,
                            Optimistic.fold(entry.state.serverBase, entry.state.layers),
                            deferred);
                }

                runDeferred(deferred);
            }
            case "resume", "settled" -> {
                List<Runnable> deferred = new ArrayList<>();

                synchronized (lock) {
                    Subscription entry = subscriptions.get(id);

                    if (entry == null) {
                        return kind;
                    }

                    // A poisoned subscription ignores these frames too: their cursor would move
                    // the resume position past the dropped row change.
                    if (entry.poisoned) {
                        return kind;
                    }

                    // A resume means the server is about to replay a held run. A settled frame
                    // mid-run carries a cursor past rows this client never applied, so taking it
                    // would ack a checkpoint it does not have: drop the run, keep the cursor, and
                    // freeze so a later delta cannot commit past the dropped part.
                    if ("settled".equals(kind) && entry.holding) {
                        discardRun(entry);
                        entry.poisoned = true;

                        return kind;
                    }

                    if ("resume".equals(kind)) {
                        discardRun(entry);
                    }

                    retries.cancel(id);
                    advance(entry, frame);

                    // A resume/settled frame advances the cursor without a value change — but a
                    // write whose result was byte-identical for this query still committed at or
                    // under this cursor, so its overlay is confirmed. Sweep here too, not just on
                    // data frames, or a no-visible-change write leaves its prediction on screen
                    // until some unrelated write happens to produce a data frame — indefinitely on
                    // a quiet query.
                    if (frame.get("cursor") instanceof Number number) {
                        entry.state.serverCursor = number.longValue();
                    }

                    if (Optimistic.dropConfirmedLayers(entry.state, entry.state.serverCursor)) {
                        Optimistic.notifySubscription(
                                entry.state,
                                Optimistic.fold(entry.state.serverBase, entry.state.layers),
                                deferred);
                    }
                }

                runDeferred(deferred);
            }
            case "error" -> {
                Map<String, Object> envelope =
                        frame.get("error") instanceof Map<?, ?> map
                                ? (Map<String, Object>) map
                                : new LinkedHashMap<>();
                String message =
                        frame.get("message") instanceof String text
                                ? text
                                : envelope.get("message") instanceof String inner
                                        ? inner
                                        : "subscription error";
                ErrorDetail detail = ErrorDetail.of(envelope);
                SubscriptionError error =
                        new SubscriptionError(
                                envelope.get("code") instanceof String code ? code : null,
                                message,
                                decodeErrorData(envelope.get("data")),
                                detail.hint(),
                                detail.why(),
                                detail.docsUrl());

                // Token expiry is the session's, not the subscription's: report it, and do not
                // route the frame, whether or not it names one.
                if (CODE_TOKEN_EXPIRED.equals(error.code())) {
                    notifyTokenExpired();

                    return kind;
                }

                List<Consumer<SubscriptionError>> handlers = new ArrayList<>();
                List<WhisperRegistration> refused = new ArrayList<>();
                long refusedUnder;

                synchronized (lock) {
                    refusedUnder = attachGeneration;
                    Subscription entry = subscriptions.get(id);
                    Shape shape = shapes.get(id);
                    Long delay = retryAfterNanos(envelope);

                    if (entry != null || shape != null) {
                        if (delay == null) {
                            // A hint-less error ends the subscription: drop an earlier hint's
                            // retry.
                            retries.cancel(id);
                        } else {
                            // A refusal for sending frames too fast is re-sent a bounded number of
                            // times in a row, then stays reported. A late frame from a detached or
                            // closed socket must not arm a retry no sender can fire: it would sit
                            // due until the next attach, or forever.
                            retries.refuse(
                                    id,
                                    delay,
                                    "TOO_MANY_FRAMES".equals(error.code()),
                                    !closed && sender != null);
                        }
                    }

                    if (entry != null && entry.onError != null) {
                        handlers.add(entry.onError);
                    }

                    if (shape != null && shape.onError != null) {
                        handlers.add(shape.onError);
                    }

                    if (!frame.containsKey("id")) {
                        addWhisperRefusalHandlers(
                                frame.get("topic"),
                                error,
                                generation,
                                registeredOnArrival,
                                joinedOnArrival,
                                attemptsOnArrival,
                                refused);
                    }
                }

                for (Consumer<SubscriptionError> handler : handlers) {
                    handler.accept(error);
                }

                deliverWhisperRefusal(refused, error, refusedUnder);
            }
            case "complete" -> {
                // NON-DESTRUCTIVE, and that is the whole point: removing the entry takes it out
                // of the map resendSubscriptions walks, so the query froze for the life of the
                // process across every future reconnect, with nothing reported. Fan a
                // cancellation to the listener and leave the registration in place; the next
                // reconnect resubscribes it.
                Consumer<SubscriptionError> cancelled;

                synchronized (lock) {
                    Subscription entry = subscriptions.get(id);

                    cancelled = entry == null ? null : entry.onError;
                }

                if (cancelled != null) {
                    cancelled.accept(
                            new SubscriptionError(
                                    "SUBSCRIPTION_CANCELLED",
                                    "subscription was cancelled by the server"));
                }
            }
            case "pokeStart" -> {
                // A poke without a string id opens nothing: its parts and its end could never name
                // it, and a buffer keyed "null" would be joined by the next id-less frame.
                if (!(frame.get("pokeId") instanceof String)) {
                    return kind;
                }

                synchronized (lock) {
                    // Evict oldest-first at the cap. A LinkedHashMap iterates in insertion
                    // order, so the first key is the oldest buffer; one that old is no
                    // longer going to see its pokeEnd.
                    Iterator<String> oldest = pokes.keySet().iterator();

                    while (pokes.size() >= MAX_PENDING_POKES && oldest.hasNext()) {
                        oldest.next();
                        oldest.remove();
                    }

                    pokes.put(
                            String.valueOf(frame.get("pokeId")),
                            new PokeBuffer(
                                    frame.get("baseCheckpoint") instanceof Number base
                                            ? base
                                            : null,
                                    frame.get("epoch") instanceof String epoch ? epoch : null));
                }
            }
            case "whisper" -> {
                // A whisper names its topic, so one without a non-empty string topic reaches no
                // listener, and one whose data will not decode is dropped rather than raised.
                if (!(frame.get("topic") instanceof String topic) || topic.isEmpty()) {
                    return kind;
                }

                Object value;

                try {
                    value = Wire.decode(frame.get("data"));
                } catch (RuntimeException undecodable) {
                    return kind;
                }

                List<WhisperRegistration> listeners;

                synchronized (lock) {
                    listeners = List.copyOf(whisperListeners.getOrDefault(topic, List.of()));
                }

                for (WhisperRegistration registration : listeners) {
                    try {
                        registration.listener.accept(value);
                    } catch (RuntimeException ignored) {
                        // An app listener must not end the socket reader.
                    }
                }
            }
            case "pokePart" -> bufferPokePart(frame);
            case "pokeEnd" -> applyPoke(frame);
            default -> {
                // Ignored.
            }
        }

        return kind;
    }

    /** Cursors compare only within one epoch, and only against a value the subscription holds. */
    private static boolean isStaleSeed(Subscription entry, Map<String, Object> frame) {
        return frame.get("cursor") instanceof Number cursor
                && Double.isFinite(cursor.doubleValue())
                && cursor.doubleValue() == Math.rint(cursor.doubleValue())
                && entry.holdsValue
                && entry.cursor instanceof Number held
                && frame.get("epoch") instanceof String epoch
                && epoch.equals(entry.epoch)
                && cursor.doubleValue() < held.doubleValue();
    }

    /**
     * Advances the resume position to what the frame carries — but only a cursor that IS one (an
     * integer) and an epoch that is a string. Anything else is not a position: resending a string
     * cursor verbatim asked the server to resume from {@code "9"}.
     */
    private static void advance(Subscription entry, Map<String, Object> frame) {
        if (frame.get("cursor") instanceof Number cursor
                && Double.isFinite(cursor.doubleValue())
                && cursor.doubleValue() == Math.rint(cursor.doubleValue())) {
            entry.cursor = cursor;
        }

        if (frame.get("epoch") instanceof String epoch) {
            entry.epoch = epoch;
        }
    }

    /**
     * Parts buffer until {@code pokeEnd}: a poke is an atomic batch, so applying them as they
     * arrive would expose a torn view, and a socket dropping mid-poke would leave it permanently
     * half-applied.
     */
    @SuppressWarnings("unchecked")
    private void bufferPokePart(Map<String, Object> frame) {
        List<Map<String, Object>> operations = new ArrayList<>();

        if (frame.get("rowsPatch") instanceof List<?> rows) {
            for (Object row : rows) {
                if (row instanceof Map<?, ?> operation) {
                    operations.add((Map<String, Object>) operation);
                }
            }
        }

        synchronized (lock) {
            PokeBuffer buffer = pokes.get(String.valueOf(frame.get("pokeId")));

            // A part for an unknown poke is dropped: without its pokeStart there
            // is no batch to join, and guessing would apply a fragment of one.
            if (buffer == null) {
                return;
            }

            String shapeId = String.valueOf(frame.get("shapeId"));

            buffer.parts.computeIfAbsent(shapeId, key -> new ArrayList<>()).addAll(operations);

            if (frame.get("checkpointSig") instanceof String signature) {
                buffer.sigs.put(shapeId, signature);
            }

            Object base =
                    frame.get("baseCheckpoint") instanceof Number number
                            ? number
                            : buffer.startBase;

            if (base != null) {
                buffer.bases.put(shapeId, base);
            }

            // Recorded sticky (never cleared) so a server that splits one seed across
            // several parts still replaces rather than merges. `reset` is the ONLY
            // signal: a missing `baseCheckpoint` does not imply a seed, and a
            // retention re-seed arrives with the epoch unchanged.
            if (Boolean.TRUE.equals(frame.get("reset"))) {
                buffer.resets.add(shapeId);
            }
        }
    }

    /** One `onRows` callback plus the rows it is to be handed, snapshotted. */
    private record Delivery(Consumer<List<Object>> onRows, List<Object> rows) {}

    /** One `onError` callback plus the error it is to be handed. */
    private record ErrorDelivery(Consumer<SubscriptionError> onError, SubscriptionError error) {}

    private void applyPoke(Map<String, Object> frame) {
        List<Delivery> deliveries = new ArrayList<>();
        List<ErrorDelivery> errorDeliveries = new ArrayList<>();
        List<Map<String, Object>> reseeds = new ArrayList<>();
        FrameSender socket;

        // The view is mutated under the lock; `onRows`/`onError` fire after it is
        // released, with the row snapshot taken while still holding it — so a
        // callback sees one consistent poke even if the next one lands mid-delivery.
        synchronized (lock) {
            socket = sender;

            PokeBuffer buffer = pokes.remove(String.valueOf(frame.get("pokeId")));

            if (buffer == null) {
                return;
            }

            for (Map.Entry<String, List<Map<String, Object>>> entry : buffer.parts.entrySet()) {
                Shape shape = shapes.get(entry.getKey());

                if (shape == null) {
                    continue;
                }

                // Every row is decoded BEFORE the view is touched: a poke is applied whole or
                // not at all. Clearing for a reset and then failing on a row left the view
                // half-applied (or empty), and skipping the row while applying the rest advanced
                // the checkpoint past a row the view never held — so no resume would send it
                // again. Refused, the view, checkpoint and epoch all stay put and the shape's
                // error callback is told; the other shapes in the poke still apply. Decoding comes
                // before the divergence check below, so an undecodable poke on a diverged base is
                // reported rather than answered with a re-seed.
                Map<Map<String, Object>, Object> decoded = new java.util.IdentityHashMap<>();
                RuntimeException failure = null;

                for (Map<String, Object> operation : entry.getValue()) {
                    Object value = operation.get("value");

                    if ("delete".equals(operation.get("op")) || value == null) {
                        continue;
                    }

                    try {
                        // Caught broadly, not just Wire.WireFormatException: a nested decoder
                        // throws its own unchecked exceptions (Base64's, say).
                        decoded.put(operation, Wire.decode(value));
                    } catch (RuntimeException error) {
                        failure = error;

                        break;
                    }
                }

                if (failure != null) {
                    if (shape.onError != null) {
                        errorDeliveries.add(
                                new ErrorDelivery(
                                        shape.onError,
                                        new SubscriptionError(
                                                CODE_WIRE_DECODE_FAILED,
                                                "malformed wire value: " + failure.getMessage())));
                    }

                    continue;
                }

                // An epoch mismatch means the changelog forked since this view last applied; a
                // base mismatch means the diff was computed against a checkpoint the view is not
                // at (a dropped or refused poke). Splicing it on would corrupt the view, so drop
                // it, clear its position, skip the ops and re-subscribe COLD so the server
                // re-seeds it. A reset part is its complete membership, and settles either.
                Object base = buffer.bases.get(entry.getKey());
                boolean epochForked =
                        buffer.epoch != null
                                && shape.epoch != null
                                && !buffer.epoch.equals(shape.epoch);
                boolean baseDiverged =
                        base instanceof Number expected
                                && shape.checkpoint instanceof Number actual
                                && expected.doubleValue() != actual.doubleValue();

                if (!buffer.resets.contains(entry.getKey()) && (epochForked || baseDiverged)) {
                    shape.rows.clear();
                    shape.checkpoint = null;
                    shape.checkpointSig = null;
                    shape.epoch = null;

                    if (shape.onRows != null) {
                        deliveries.add(new Delivery(shape.onRows, new ArrayList<>()));
                    }

                    reseeds.add(
                            buildShapeSubscribeFrame(
                                    entry.getKey(), shape.name, shape.args, null, null, null));

                    continue;
                }

                // A reset part is the shape's complete membership, so it is authoritative
                // on its own: drop what we hold before applying it. `.global()` shapes
                // re-seed in full on EVERY reconnect and an op-log shape past changelog
                // retention does too, so without this a row deleted while the socket was
                // down is never removed.
                if (buffer.resets.contains(entry.getKey())) {
                    shape.rows.clear();
                }

                for (Map<String, Object> operation : entry.getValue()) {
                    String key = String.valueOf(operation.get("key"));

                    if ("delete".equals(operation.get("op"))) {
                        shape.rows.remove(key);

                        continue;
                    }

                    // A value-less upsert is membership-only; it must not blank an
                    // existing row.
                    if (!decoded.containsKey(operation)) {
                        continue;
                    }

                    shape.rows.put(key, decoded.get(operation));
                }

                if (frame.containsKey("checkpoint")) {
                    shape.checkpoint = frame.get("checkpoint");
                    // The signature vouches for this checkpoint alone: a poke that carries none
                    // leaves nothing to echo.
                    shape.checkpointSig = buffer.sigs.get(entry.getKey());
                }

                if (frame.containsKey("epoch")) {
                    shape.epoch = frame.get("epoch");
                }

                if (shape.onRows != null) {
                    // A LinkedHashMap iterates in insertion order and keeps a re-put key in
                    // place, which is the view's order; a parallel key list would make every
                    // delete a linear scan.
                    List<Object> rows = new ArrayList<>(shape.rows.values());

                    deliveries.add(new Delivery(shape.onRows, rows));
                }
            }
        }

        if (socket != null) {
            for (Map<String, Object> reseed : reseeds) {
                socket.send(reseed);
            }
        }

        for (Delivery delivery : deliveries) {
            delivery.onRows().accept(delivery.rows());
        }

        for (ErrorDelivery errorDelivery : errorDeliveries) {
            errorDelivery.onError().accept(errorDelivery.error());
        }
    }

    /**
     * The socket URL: the origin with its scheme swapped, plus the shard and the admin ticket as
     * {@code ?token=} when present. The session credential is never in the URL; it travels in the
     * {@code connect} frame.
     *
     * <p>{@code shard=} is omitted for an empty key as well as an absent one, for the same reason
     * {@link #buildRpcBody} omits it: {@code ""} is the default shard here and a distinct named
     * shard to the runtime, and a socket opened against the wrong one would deliver frames for a
     * shard the writes never reach.
     */
    public String wsUrl(String shardKey) {
        String endpoint = join(WS_PATH);

        if (endpoint.startsWith("https://")) {
            endpoint = "wss://" + endpoint.substring("https://".length());
        } else if (endpoint.startsWith("http://")) {
            endpoint = "ws://" + endpoint.substring("http://".length());
        }

        List<String> params = new ArrayList<>();

        if (shardKey != null && !shardKey.isEmpty()) {
            params.add("shard=" + URLEncoder.encode(shardKey, StandardCharsets.UTF_8));
        }

        String ticket = resolve(wsTicketProvider);

        if (ticket != null) {
            params.add("token=" + URLEncoder.encode(ticket, StandardCharsets.UTF_8));
        }

        if (params.isEmpty()) {
            return endpoint;
        }

        return endpoint + (endpoint.contains("?") ? "&" : "?") + String.join("&", params);
    }

    // --- Offline-capable writes ------------------------------------------------------------
    //
    // The write path itself lives in {@link Submit}; what follows is the client-facing surface it
    // hangs off, plus the two lookups it needs into the subscription registry.

    /**
     * Writes, sending it now or queueing it until the socket is back.
     *
     * <p>It returns as soon as the write is either committed or durably queued. A queued write's
     * optimistic overlay stays displayed until the replay's commit cursor is reached by a server
     * frame; a failed one rolls back.
     */
    public MutationOutcome submit(SubmitOptions options) {
        return Submit.submit(this, options);
    }

    /**
     * Restores writes persisted in a prior session; returns their shard keys.
     *
     * <p>Open a socket for each returned key and flush it to replay them. A restored write has no
     * live caller, so its verdict arrives only through {@link #onMutationSettled}.
     */
    public List<String> hydrateOfflineQueue() {
        return Submit.hydrate(this);
    }

    /**
     * Replays one shard's queued writes, in order, over HTTP. Call it when that shard's socket
     * comes back.
     *
     * <p>Each write replays under its own idempotency key, so one the server already committed is
     * de-duplicated rather than applied twice. Per write: success confirms its optimistic overlay
     * against the ECHOED commit cursor; a coded verdict is terminal; a transient failure — a raw
     * transport error, or one of {@link Offline#TRANSIENT_ERROR_CODES} — stops the flush and
     * re-queues that write and every unreplayed one, in order, for the next attempt.
     */
    public FlushReport flushOfflineQueue(String shardKey) {
        return Submit.flush(this, shardKey);
    }

    /** One matching subscription's layer state, paired with the value it displays right now. */
    record StateSnapshot(Optimistic.State state, Object value) {}

    /**
     * Every subscription registered under exactly this (path, args, shard), with what it displays.
     *
     * <p>A linear scan, unlike {@code @lunora/client}'s keyed registry, and deliberately: this
     * client does not de-duplicate subscriptions, so several can share one triple and all of them
     * must receive the overlay. The scan is over a handful of entries on the write path, never the
     * frame path.
     *
     * <p>The displayed value is read HERE, under the monitor, rather than by the caller afterwards:
     * the write path runs a consumer's transform against it with the monitor released, and a value
     * read outside would be torn against a concurrent frame rather than merely stale.
     */
    List<StateSnapshot> snapshotStates(String functionPath, Object args, String shardKey) {
        String argsKey =
                Key.stableWireKey(args == null ? new LinkedHashMap<String, Object>() : args);
        List<StateSnapshot> matches = new ArrayList<>();

        synchronized (lock) {
            for (Subscription entry : subscriptions.values()) {
                if (entry.functionPath.equals(functionPath)
                        && entry.argsKey.equals(argsKey)
                        && Offline.sameShard(entry.shardKey, shardKey)) {
                    matches.add(new StateSnapshot(entry.state, entry.state.lastValue));
                }
            }
        }

        return matches;
    }

    /** Every subscribed query on {@code functionPath}, whatever args it was subscribed under. */
    List<QueryEntry> matchingQueries(String functionPath, String shardKey) {
        List<QueryEntry> matches = new ArrayList<>();

        synchronized (lock) {
            for (Subscription entry : subscriptions.values()) {
                if (entry.functionPath.equals(functionPath)
                        && Offline.sameShard(entry.shardKey, shardKey)) {
                    matches.add(new QueryEntry(entry.args, entry.state.lastValue));
                }
            }
        }

        return matches;
    }

    /**
     * The layered value behind one subscription id, or null when it is gone.
     *
     * <p>Package-private, for the conformance suite: the tracked cursor and the pending-layer count
     * are internal state with no consumer-facing accessor, and asserting on them is what holds the
     * real frame handler to the shared fixture rather than a transcription of it.
     */
    Optimistic.State subscriptionState(String id) {
        synchronized (lock) {
            Subscription entry = subscriptions.get(id);

            return entry == null ? null : entry.state;
        }
    }

    /**
     * Applies the frames {@link #handleFrame} held on this thread, once it no longer holds {@link
     * #lock}. A frame's own exception is dropped: the sender call that read it has returned, and
     * the write that held it must not fail for it.
     */
    private void applyHeldFrames() {
        if (Thread.holdsLock(lock)) {
            return;
        }

        Deque<Runnable> held = heldFrames.get();

        for (Runnable frame = held.poll(); frame != null; frame = held.poll()) {
            try {
                frame.run();
            } catch (Exception ignored) {
                // See above: nobody is left to raise it to.
            }
        }
    }

    /** Runs the notifications queued while the monitor was held. */
    static void runDeferred(List<Runnable> deferred) {
        for (Runnable call : deferred) {
            call.run();
        }
    }

    private String join(String path) {
        return (baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl)
                + path;
    }
}
