package lunora

import (
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"reflect"
	"runtime"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	// RPCPath is the single endpoint every query/mutation/action posts to.
	RPCPath = "/_lunora/rpc"
	// RPCBatchPath is where a flush of two or more queued writes goes, as one
	// hop carrying independent calls.
	RPCBatchPath = "/_lunora/rpc-batch"
	// WSPath is the live-subscription endpoint.
	WSPath = "/_lunora/ws"
)

// Verb selects which RPC method Call dispatches to. Generated code emits these
// constants rather than raw strings, so a typo in a target template is a
// compile error instead of a read silently sent over the write path.
type Verb string

const (
	// VerbQuery is a read.
	VerbQuery Verb = "query"
	// VerbMutation is a write, optionally carrying an idempotency key.
	VerbMutation Verb = "mutation"
	// VerbAction is an external side effect; never idempotency-keyed.
	VerbAction Verb = "action"
)

// HTTPPoster performs one POST. Injected rather than assumed so the conformance
// suite runs with no network and a consumer keeps its own transport, timeouts,
// and retry policy.
type HTTPPoster func(endpoint string, headers map[string]string, body []byte) (status int, response []byte, err error)

// FrameSender writes one JSON frame to an open socket. Injected for the same
// reason: this package stays dependency-free and the caller picks a WebSocket
// library.
type FrameSender func(frame map[string]any) error

// FrameHandler applies one frame read from the socket it was returned for, as
// [Client.HandleFrame] does, and ignores it once that socket is detached or replaced.
type FrameHandler func(raw []byte) (string, error)

// DataHandler receives each decoded subscription value.
type DataHandler func(value any)

// RowsHandler receives a shape's full row set after each poke is applied.
type RowsHandler func(rows []any)

// ErrorHandler receives each subscription-scoped error frame.
type ErrorHandler func(err SubscriptionError)

// Unsubscribe cancels a subscription and tells the server to stop.
type Unsubscribe func()

// APIError is a coded error from an RPC error envelope.
type APIError struct {
	Code    string
	Message string
	Data    any
	// Transient says the call never reached a verdict: a reply with no readable
	// error envelope (an edge error page, a WAF block, a proxy, a body that is
	// not a JSON object) — except a 413, which is PAYLOAD_TOO_LARGE, a verdict on
	// the request's size. It is set where the HTTP STATUS is still in scope,
	// because nothing downstream can recover it: Code alone cannot tell an
	// INTERNAL a function returned from the INTERNAL this client synthesises for
	// a body that never came from one. A CODED envelope never sets it — the code
	// is the verdict whatever the status, so a coded 5xx is terminal on the
	// single-call and batch replay paths alike. See isTransient.
	Transient bool
	// Hint, Why and DocsURL are the server's advice for a reader; empty when the
	// envelope carried none, or one of the wrong type. A hint sent as a list of
	// lines is one string, the lines joined by a newline.
	Hint    string
	Why     string
	DocsURL string
	// resultUndecodable marks the error this client raises when a SUCCESSFUL
	// reply's result will not decode — the write committed. It is where the
	// failure arose, not the code: a server may answer WIRE_DECODE_FAILED
	// itself, and that is a refusal.
	resultUndecodable bool
}

func (e APIError) Error() string { return fmt.Sprintf("%s: %s", e.Code, e.Message) }

// SubscriptionError is a subscription-scoped error the server pushed.
type SubscriptionError struct {
	Code    string
	Message string
	// Data is the wire-decoded `data` of the error frame, nil when it carried
	// none or one the codec refuses. Hint, Why and DocsURL are as on APIError.
	Data    any
	Hint    string
	Why     string
	DocsURL string
}

// errorDetail reads the advice an error envelope or error frame carries. A
// field of the wrong type is absent rather than an error: it is advice for a
// reader, and a malformed one must not hide the code. A `data` the codec
// refuses is dropped for the same reason: the envelope is still the server's
// coded verdict, and escaping as a bare codec error made a replay classify it
// as a transport failure and re-send it forever.
func errorDetail(envelope map[string]any) (data any, hint, why, docsURL string) {
	if payload, present := envelope["data"]; present && payload != nil {
		if decoded, err := DecodeWire(payload); err == nil {
			data = decoded
		}
	}

	switch value := envelope["hint"].(type) {
	case string:
		hint = value
	case []any:
		lines := make([]string, 0, len(value))

		for _, line := range value {
			text, isString := line.(string)
			if !isString {
				lines = nil

				break
			}

			lines = append(lines, text)
		}

		hint = strings.Join(lines, "\n")
	}

	why, _ = envelope["why"].(string)
	docsURL, _ = envelope["docsUrl"].(string)

	return data, hint, why, docsURL
}

func (e SubscriptionError) Error() string {
	if e.Code == "" {
		return e.Message
	}

	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

// ResubscribeConcurrency is how many re-sent subscribe frames a reconnect keeps
// unanswered at once before it waits for a reply. Each one runs its query
// server-side to build a snapshot, and most land on the one default-shard Durable
// Object, so an unpaced burst can knock it over (RESUBSCRIBE_CONCURRENCY in
// packages/client/src/client-tuning.ts, issue #796).
const ResubscribeConcurrency = 3

// ResubscribeAckTimeout is how long an unanswered re-subscribe holds its slot
// before the next one goes out without it. A slot no reply ever frees would stop
// every queued re-subscribe until the next reconnect, which is worse than the
// burst the pacing avoids.
const ResubscribeAckTimeout = 10 * time.Second

// MaxRateLimitRetries is how many times in a row a subscribe refused for sending frames too
// fast is re-sent at the server's hint before the refusal stays reported and nothing more
// is sent. Any answer to the id restarts the count.
const MaxRateLimitRetries = 5

// Client is a Lunora deployment client.
type Client struct {
	// BaseURL is the deployment origin, e.g. https://app.example.com.
	BaseURL string
	// Post performs the HTTP round-trip.
	Post HTTPPoster

	// mu guards clientID, identity, authToken, subscriptions, nextID, and send.
	//
	// Not optional in Go. The normal topology is a socket read loop calling
	// HandleFrame on one goroutine while application code calls Subscribe on
	// another, and Go's map runtime answers a concurrent read/write with
	// `fatal error: concurrent map read and map write` — which no recover()
	// catches. An unsynchronised map here kills the consumer's process.
	mu sync.Mutex
	// clientID identifies this client to the shard. It rides every write that
	// carries an idempotency key, because an anonymous caller has no
	// server-minted user id to namespace its de-duplication rows by. Read it with
	// ClientID and replace it with SetClientID — both under mu, because the write
	// path reads it from whichever goroutine called Submit while a sign-in may be
	// replacing it from another.
	//
	// NewClient mints a fresh one per instance, which is what a shared constant
	// cannot be: the shard namespaces anonymous idempotency by this value, so two
	// anonymous callers sharing it also share one de-duplication key space, and a
	// colliding caller-supplied mutation id makes the second write short-circuit
	// to the first caller's cached result without ever running.
	//
	// Pin a stable value with SetClientID when the offline queue is DURABLE: a
	// write restored after a restart replays under the id that issued it, so a
	// per-process id would namespace the replay somewhere the original write
	// never was.
	clientID string
	// identity is an opaque, stable, NON-SECRET stamp for whoever is signed in —
	// a user id, not a bearer token. It is persisted alongside every queued write
	// and re-checked before that write replays, so a restart cannot push one
	// user's queued writes as another. A token names the identity it belongs to,
	// so SetAuthToken refuses one while no identity is set, and SetIdentity
	// refuses clearing it while a token is set. See Identity/SetIdentity.
	identity *string
	// authToken, when set, rides every RPC as `authorization: Bearer …`. See
	// AuthToken/SetAuthToken.
	authToken     string
	send          FrameSender
	subscriptions map[string]*subscription
	shapes        map[string]*shapeSubscription
	pokes         map[string]*pokeBuffer
	// pokeOrder is the insertion order of pokes, oldest first — Go maps have no
	// order of their own, so the eviction in HandleFrame needs it to know which
	// buffer is oldest.
	pokeOrder   []string
	nextID      int
	nextShapeID int
	// streams holds each open Stream's teardown, so Close can end them.
	streams      map[int]func()
	nextStreamID int

	// offline holds the writes made while send was nil. Guarded by mu, which is
	// why OfflineQueue carries no lock of its own.
	offline *OfflineQueue
	// flushNotBefore is the instant before which FlushOfflineQueue is a no-op,
	// set when a replay came back rate-limited and the envelope named a delay.
	// Compared with time.Until, which uses Go's monotonic reading, so a
	// wall-clock adjustment cannot strand a queue for hours.
	flushNotBefore   time.Time
	wasEverConnected bool
	closed           bool
	settledListeners []func(MutationSettled)

	// retries owns the re-subscribes a retry hint asked for, and the count that bounds them.
	// Guarded by mu.
	retries retryBook

	// attachGeneration changes on every attach, detach and close, so a retry batch
	// sent outside mu can tell that the socket it captured is gone. Guarded by mu.
	attachGeneration int

	// resubscribeQueue holds the query subscription ids a reconnect has yet to
	// re-send, in subscribe order, and resubscribeSlots the ones sent and not yet
	// heard back about, each with the deadline after which it stops holding a slot.
	// See ResendSubscriptions. Guarded by mu; a nil map reads as empty.
	resubscribeQueue []string
	resubscribeSlots map[string]time.Time
	// resubscribePumping marks a pumpResubscribes call draining the queue onto the
	// socket of attach generation resubscribePumpGeneration. Guarded by mu.
	resubscribePumping        bool
	resubscribePumpGeneration int

	// sessionToken is the WS session credential, sent as connect.token on every
	// socket open. It is not the RPC bearer (authToken), and it never rides a URL.
	// See SessionToken/SetSessionToken.
	sessionToken string
	// credentialGeneration advances each time sessionToken changes. A refusal
	// notifies once per generation, so a new credential gets its own notice.
	credentialGeneration int
	// socketGeneration is the credentialGeneration the attached socket opened under.
	socketGeneration int
	// refusedGeneration is the generation of the last 4003 refusal that notified; it
	// means nothing until refusalNotified is set, because generation 0 is real.
	refusalNotified       bool
	refusedGeneration     int
	tokenExpiredListeners []func()
	// whispers holds each joined topic's listeners, oldest first. A topic is present
	// exactly while it has a listener, and is joined with the server exactly then.
	whispers map[string][]whisperListener
	// whisperOrder numbers each topic by when it was first joined, so a reconnect rejoins them in registration order.
	whisperOrder map[string]int
	whisperJoins int
	// unjoined holds the topics whose last join write failed, so the next listener sends the join again.
	unjoined map[string]bool
	// whisperRefusals holds the refusal each joined topic got, with the attach generation of the
	// socket that gave it. A later listener on the topic sends no join of its own, so it would never
	// hear the verdict without it.
	whisperRefusals map[string]whisperRefusal
	// liveWhisperIDs holds the id of every registered whisper listener, so a refusal checks that its
	// listener is still registered without scanning the topic.
	liveWhisperIDs map[int]struct{}
	nextWhisperID  int
	// refusalsRunning holds, per whisper listener id, the refusal callbacks running for it. Guarded by mu.
	refusalsRunning map[int]*refusalRun
	// refusalCallbacks counts, per goroutine id, this client's refusal callbacks running on that
	// goroutine. A leave made on such a goroutine does not wait for callbacks on other goroutines:
	// two callbacks that each close the other's room would wait for each other. Guarded by mu.
	refusalCallbacks map[uint64]int
	// whisperRefusalChecked and whisperLeaveAwaitingRefusal are test seams, nil otherwise. The first
	// runs between a refusal's registration check and its onError; the second when a leave finds a
	// refusal callback running for its listener on another goroutine, just before it waits for it.
	whisperRefusalChecked       func()
	whisperLeaveAwaitingRefusal func()
}

// whisperRefusal is a topic's refusal and the attach generation of the socket that gave it.
type whisperRefusal struct {
	generation int
	err        SubscriptionError
}

// refusalRun is the refusal callbacks running for one whisper listener, on any goroutines; done is
// closed once the last of them returns.
type refusalRun struct {
	count int
	done  chan struct{}
}

// whisperListener is one WhisperSubscribe registration, keyed by id so its
// unsubscribe can remove it without disturbing its neighbours.
type whisperListener struct {
	id      int
	handle  WhisperHandler
	onError ErrorHandler
}

// WhisperHandler receives each decoded whisper delivered on a topic.
type WhisperHandler func(value any)

// shapeSubscription is a partially-replicated keyed view maintained by pokes.
type shapeSubscription struct {
	id         string
	name       string
	args       any
	rows       map[string]any
	order      []string
	checkpoint any
	// checkpointSig is the server's signature over checkpoint, opaque here: it is only handed back.
	checkpointSig any
	epoch         any
	onRows        RowsHandler
	onError       ErrorHandler
}

// resubscribeFrame is the frame that re-opens the view from where it stands: a reconnect's resend
// and a retry hint's re-send both resume from the checkpoint and epoch the view holds, with the signature that vouches for them.
func (s *shapeSubscription) resubscribeFrame(id string) (map[string]any, error) {
	return BuildShapeSubscribeFrame(id, s.name, s.args, s.checkpoint, s.epoch, s.checkpointSig)
}

// pokeBuffer accumulates one poke's parts so they apply atomically at pokeEnd.
//
// Buffering is required, not an optimisation: a poke is defined as an atomic
// batch, so applying parts as they arrive would expose a torn view to the
// callback, and a socket that drops mid-poke would leave the view permanently
// half-applied.
type pokeBuffer struct {
	parts map[string][]map[string]any
	// partOrder is the shapes in the order their first part arrived: a poke's shapes
	// publish in that order, and a Go map would visit them in a random one.
	partOrder []string
	// resets holds the shapes whose part carried `reset: true` — the shape's
	// COMPLETE membership rather than a diff off what we hold. Kept per shape
	// because the flag is per part, and sticky (never cleared) so a server that
	// splits a seed across several parts still replaces rather than merges.
	resets map[string]bool
	// bases holds, per shape, the checkpoint the server computed its diff
	// against: the part's baseCheckpoint, else the pokeStart's. epoch is the
	// pokeStart's. Both are compared with the view's own at pokeEnd.
	bases          map[string]any
	baseCheckpoint any
	epoch          any
	// sigs holds, per shape, the server's signature over the checkpoint this poke ends at.
	sigs map[string]any
}

// MaxPendingPokes bounds the un-applied poke buffers a client retains. A buffer
// is only released at its pokeEnd; a socket that drops mid-poke never sends one,
// so without a bound the abandoned buffers accumulate for the life of the client
// — one per reconnect, and unbounded against a peer that opens pokes it never
// closes. Concurrent in-flight pokes number in the low single digits, so this is
// far above any legitimate working set.
const MaxPendingPokes = 64

type subscription struct {
	id           string
	functionPath string
	args         any
	// argsKey is the stable wire key of args, computed once at subscribe time so
	// a write's optimistic targeting can compare without re-serialising every
	// subscription's args on every write.
	argsKey  string
	shardKey string
	onData   DataHandler
	onError  ErrorHandler
	cursor   any
	epoch    any
	// hasValue is set once a data or delta frame has committed a base, null included, and
	// cleared when the base is dropped. A stale seed is only recognisable against a value
	// the server actually sent, not against the empty starting state.
	hasValue bool
	// poisoned is set when a row change could not be merged into the held base.
	// The change is dropped, and a later frame of the same run carries the resume
	// cursor, so honouring it would move the resume point past the dropped change
	// and a reconnect would never replay it. While set, delta frames are ignored;
	// a data frame (an authoritative snapshot) or a resubscribe clears it.
	poisoned bool
	// pending is the value of a delta run held so far (frames marked more). A run commits only
	// on its last frame, so the held frames never move the cursor, and a run cut off by a
	// reconnect leaves the resume point before it: the server replays the whole run.
	pending    any
	hasPending bool
	// state carries the displayed value and its optimistic overlays. See
	// optimistic.go.
	state OptimisticState
}

// NewClient builds a client for baseURL. post may be nil if only frame building
// and decoding are used (as in the conformance suite).
func NewClient(baseURL string, post HTTPPoster) *Client {
	return &Client{
		BaseURL:       baseURL,
		clientID:      RandomID(),
		Post:          post,
		offline:       NewOfflineQueue(OfflineQueueOptions{}),
		pokes:         map[string]*pokeBuffer{},
		shapes:        map[string]*shapeSubscription{},
		subscriptions: map[string]*subscription{},
		whispers:      map[string][]whisperListener{},
	}
}

// String renders the client for %v, %+v, %s and %q WITHOUT its AuthToken. The
// default struct formatting prints every field, so a client that reached a log
// line or an error message leaked the bearer token with it.
func (c *Client) String() string {
	token := "unset"
	if c.AuthToken() != "" {
		token = "[redacted]"
	}

	return fmt.Sprintf("lunora.Client{BaseURL: %q, AuthToken: %s}", c.BaseURL, token)
}

// GoString is String for %#v, which bypasses String and would otherwise dump
// the token verbatim.
func (c *Client) GoString() string { return c.String() }

// ClientID returns the id this client namespaces anonymous idempotency under.
func (c *Client) ClientID() string {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.clientID
}

// SetClientID replaces it. Call it before the first write: a write already
// queued keeps the id that ISSUED it, which is what makes a replay after a
// restart land in the namespace the original write was destined for.
func (c *Client) SetClientID(clientID string) {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.clientID = clientID
}

// Identity returns the stamp queued writes are bound to; nil means signed out.
func (c *Client) Identity() *string {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.identity
}

// SetIdentity records who is signed in. Accessors rather than an exported field:
// a consumer setting it from a sign-in handler while the socket goroutine is
// mid-flush is the ordinary case, and an unsynchronised field there is a data
// race the consumer's own `go test -race` would report against this package.
//
// A change FROM a set identity to a different one (a sign-out, or another user
// signing in) evicts the previous session: every subscription's resume cursor
// and epoch were that identity's position in the changelog, and every shape
// view held the rows THAT identity could see. Resuming from them under the new
// identity would splice a diff onto someone else's rows, so each query drops
// its cursor, epoch and server value, each shape view is emptied and its
// callback told so with an empty row set, and the next resubscribe is cold. A
// first sign-in (from nil) and a re-assertion of the same identity evict
// nothing.
//
// Clearing the identity (nil) while a token is set is refused, with an error and
// the identity unchanged: the token names the user it belongs to, so it is
// cleared first with SetAuthToken("").
func (c *Client) SetIdentity(identity *string) error {
	var deferred []func()

	c.mu.Lock()

	if identity == nil && c.authToken != "" {
		c.mu.Unlock()

		return fmt.Errorf("lunora: the identity cannot be cleared while a token is set: call SetAuthToken(\"\") first")
	}

	previous := c.identity
	c.identity = identity

	if previous != nil && (identity == nil || *identity != *previous) {
		c.evictSessionLocked(&deferred)
	}

	c.mu.Unlock()

	runDeferred(deferred)

	return nil
}

// AuthToken returns the bearer token every RPC carries; "" means none.
func (c *Client) AuthToken() string {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.authToken
}

// SetAuthToken replaces the bearer token; the next request picks it up.
// Accessors rather than an exported field for the same reason as SetIdentity.
//
// A token names the user it belongs to, so a non-empty token is refused, with an
// error and the token unchanged, while no identity is set: call SetIdentity
// first. Clearing the token with "" is always allowed. A token change under the
// same identity is a refresh, not a change of user, so it evicts nothing. It
// never flushes: the app that sets a token calls FlushOfflineQueue, as it does
// on every reconnect.
func (c *Client) SetAuthToken(token string) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	if token != "" && c.identity == nil {
		return fmt.Errorf("lunora: a token needs its identity: call SetIdentity with the user id the token belongs to before SetAuthToken")
	}

	c.authToken = token

	return nil
}

// SessionToken returns the WS session credential connect carries; "" means none.
func (c *Client) SessionToken() string {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.sessionToken
}

// SetSessionToken replaces the WS session credential (connect.token). It is sent
// in the connect frame of each socket opened after this call, never in the URL,
// and it is not the RPC bearer: SetAuthToken does not change it. A new value starts
// a new credential generation, so a refusal of the old one notifies OnTokenExpired
// listeners again. Setting the value already held changes nothing.
func (c *Client) SetSessionToken(token string) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if token != c.sessionToken {
		c.sessionToken = token
		c.credentialGeneration++
	}
}

// identityFingerprintLocked is who a write queued now belongs to: the identity
// when set, else SignedOut. A token is never the identity: it is refused without
// one (see SetAuthToken). Call with mu held.
func (c *Client) identityFingerprintLocked() Identity {
	if c.identity != nil {
		return IdentityOf(*c.identity)
	}

	return SignedOut()
}

// evictSessionLocked drops every resume cursor and shape row; call with mu
// held. The callbacks are appended to deferred for the caller to run once it
// has released the lock.
func (c *Client) evictSessionLocked(deferred *[]func()) {
	for _, entry := range c.subscriptions {
		entry.cursor = nil
		entry.epoch = nil
		// A freeze belongs to the previous identity, as its cached base does.
		entry.poisoned = false
		entry.discardRun()
		entry.state.ServerBase = nil
		entry.state.ServerCursor = nil
		entry.hasValue = false
		// The previous identity's pending layers go too: a constant override built from its rows would otherwise
		// fold onto the blank and keep displaying them. A handle whose layer is gone settles as a no-op.
		entry.state.Layers = nil
		NotifySubscription(&entry.state, nil, deferred)
	}

	for _, shape := range c.shapes {
		shape.rows = map[string]any{}
		shape.order = nil
		shape.checkpoint = nil
		shape.checkpointSig = nil
		shape.epoch = nil

		if onRows := shape.onRows; onRows != nil {
			*deferred = append(*deferred, func() { onRows([]any{}) })
		}
	}
}

// AttachSocket opens the subscription channel on a freshly opened socket. It sends
// `connect` first (clientID, context when non-nil, and the session credential when
// one is set), then `whisper_subscribe` for every joined topic, and only then makes
// send the channel later frames go out on. Call it before ResendSubscriptions,
// which sends the subscriptions after connect.
//
// The connect write and the rejoins run under mu, so a Subscribe or Whisper on
// another goroutine cannot write ahead of connect. That holds the lock across the
// sender, which is safe because a FrameSender is a socket write and never calls
// back into the client. A failed write leaves the client offline (Online reports
// false), and the caller should drop the socket.
//
// A successful attach also latches "has connected at least once", which is what
// the write queue gates on: a write made before the FIRST connect fails fast by
// default, so a misconfigured endpoint surfaces on the first write instead of
// silently filling a queue that will never flush.
//
// It returns the handler for the frames this socket reads. Feed it every one: once
// the socket is detached or replaced it ignores them, so a read loop still draining
// the old socket cannot apply a stale frame to a subscription the next socket has
// re-sent.
func (c *Client) AttachSocket(send FrameSender, context map[string]any) FrameHandler {
	c.mu.Lock()
	defer c.mu.Unlock()

	// A new socket replaces the previous one; until this attach succeeds, nothing
	// is attached, and no credential generation belongs to the socket yet, so a close of a
	// socket whose connect failed is never a refusal of the current credential.
	c.send = nil
	c.socketGeneration = -1
	c.attachGeneration++
	c.retries.clear()
	c.clearResubscribesLocked()
	// A run held on the previous socket never finishes on this one.
	c.discardRunsLocked()
	// The rejoins below hear this socket's own verdicts.
	clear(c.whisperRefusals)

	generation := c.attachGeneration
	handle := func(raw []byte) (string, error) { return c.handleFrame(raw, generation, true) }

	if send(BuildConnectFrame(c.clientID, context, c.sessionToken, PageDeltaCapability)) != nil {
		return handle
	}

	topics := make([]string, 0, len(c.whispers))
	for topic := range c.whispers {
		topics = append(topics, topic)
	}

	sort.Slice(topics, func(left, right int) bool { return c.whisperOrder[topics[left]] < c.whisperOrder[topics[right]] })

	for _, topic := range topics {
		if send(BuildWhisperSubscribeFrame(topic)) != nil {
			return handle
		}
	}

	c.send = send
	c.socketGeneration = c.credentialGeneration
	c.wasEverConnected = true
	c.unjoined = nil

	return handle
}

// DetachSocket forgets the sender, so subsequent writes queue rather than fail, and
// classifies the close that ended the socket. closeCode 0 means no close frame.
//
//   - 4001 is token expiry: OnTokenExpired listeners are notified.
//   - 4003 is a refused session credential, unless its reason is exactly
//     "connect deadline" (a socket that never sent connect, which refuses no
//     credential). It notifies only when the socket opened under the credential in
//     force, and only once per credential generation. A socket that opened under an
//     earlier generation refused a credential no longer in use, so it is silent.
//   - Anything else notifies nothing.
func (c *Client) DetachSocket(closeCode int, reason string) {
	c.mu.Lock()
	c.send = nil
	c.attachGeneration++
	c.retries.clear()
	c.clearResubscribesLocked()
	c.discardRunsLocked()
	clear(c.whisperRefusals)

	expired := closeCode == 4001

	current := c.socketGeneration == c.credentialGeneration
	notified := c.refusalNotified && c.refusedGeneration == c.socketGeneration

	if closeCode == 4003 && reason != "connect deadline" && current && !notified {
		c.refusalNotified = true
		c.refusedGeneration = c.socketGeneration
		expired = true
	}

	c.mu.Unlock()

	if expired {
		c.notifyTokenExpired()
	}
}

// OnTokenExpired registers a listener for the token-expiry signals: a 4001 close, a
// TOKEN_EXPIRED error frame, and a refused session credential (once per credential).
// The listener is expected to refresh the credential, and to call SetSessionToken
// with the result. It returns the func that unregisters it.
func (c *Client) OnTokenExpired(listener func()) func() {
	c.mu.Lock()
	index := len(c.tokenExpiredListeners)
	c.tokenExpiredListeners = append(c.tokenExpiredListeners, listener)
	c.mu.Unlock()

	return func() {
		c.mu.Lock()
		defer c.mu.Unlock()

		if index < len(c.tokenExpiredListeners) {
			c.tokenExpiredListeners[index] = nil
		}
	}
}

// notifyTokenExpired runs the OnTokenExpired listeners outside mu, so a listener
// that calls SetSessionToken does not deadlock.
func (c *Client) notifyTokenExpired() {
	c.mu.Lock()
	listeners := make([]func(), 0, len(c.tokenExpiredListeners))

	for _, listener := range c.tokenExpiredListeners {
		if listener != nil {
			listeners = append(listeners, listener)
		}
	}

	c.mu.Unlock()

	for _, listener := range listeners {
		notifyTokenExpiredListener(listener)
	}
}

// notifyTokenExpiredListener isolates one listener's panic. A listener must not stop
// a socket close or a frame from being handled, nor the next listener from being told.
func notifyTokenExpiredListener(listener func()) {
	defer func() { _ = recover() }()

	listener()
}

// WhisperSubscribe listens on topic. The first listener on a topic sends
// whisper_subscribe when a socket is attached, and AttachSocket rejoins every joined
// topic on each open. The returned Unsubscribe removes this listener; removing the
// last one sends whisper_unsubscribe (when attached) and forgets the topic.
//
// A denied join is silent. onError, which may be nil, receives the refusals the
// shard does report: NOT_IMPLEMENTED for a topic its delivery mode cannot serve,
// and TOO_MANY_WHISPER_TOPICS when the socket has used its 256 whisper
// authorizations (one per distinct topic joined and per distinct non-room topic
// sent to, since a room send is authorized on each message and takes none; a
// reconnect resets them), which every joined topic receives. A listener that
// joins a topic after this socket's NOT_IMPLEMENTED refusal of it is handed that
// refusal too; TOO_MANY_WHISPER_TOPICS reaches only the listeners registered
// when it arrives.
func (c *Client) WhisperSubscribe(topic string, listener WhisperHandler, onError ErrorHandler) Unsubscribe {
	id, refusal, refused := func() (int, SubscriptionError, bool) {
		c.mu.Lock()
		defer c.mu.Unlock()

		if c.whispers == nil {
			// A literal-constructed Client has a nil map, as Subscribe allows for.
			c.whispers = map[string][]whisperListener{}
		}

		if c.liveWhisperIDs == nil {
			c.liveWhisperIDs = map[int]struct{}{}
		}

		c.nextWhisperID++
		id := c.nextWhisperID

		if _, present := c.whispers[topic]; !present {
			if c.whisperOrder == nil {
				c.whisperOrder = map[string]int{}
			}

			c.whisperJoins++
			c.whisperOrder[topic] = c.whisperJoins
		}

		joining := len(c.whispers[topic]) == 0 || c.unjoined[topic]
		c.whispers[topic] = append(c.whispers[topic], whisperListener{id: id, handle: listener, onError: onError})
		c.liveWhisperIDs[id] = struct{}{}

		// The join is written under the lock, in the order the listener state changes, so a leave
		// cannot overtake it. A join that fails is retried by the next listener on the topic.
		if joining && c.send != nil {
			if c.send(BuildWhisperSubscribeFrame(topic)) != nil {
				c.markUnjoined(topic)
			} else {
				delete(c.unjoined, topic)
				// The shard answers this join itself.
				delete(c.whisperRefusals, topic)
			}
		}

		kept, refused := c.whisperRefusals[topic]

		return id, kept.err, refused && kept.generation == c.attachGeneration
	}()

	// Outside the mutex, as every whisper onError runs.
	if refused && onError != nil {
		notifyWhisperRefused(onError, refusal)
	}

	return func() {
		// A refusal callback another goroutine started before the listener was removed runs to its end
		// before this returns, unless this leave is made inside one of this client's refusal callbacks:
		// a callback of its own listener is up its own stack, and returns only after this leave does.
		if running := c.leaveWhisper(topic, id); running != nil && !c.insideRefusalCallback() {
			if c.whisperLeaveAwaitingRefusal != nil {
				c.whisperLeaveAwaitingRefusal()
			}

			<-running
		}
	}
}

// leaveWhisper removes listener id from topic, sending whisper_unsubscribe for the topic's last
// listener. It returns the channel closed once the refusal callbacks running for the listener have
// returned, or nil when none is running.
func (c *Client) leaveWhisper(topic string, id int) chan struct{} {
	c.mu.Lock()
	defer c.mu.Unlock()

	var running chan struct{}
	if run := c.refusalsRunning[id]; run != nil {
		running = run.done
	}
	remaining := make([]whisperListener, 0, len(c.whispers[topic]))

	for _, entry := range c.whispers[topic] {
		if entry.id != id {
			remaining = append(remaining, entry)
		}
	}

	if len(remaining) == len(c.whispers[topic]) {
		return running
	}

	delete(c.liveWhisperIDs, id)

	if len(remaining) > 0 {
		c.whispers[topic] = remaining

		return running
	}

	delete(c.whispers, topic)
	delete(c.whisperOrder, topic)
	delete(c.unjoined, topic)
	delete(c.whisperRefusals, topic)

	if c.send != nil {
		_ = c.send(BuildWhisperUnsubscribeFrame(topic))
	}

	return running
}

// markUnjoined records that a topic's join was not written, so the next listener on it sends the join
// again. Caller holds c.mu.
func (c *Client) markUnjoined(topic string) {
	if c.unjoined == nil {
		c.unjoined = map[string]bool{}
	}

	c.unjoined[topic] = true
}

// Whisper relays data to the other members of topic. It is not queued: it reports
// false when no socket is attached, when data will not encode, or when the write
// fails, and nothing is sent in those cases.
func (c *Client) Whisper(topic string, data any) bool {
	frame, err := BuildWhisperFrame(topic, data)
	if err != nil {
		return false
	}

	// The write is under the lock, so a detach or a replacing attach cannot land between the sender
	// check and the write: the frame goes to the socket that is attached, or to none.
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.send == nil {
		return false
	}

	return c.send(frame) == nil
}

// Room is a joined room. See ConnectRoom.
type Room struct {
	client *Client
	topic  string
	leave  Unsubscribe
	closed atomic.Bool
}

// ConnectRoom joins the room topic "room:" + name and delivers its messages to
// listener. A room join is never acknowledged, so Send may be called straight away.
// onError is WhisperSubscribe's.
func (c *Client) ConnectRoom(name string, listener WhisperHandler, onError ErrorHandler) *Room {
	topic := "room:" + name

	return &Room{client: c, topic: topic, leave: c.WhisperSubscribe(topic, listener, onError)}
}

// Send relays message to the room's other members. See Whisper. It reports false, and writes
// nothing, once the room is closed, even while another listener keeps the topic joined.
func (r *Room) Send(message any) bool {
	if r.closed.Load() {
		return false
	}

	return r.client.Whisper(r.topic, message)
}

// Close leaves the room. It is idempotent.
func (r *Room) Close() {
	r.closed.Store(true)
	r.leave()
}

// Online reports whether a socket is currently attached.
func (c *Client) Online() bool {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.send != nil
}

// Close rejects every queued write so no caller waits on a dead client, and ends
// every open [Client.Watch]. Durable storage is untouched: the next session
// restores those writes.
func (c *Client) Close() {
	c.mu.Lock()
	c.closed = true
	c.send = nil
	c.attachGeneration++
	c.retries.clear()
	c.clearResubscribesLocked()
	discarded := c.offline.Clear()

	streams := make([]func(), 0, len(c.streams))
	for _, end := range c.streams {
		streams = append(streams, end)
	}
	c.mu.Unlock()

	// Settled outside the lock: a rejection rolls optimistic layers back, and a
	// stream's teardown unsubscribes — both re-acquire it.
	c.reportDiscarded(discarded)

	for _, end := range streams {
		end()
	}
}

// argsOrEmpty normalises a nil argument record to the empty object the wire
// codec and the stable key both expect.
func argsOrEmpty(args any) any {
	if args == nil {
		return map[string]any{}
	}

	return args
}

// BuildRPCBody assembles the POST /_lunora/rpc body. shardKey is omitted when
// empty, which routes to the default shard.
func BuildRPCBody(functionPath string, args any, shardKey string) (map[string]any, error) {
	if args == nil {
		args = map[string]any{}
	}

	encoded, err := EncodeWire(args)
	if err != nil {
		return nil, err
	}

	body := map[string]any{"args": encoded, "functionPath": functionPath}
	if shardKey != "" {
		body["shardKey"] = shardKey
	}

	return body, nil
}

// ParseRPCResponse returns the decoded result, or an APIError built from the
// response.
//
// status is required, not decorative: protocol/README.md §4.2 says a non-2xx
// whose body carries no `error` envelope surfaces as an INTERNAL transport
// error. Without it a 502 with body `{"message":"bad gateway"}` would decode to
// a nil result and a nil error — a caller would believe its mutation committed.
func ParseRPCResponse(status int, raw []byte) (any, error) {
	value, _, err := ParseRPCEnvelope(status, raw)

	return value, err
}

// ParseRPCEnvelope is ParseRPCResponse plus the echoed commitCursor — the CDC
// cursor the write committed at.
//
// The cursor is what gates an optimistic overlay's removal, so it has to survive
// the parse rather than be discarded with the rest of the envelope. It is nil for
// a read, and for a write against a shard with CDC off — the degraded case the
// optimistic engine falls back to one-shot behaviour for.
func ParseRPCEnvelope(status int, raw []byte) (any, *int64, error) {
	// Parsed into `any`, not a map: `null`, `[]`, `"ok"` and `7` are JSON no
	// map holds, and each must surface as this package's APIError rather than a
	// raw encoding/json error — or, for `null`, a nil result that reads as
	// success.
	var parsed any

	// A syntax error leaves parsed nil (encoding/json validates before it
	// assigns), which the assertion below reads as "no object".
	_ = json.Unmarshal(raw, &parsed)

	body, isObject := parsed.(map[string]any)
	if !isObject {
		return nil, nil, envelopelessError(status, "an unreadable body")
	}

	if envelope, ok := body["error"].(map[string]any); ok {
		code, _ := envelope["code"].(string)
		message, _ := envelope["message"].(string)

		if code == "" {
			code = "INTERNAL"
		}

		if message == "" {
			message = "request failed"
		}

		data, hint, why, docsURL := errorDetail(envelope)

		// Classified by its code alone, whatever the status: a coded 5xx is the
		// server's verdict, on this path and the batch path alike. Only the codes
		// isTransient names re-queue a replay.
		return nil, nil, APIError{Code: code, Data: data, Message: message, Hint: hint, Why: why, DocsURL: docsURL}
	}

	if status < 200 || status > 299 {
		return nil, nil, envelopelessError(status, "no error envelope")
	}

	commitCursor := asCursor(body["commitCursor"])

	result, err := DecodeWire(body["result"])
	if err != nil {
		// The call succeeded — a write COMMITTED — and only its result is
		// unreadable. Coded so a replay can tell it from a transport failure and
		// settle the write rather than re-send it forever; the cursor rides along
		// so its overlay still confirms.
		return nil, commitCursor, APIError{Code: CodeWireDecodeFailed, Message: "result could not be decoded: " + err.Error(), resultUndecodable: true}
	}

	return result, commitCursor, nil
}

// CodeWireDecodeFailed marks a successful reply whose `result` does not decode.
// A write carrying it has committed: a replay settles it committed, with this
// error on its settled event, and never re-sends it.
const CodeWireDecodeFailed = "WIRE_DECODE_FAILED"

// envelopelessError classifies a reply carrying no readable error envelope by
// its HTTP status (protocol/README.md §4.2/§4.3). Nothing in it came from a
// Lunora function — an edge error page, a WAF block, a proxy — so it is
// transport, and transient, with one exception: a 413 refused the request body
// for its size, which re-sending it unchanged can never fix. That is
// PAYLOAD_TOO_LARGE, the verdict the worker's own coded 413 carries.
func envelopelessError(status int, what string) APIError {
	if status == 413 {
		return APIError{Code: CodePayloadTooLarge, Message: "HTTP 413 with " + what}
	}

	return APIError{Code: "INTERNAL", Message: fmt.Sprintf("HTTP %d with %s", status, what), Transient: true}
}

// asCursor narrows a JSON number to the int64 cursors are compared as.
//
// encoding/json decodes every number into float64, so a cursor read straight out
// of the map cannot be ordered against another without this. A non-numeric (or
// absent) value is nil, which every cursor comparison treats as "no cursor".
func asCursor(value any) *int64 {
	switch typed := value.(type) {
	case float64:
		cursor := int64(typed)

		return &cursor
	case int64:
		return &typed
	case int:
		cursor := int64(typed)

		return &cursor
	case json.Number:
		cursor, err := typed.Int64()
		if err != nil {
			return nil
		}

		return &cursor
	default:
		return nil
	}
}

// Query invokes a query.
func (c *Client) Query(functionPath string, args any, shardKey string) (any, error) {
	return c.rpc(functionPath, args, shardKey, "")
}

// Mutation invokes a mutation. mutationID, when non-empty, is the idempotency
// key the server de-duplicates a replayed write by.
func (c *Client) Mutation(functionPath string, args any, shardKey string, mutationID string) (any, error) {
	return c.rpc(functionPath, args, shardKey, mutationID)
}

// Action invokes an action.
//
// Same envelope as a mutation, but never an idempotency key: an action performs
// external side effects and is not replayed against the shard, so claiming
// mutation-style de-duplication for it would be a lie.
func (c *Client) Action(functionPath string, args any, shardKey string) (any, error) {
	return c.rpc(functionPath, args, shardKey, "")
}

func (c *Client) rpc(functionPath string, args any, shardKey string, mutationID string) (any, error) {
	value, _, err := c.rpcFull(functionPath, args, shardKey, mutationID, "", c.AuthToken())

	return value, err
}

// rpcFull performs one round-trip and returns the echoed commit cursor with the
// result. clientID overrides Client.ClientID, so a replayed write namespaces
// server-side under the id that ISSUED it rather than whatever this session has.
// token is the bearer to send ("" for none): a replay passes the token its
// identity gate judged the pass against, so a token swapped mid-flush cannot
// carry the rest of it.
func (c *Client) rpcFull(functionPath string, args any, shardKey string, mutationID string, clientID string, token string) (any, *int64, error) {
	if c.Post == nil {
		return nil, nil, fmt.Errorf("lunora: no HTTPPoster configured")
	}

	body, err := BuildRPCBody(functionPath, args, shardKey)
	if err != nil {
		return nil, nil, err
	}

	payload, err := json.Marshal(body)
	if err != nil {
		return nil, nil, err
	}

	headers := map[string]string{"content-type": "application/json"}
	if token != "" {
		headers["authorization"] = "Bearer " + token
	}

	if mutationID != "" {
		headers["x-lunora-mutation-id"] = mutationID

		// Rides WITH the idempotency key, never alone. An anonymous caller has no
		// server-minted user id, so the shard namespaces its de-duplication rows
		// by this client id instead; without one every anonymous client shares a
		// single key space and a colliding mutation id suppresses another
		// client's write.
		if clientID == "" {
			clientID = c.ClientID()
		}

		if clientID != "" {
			headers["x-lunora-client-id"] = clientID
		}
	}

	status, raw, err := c.Post(joinURL(c.BaseURL, RPCPath), headers, payload)
	if err != nil {
		return nil, nil, err
	}

	return ParseRPCEnvelope(status, raw)
}

// rpcBatch posts one /_lunora/rpc-batch chunk and returns the HTTP status with
// the body, which is nil when it is not a JSON object.
//
// No x-lunora-mutation-id on the request: a batch is ONE transport hop carrying
// independent calls, so each entry carries its own idempotency key and client id
// in the body. A single outer header would name one write and de-duplicate the
// whole chunk against it. token as for rpcFull.
func (c *Client) rpcBatch(calls []map[string]any, token string) (int, map[string]any, error) {
	if c.Post == nil {
		return 0, nil, fmt.Errorf("lunora: no HTTPPoster configured")
	}

	payload, err := json.Marshal(map[string]any{"calls": calls})
	if err != nil {
		return 0, nil, err
	}

	headers := map[string]string{"content-type": "application/json"}
	if token != "" {
		headers["authorization"] = "Bearer " + token
	}

	status, raw, err := c.Post(joinURL(c.BaseURL, RPCBatchPath), headers, payload)
	if err != nil {
		return 0, nil, err
	}

	var parsed any

	// A body that is not a JSON object (an edge's HTML page, say) is left to
	// the caller to classify by status, exactly as ParseRPCEnvelope does.
	_ = json.Unmarshal(raw, &parsed)
	body, _ := parsed.(map[string]any)

	return status, body, nil
}

// Call invokes functionPath and decodes the result into T.
//
// A free function rather than a method because Go methods cannot take type
// parameters — this is what lets a generated method declare a concrete return
// type while the decode stays generic.
func Call[T any](c *Client, verb Verb, functionPath string, args any, shardKey string) (T, error) {
	var zero T

	var (
		result any
		err    error
	)

	switch verb {
	case VerbQuery:
		result, err = c.Query(functionPath, args, shardKey)
	case VerbAction:
		result, err = c.Action(functionPath, args, shardKey)
	case VerbMutation:
		result, err = c.Mutation(functionPath, args, shardKey, "")
	default:
		// Not a silent fallthrough to the write path: an unrecognised verb means
		// the generator and this runtime disagree, and guessing would send a
		// read as a write.
		return zero, fmt.Errorf("lunora: unknown verb %q", verb)
	}

	if err != nil {
		return zero, err
	}

	// An untyped call (T is `any`) takes the decoded tree as-is. Re-marshalling
	// it would flatten every tagged value into a plain object — a bigint result
	// came back as {"Value":5} rather than a BigInt.
	if typed, ok := result.(T); ok {
		return typed, nil
	}

	// Re-marshal through JSON so the decoded wire tree lands in T's fields.
	// The generated models are plain structs with json tags, so this is the
	// same path a hand-written client would take.
	raw, err := json.Marshal(result)
	if err != nil {
		return zero, err
	}

	var typed T

	if err := json.Unmarshal(raw, &typed); err != nil {
		return zero, err
	}

	return typed, nil
}

// BuildConnectFrame is the one-shot frame sent first on every socket open.
// token is the session credential; it rides here and never in the socket URL,
// and is omitted when empty. caps announces optional server behaviours; the port
// announces only what it handles (pageDelta, never refreshBatch).
func BuildConnectFrame(clientID string, context map[string]any, token string, caps ...string) map[string]any {
	frame := map[string]any{"id": "connect", "type": "connect"}
	if clientID != "" {
		frame["clientId"] = clientID
	}

	if context != nil {
		frame["context"] = context
	}

	if token != "" {
		frame["token"] = token
	}

	if len(caps) > 0 {
		frame["caps"] = caps
	}

	return frame
}

// BuildSubscribeFrame assembles a live-query subscription frame. table defaults
// to functionPath; sinceSeq/sinceEpoch ride along only on a resume.
func BuildSubscribeFrame(id string, functionPath string, args any, table string, sinceSeq any, sinceEpoch any) (map[string]any, error) {
	if args == nil {
		args = map[string]any{}
	}

	encoded, err := EncodeWire(args)
	if err != nil {
		return nil, err
	}

	if table == "" {
		table = functionPath
	}

	query := map[string]any{"args": encoded, "functionPath": functionPath, "table": table}
	if sinceSeq != nil {
		query["sinceSeq"] = sinceSeq
	}

	if sinceEpoch != nil {
		query["sinceEpoch"] = sinceEpoch
	}

	return map[string]any{"id": id, "query": query, "type": "subscribe"}, nil
}

// BuildShapeSubscribeFrame assembles a shape (partial-replication) subscription
// frame. sinceCheckpoint/sinceEpoch/sinceCheckpointSig ride along only on a resume: the server resumes only from a
// checkpoint whose signature (the `checkpointSig` it sent with it, echoed unchanged) verifies, and re-seeds otherwise.
func BuildShapeSubscribeFrame(id string, name string, args any, sinceCheckpoint any, sinceEpoch any, sinceCheckpointSig any) (map[string]any, error) {
	shape := map[string]any{"name": name}

	if args != nil {
		encoded, err := EncodeWire(args)
		if err != nil {
			return nil, err
		}

		shape["args"] = encoded
	}

	frame := map[string]any{"id": id, "shape": shape, "type": "shape_subscribe"}
	if sinceCheckpoint != nil {
		frame["sinceCheckpoint"] = sinceCheckpoint
	}

	if sinceEpoch != nil {
		frame["sinceEpoch"] = sinceEpoch
	}

	if sinceCheckpointSig != nil {
		frame["sinceCheckpointSig"] = sinceCheckpointSig
	}

	return frame, nil
}

// BuildShapeUnsubscribeFrame assembles a shape teardown frame.
func BuildShapeUnsubscribeFrame(id string) map[string]any {
	return map[string]any{"id": id, "type": "shape_unsubscribe"}
}

// BuildUnsubscribeFrame assembles the teardown frame.
func BuildUnsubscribeFrame(id string) map[string]any {
	return map[string]any{"id": id, "type": "unsubscribe"}
}

// BuildWhisperSubscribeFrame joins a whisper topic.
func BuildWhisperSubscribeFrame(topic string) map[string]any {
	return map[string]any{"topic": topic, "type": "whisper_subscribe"}
}

// BuildWhisperUnsubscribeFrame leaves a whisper topic.
func BuildWhisperUnsubscribeFrame(topic string) map[string]any {
	return map[string]any{"topic": topic, "type": "whisper_unsubscribe"}
}

// BuildWhisperFrame relays data to topic. data is wire-encoded, as every value is.
func BuildWhisperFrame(topic string, data any) (map[string]any, error) {
	encoded, err := EncodeWire(data)
	if err != nil {
		return nil, err
	}

	return map[string]any{"data": encoded, "topic": topic, "type": "whisper"}, nil
}

// Subscribe opens a live query. The returned Unsubscribe stops delivery and
// tells the server to drop it.
//
// shardKey does NOT ride the subscribe frame: the protocol selects a shard per
// SOCKET, via the `?shard=` parameter WSURL builds. It is accepted here so the
// generated surface is identical across languages, and is otherwise unused —
// this client holds one socket, so it must already be the shard that socket was
// opened against.
func (c *Client) Subscribe(functionPath string, args any, onData DataHandler, onError ErrorHandler, shardKey string) Unsubscribe {
	c.mu.Lock()

	if c.subscriptions == nil {
		// A literal-constructed Client (&lunora.Client{...}) has a nil map;
		// initialise lazily rather than panicking on first Subscribe.
		c.subscriptions = map[string]*subscription{}
	}

	c.nextID++
	id := fmt.Sprintf("sub_%d", c.nextID)
	// A key that cannot be built (a value outside the wire codec) leaves argsKey
	// empty, which simply means no optimistic write will target this
	// subscription — never a wrong match, since a write's key is built the same
	// way and an unencodable write cannot be sent either.
	argsKey, _ := StableWireKey(argsOrEmpty(args))
	entry := &subscription{
		args:         args,
		argsKey:      argsKey,
		functionPath: functionPath,
		id:           id,
		onData:       onData,
		onError:      onError,
		shardKey:     shardKey,
	}

	if onData != nil {
		entry.state.Callbacks = []func(any){func(value any) { onData(value) }}
	}

	c.subscriptions[id] = entry
	send := c.send
	c.mu.Unlock()

	// Sent outside the lock: the caller's FrameSender does socket I/O, and
	// holding the mutex across it would serialise every subscription behind it.
	if send != nil {
		if frame, err := BuildSubscribeFrame(id, functionPath, args, "", nil, nil); err == nil {
			_ = send(frame)
		}
	}

	return func() {
		c.mu.Lock()
		delete(c.subscriptions, id)
		c.retries.cancel(id)
		sender := c.send
		generation := c.attachGeneration
		// Its frame will never be answered now, so the slot it holds goes to the next one.
		released := c.releaseResubscribeSlotLocked(id)
		c.mu.Unlock()

		if sender != nil {
			_ = sender(BuildUnsubscribeFrame(id))
			// Pumped even after a failed unsubscribe write: the freed slot must not strand the queue.
			if released {
				_, _ = c.pumpResubscribes(sender, generation, time.Time{})
			}
		}
	}
}

// WatchEvent is one item delivered by [Client.Watch]: a value, or the
// subscription error that ended it.
//
// One channel carrying both, rather than a value channel plus an error channel:
// a consumer selecting on two channels can read them out of order, and the whole
// point of a stream is that what arrived first is delivered first.
type WatchEvent struct {
	Value any
	Err   error
}

// Stream opens a live query as a receive channel, for `for event := range …`.
//
// Each call opens its OWN subscription, torn down by the returned [Unsubscribe],
// which also closes the channel. Call it — a `defer` is the usual place — or the
// subscription outlives the loop.
//
// The channel is BUFFERED and its sends BLOCK when it fills. That is deliberate
// backpressure: dropping a value would make a live query silently wrong, and the
// sender is the frame dispatcher, so a consumer that stops reading slows frame
// handling rather than losing data. A consumer that cannot keep up should read
// on its own goroutine.
//
// [Client.Close] ends every open stream too: the channel closes, so a `range`
// over it returns rather than waiting on a client that will never send again.
func (c *Client) Watch(functionPath string, args any, shardKey string) (<-chan WatchEvent, Unsubscribe) {
	events := make(chan WatchEvent, streamBufferSize)
	done := make(chan struct{})

	// sending is held (shared) for the whole of every send and taken exclusively
	// to close `events`, so the close can never land while a frame is mid-send.
	// `done` alone is not enough: select picks at random among ready cases, and
	// once both channels are closed the send case is ready too — a send on a
	// closed channel, panicking in the caller's socket loop (and a data race
	// under -race). `done` is still what unblocks a sender stuck on a full
	// buffer, which is why it closes BEFORE the exclusive lock is taken.
	var (
		sending sync.RWMutex
		closed  bool
	)

	emit := func(event WatchEvent) {
		sending.RLock()
		defer sending.RUnlock()

		if closed {
			return
		}

		select {
		case <-done:
		case events <- event:
		}
	}

	unsubscribe := c.Subscribe(
		functionPath,
		args,
		func(value any) { emit(WatchEvent{Value: value}) },
		func(err SubscriptionError) { emit(WatchEvent{Err: err}) },
		shardKey,
	)

	var (
		once     sync.Once
		streamID int
	)

	end := func() {
		once.Do(func() {
			c.mu.Lock()
			delete(c.streams, streamID)
			c.mu.Unlock()

			unsubscribe()
			close(done)

			sending.Lock()
			closed = true
			close(events)
			sending.Unlock()
		})
	}

	c.mu.Lock()
	if c.streams == nil {
		c.streams = map[int]func(){}
	}

	c.nextStreamID++
	streamID = c.nextStreamID
	c.streams[streamID] = end
	closedClient := c.closed
	c.mu.Unlock()

	// A stream opened on a closed client ends at once rather than never.
	if closedClient {
		end()
	}

	return events, end
}

// streamBufferSize is how many values [Client.Watch] holds before its sends
// block. Big enough that an ordinary consumer never sees backpressure, small
// enough that a stalled one is noticed rather than growing without bound.
const streamBufferSize = 64

// SubscribeShape opens a partially-replicated keyed view. onRows fires once per
// applied poke with the view's full contents, in insertion order.
func (c *Client) SubscribeShape(name string, args any, onRows RowsHandler, onError ErrorHandler) Unsubscribe {
	c.mu.Lock()

	if c.shapes == nil {
		c.shapes = map[string]*shapeSubscription{}
	}

	if c.pokes == nil {
		c.pokes = map[string]*pokeBuffer{}
	}

	c.nextShapeID++
	id := fmt.Sprintf("shape_%d", c.nextShapeID)
	c.shapes[id] = &shapeSubscription{args: args, id: id, name: name, onError: onError, onRows: onRows, rows: map[string]any{}}
	send := c.send
	c.mu.Unlock()

	if send != nil {
		if frame, err := BuildShapeSubscribeFrame(id, name, args, nil, nil, nil); err == nil {
			_ = send(frame)
		}
	}

	return func() {
		c.mu.Lock()
		delete(c.shapes, id)
		c.retries.cancel(id)
		sender := c.send
		c.mu.Unlock()

		if sender != nil {
			_ = sender(BuildShapeUnsubscribeFrame(id))
		}
	}
}

// ResendSubscriptions re-subscribes everything after a reconnect, carrying each
// subscription's resume cursor so the server can skip unchanged results.
//
// Query subscriptions go out at most [ResubscribeConcurrency] at a time, in
// subscribe order, as the reference client sends them: each of the rest is sent
// once HandleFrame sees a frame bearing the id of one already sent, or once
// RetryDueSubscriptions finds one has gone unanswered for [ResubscribeAckTimeout]
// (the deadline is included in [Client.NextSubscriptionRetryAt]). Shape
// subscriptions all go out here.
//
// Args that no longer encode are returned before anything is sent. A failed write
// is returned too, and the queries it left unsent go back to the front of the
// queue, so the next reply or due deadline on a socket that stays open sends them.
func (c *Client) ResendSubscriptions() error {
	c.mu.Lock()

	send := c.send
	if send == nil {
		c.mu.Unlock()

		return nil
	}

	ids := make([]string, 0, len(c.subscriptions))
	for id := range c.subscriptions {
		ids = append(ids, id)
	}

	// Go's map order is random; `sub_N` ids compare by length first, then digits.
	sort.Slice(ids, func(left, right int) bool {
		if len(ids[left]) != len(ids[right]) {
			return len(ids[left]) < len(ids[right])
		}

		return ids[left] < ids[right]
	})

	// Every query frame is built up front, so args that no longer encode are the
	// caller's error here; later in the drain they can only be skipped. Built under
	// the lock: the cursor and epoch are written by the frame goroutine.
	for _, id := range ids {
		entry := c.subscriptions[id]
		if _, err := BuildSubscribeFrame(id, entry.functionPath, entry.args, "", entry.cursor, entry.epoch); err != nil {
			c.mu.Unlock()

			return err
		}
	}

	// Shapes resume too. A resend that walks only the query registry leaves every
	// shape view subscribed to a socket that no longer exists — silently, and for
	// the rest of the process's life, because a shape is only ever fed by pokes the
	// server stops sending. They are not paced, as in the reference client.
	shapeFrames := make([]map[string]any, 0, len(c.shapes))

	for id, shape := range c.shapes {
		frame, err := shape.resubscribeFrame(id)
		if err != nil {
			c.mu.Unlock()

			return err
		}

		shapeFrames = append(shapeFrames, frame)
	}

	c.clearResubscribesLocked()
	c.resubscribeQueue = ids
	generation := c.attachGeneration
	c.mu.Unlock()

	if _, err := c.pumpResubscribes(send, generation, time.Time{}); err != nil {
		return err
	}

	for _, frame := range shapeFrames {
		// A query write above may have replaced the socket, whose own resend sends these.
		c.mu.Lock()
		current := c.attachGeneration == generation
		c.mu.Unlock()

		if !current {
			return nil
		}

		if err := send(frame); err != nil {
			return err
		}
	}

	return nil
}

// resubscribe is a queued re-subscribe built for sending, with the freeze its send lifted.
type resubscribe struct {
	entry       *subscription
	frame       map[string]any
	wasPoisoned bool
}

// clearResubscribesLocked forgets the paced re-subscribe; call with mu held.
func (c *Client) clearResubscribesLocked() {
	c.resubscribeQueue = nil
	clear(c.resubscribeSlots)
}

// releaseResubscribeSlotLocked frees the slot id's re-subscribe holds, and reports
// whether it held one; call with mu held.
func (c *Client) releaseResubscribeSlotLocked(id string) bool {
	if _, held := c.resubscribeSlots[id]; !held {
		return false
	}

	delete(c.resubscribeSlots, id)

	return true
}

// claimResubscribeLocked takes the next queued re-subscribe that fits in a free
// slot, builds its frame and claims the slot; call with mu held.
//
// The frame is BUILT here, at the moment it goes out, not when it was queued: it
// reads the cursor and epoch the frame handler writes, and an identity change can
// clear them while the subscription waits its turn.
func (c *Client) claimResubscribeLocked(now time.Time) (resubscribe, bool) {
	for len(c.resubscribeSlots) < ResubscribeConcurrency && len(c.resubscribeQueue) > 0 {
		id := c.resubscribeQueue[0]
		c.resubscribeQueue = c.resubscribeQueue[1:]

		// Unsubscribed while it waited its turn: nothing to re-send.
		entry := c.subscriptions[id]
		if entry == nil {
			continue
		}

		// Built before any state moves: args the caller mutated into something the
		// wire cannot carry are skipped, rather than stalling the queue behind them.
		frame, err := BuildSubscribeFrame(id, entry.functionPath, entry.args, "", entry.cursor, entry.epoch)
		if err != nil {
			continue
		}

		// The replay from the old cursor re-applies the dropped change, and poisons
		// again if it is still unmergeable. Lifted only as its own frame goes out: a
		// subscription still queued is not replaying yet, so a delta reaching it must
		// not move the cursor past the dropped change.
		wasPoisoned := entry.poisoned
		entry.poisoned = false
		entry.discardRun()

		if c.resubscribeSlots == nil {
			c.resubscribeSlots = map[string]time.Time{}
		}

		c.resubscribeSlots[id] = now.Add(ResubscribeAckTimeout)

		return resubscribe{entry: entry, frame: frame, wasPoisoned: wasPoisoned}, true
	}

	return resubscribe{}, false
}

// pumpResubscribes sends the queued re-subscribes that fit in the free slots on
// the socket of attach generation `generation`, one at a time and outside mu, and
// returns how many it sent. Its slots are dated from the later of notBefore and the
// clock when it starts: a late timer passes the deadline it was armed for, and slots
// dated from that would already be (nearly) expired and pace nothing.
//
// One pump drains a socket's queue at a time. A slot freed while it writes is
// filled by that pump once the write returns, so the queue goes out in subscribe
// order however frames and unsubscribes interleave with it, and a caller that
// finds a pump running returns at once. The generation is checked before every
// claim, so a pump whose socket was replaced mid-drain writes nothing more to it.
//
// A send that fails means the server never saw that replay, so its dropped change
// is still unapplied and a later delta must not advance the cursor past it: its
// freeze comes back, its slot is freed, and it goes back to the front of the queue.
// A replaced socket's resend owns the queue by then, so none of that happens once
// the generation has moved on.
func (c *Client) pumpResubscribes(send FrameSender, generation int, notBefore time.Time) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.attachGeneration != generation || (c.resubscribePumping && c.resubscribePumpGeneration == generation) {
		return 0, nil
	}

	c.resubscribePumping = true
	c.resubscribePumpGeneration = generation
	sent := 0

	// Runs with mu held, and only while this socket is current: a newer generation's
	// pump owns the flag otherwise.
	stop := func() {
		if c.attachGeneration == generation {
			c.resubscribePumping = false
		}
	}

	now := time.Now()
	if notBefore.After(now) {
		now = notBefore
	}

	for {
		item, ok := c.claimResubscribeLocked(now)
		if !ok {
			stop()

			return sent, nil
		}

		c.mu.Unlock()
		err := send(item.frame)
		c.mu.Lock()

		if err != nil {
			if c.attachGeneration == generation {
				if item.wasPoisoned {
					item.entry.poisoned = true
				}

				delete(c.resubscribeSlots, item.entry.id)

				if c.subscriptions[item.entry.id] == item.entry {
					c.resubscribeQueue = append([]string{item.entry.id}, c.resubscribeQueue...)
				}
			}

			stop()

			return sent, err
		}

		sent++

		// The frame went out after mu was released, so an unsubscribe on another
		// goroutine may have reached the socket first; follow it with another, or the
		// server keeps a subscription this client no longer holds.
		if c.subscriptions[item.entry.id] != item.entry {
			c.mu.Unlock()
			err := send(BuildUnsubscribeFrame(item.entry.id))
			c.mu.Lock()

			if err != nil {
				stop()

				return sent, err
			}
		}

		if c.attachGeneration != generation {
			return sent, nil
		}
	}
}

// RetryDueSubscriptions re-subscribes every query (cold) and shape (from its
// checkpoint) whose retry hint has come due at now, and returns how many frames it wrote. Nothing is sent while no socket is
// attached. A failed write stops the batch and is returned, as ResendSubscriptions
// does, so the caller can drop the socket; the retries not yet written stay due. A
// subscription whose args cannot be encoded is skipped and its error returned. The
// caller arms its own timer for [Client.NextSubscriptionRetryAt].
//
// It also frees each slot of ResendSubscriptions' pacing that has gone unanswered
// past its deadline, and sends (and counts) the queued re-subscribes that then
// fit. Those keep their resume cursor.
func (c *Client) RetryDueSubscriptions(now time.Time) (int, error) {
	type retryFrame struct {
		id    string
		frame map[string]any
	}

	// Built under the lock: each cold frame reads the entry the frame handler writes.
	c.mu.Lock()

	if c.send == nil {
		c.mu.Unlock()

		return 0, nil
	}

	send := c.send
	generation := c.attachGeneration
	dueIDs := c.retries.takeDue(now)
	batch := make([]retryFrame, 0, len(dueIDs))

	var buildErr error

	for _, id := range dueIDs {
		entry := c.subscriptions[id]
		if entry == nil {
			// A shape view resumes from its checkpoint, as a reconnect's resend does.
			if shape := c.shapes[id]; shape != nil {
				frame, err := shape.resubscribeFrame(id)
				if err != nil {
					if buildErr == nil {
						buildErr = err
					}

					continue
				}

				batch = append(batch, retryFrame{id: id, frame: frame})
			}

			continue
		}

		frame, err := BuildSubscribeFrame(id, entry.functionPath, entry.args, "", nil, nil)
		if err != nil {
			if buildErr == nil {
				buildErr = err
			}

			continue
		}

		// A retry asks for a fresh snapshot, so it carries no resume cursor.
		entry.cursor = nil
		entry.epoch = nil
		batch = append(batch, retryFrame{id: id, frame: frame})
	}

	c.mu.Unlock()

	sent := 0

	// Sent outside the lock, as Subscribe does: the FrameSender is socket I/O. Each
	// write first checks that the socket the batch captured is still the attached one.
	for index, retry := range batch {
		c.mu.Lock()
		current := c.attachGeneration == generation
		registered := c.subscriptions[retry.id] != nil || c.shapes[retry.id] != nil
		c.mu.Unlock()

		if !current {
			break
		}

		if !registered {
			continue
		}

		if err := send(retry.frame); err != nil {
			c.mu.Lock()

			// Unless the socket has changed since, which cancels every retry, the frames
			// not written stay due; a newer hint for one of them is kept.
			if c.attachGeneration == generation {
				for _, unsent := range batch[index:] {
					if !c.retries.pending(unsent.id) && (c.subscriptions[unsent.id] != nil || c.shapes[unsent.id] != nil) {
						c.retries.arm(unsent.id, now)
					}
				}
			}

			c.mu.Unlock()

			return sent, err
		}

		sent++
	}

	// Pumped only now: a slot claimed before a write above failed would keep its
	// slot and lose its freeze without ever going out. A socket attached while the
	// frames above were written has its own pacing, which this run must neither
	// expire nor drain onto the socket it captured.
	c.mu.Lock()

	current := c.attachGeneration == generation
	if current {
		for id, deadline := range c.resubscribeSlots {
			if !deadline.After(now) {
				delete(c.resubscribeSlots, id)
			}
		}
	}

	c.mu.Unlock()

	if !current {
		return sent, buildErr
	}

	paced, err := c.pumpResubscribes(send, generation, now)
	if err != nil {
		return sent + paced, err
	}

	return sent + paced, buildErr
}

// NextSubscriptionRetryAt reports the earliest pending retry or paced re-subscribe
// deadline, and false when none is pending.
func (c *Client) NextSubscriptionRetryAt() (time.Time, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()

	var earliest time.Time

	found := false

	for _, deadlines := range []map[string]time.Time{c.retries.deadlines, c.resubscribeSlots} {
		for _, deadline := range deadlines {
			if !found || deadline.Before(earliest) {
				earliest = deadline
				found = true
			}
		}
	}

	return earliest, found
}

// retryBook is the one owner of the re-subscribes a retry hint asked for: the deadline of each,
// and how many TOO_MANY_FRAMES refusals in a row were answered by a re-send, which bounds them.
// The two end together (cancel), so no caller clears one and forgets the other. Only a deadline
// that fires keeps its count, because the refusal it re-sends has not been answered yet. A nil
// map reads as empty; the owner's lock guards both.
type retryBook struct {
	deadlines map[string]time.Time
	refusals  map[string]int
}

// cancel drops the deadline and the count of id: it was answered, unsubscribed or is sent anew.
func (b *retryBook) cancel(id string) {
	delete(b.deadlines, id)
	delete(b.refusals, id)
}

// clear drops every deadline and count: the socket changed or the client closed.
func (b *retryBook) clear() {
	clear(b.deadlines)
	clear(b.refusals)
}

// refuse records an error frame for id. Without a hint the server has ended the subscription,
// so an earlier retry is dropped. A TOO_MANY_FRAMES refusal beyond MaxRateLimitRetries in a row is
// left to the error callback and drops any pending retry. armable is false when no sender is
// attached, so a late frame from a detached socket arms nothing.
func (b *retryBook) refuse(id string, delay time.Duration, hasHint, rateLimited, armable bool) {
	if !hasHint {
		b.cancel(id)

		return
	}

	if rateLimited {
		if b.refusals == nil {
			b.refusals = map[string]int{}
		}

		b.refusals[id]++

		if b.refusals[id] > MaxRateLimitRetries {
			delete(b.deadlines, id)

			return
		}
	}

	if armable {
		b.arm(id, time.Now().Add(delay))
	}
}

func (b *retryBook) arm(id string, deadline time.Time) {
	if b.deadlines == nil {
		b.deadlines = map[string]time.Time{}
	}

	b.deadlines[id] = deadline
}

func (b *retryBook) pending(id string) bool {
	_, ok := b.deadlines[id]

	return ok
}

// takeDue removes and returns the ids whose deadline has passed, keeping their counts.
func (b *retryBook) takeDue(now time.Time) []string {
	var ids []string

	for id, deadline := range b.deadlines {
		if !deadline.After(now) {
			ids = append(ids, id)
			delete(b.deadlines, id)
		}
	}

	return ids
}

// retryHint reads an error envelope's retryAfterMs, clamped at MaxRetryAfterMs. It
// reports false for a missing, non-numeric, negative or non-finite value. encoding/json
// decodes every number as float64, so a bool or a string fails the assertion here.
func retryHint(envelope map[string]any) (time.Duration, bool) {
	value, ok := envelope["retryAfterMs"].(float64)
	if !ok || math.IsNaN(value) || math.IsInf(value, 0) || value < 0 {
		return 0, false
	}

	return time.Duration(math.Min(value, MaxRetryAfterMs) * float64(time.Millisecond)), true
}

// HandleFrame applies one server frame, invoking the relevant callbacks. It
// returns the frame's type so a caller (and the conformance suite) can assert
// what happened. Unknown types are ignored, per the protocol's forward-compat rule.
//
// It applies a frame whatever socket it came from. Frames read from a socket go
// through the [FrameHandler] AttachSocket returned for it instead, which ignores
// them once that socket is detached or replaced.
func (c *Client) HandleFrame(raw []byte) (string, error) {
	return c.handleFrame(raw, 0, false)
}

// handleFrame is HandleFrame, ignoring the frame when scoped and the socket of
// attach generation `generation` is no longer the attached one.
func (c *Client) handleFrame(raw []byte, generation int, scoped bool) (string, error) {
	// The keepalive is a bare non-JSON string; the protocol says ignore it.
	if string(raw) == "lunora-ping" || string(raw) == "lunora-pong" {
		return "", nil
	}

	var frame map[string]any

	if err := json.Unmarshal(raw, &frame); err != nil {
		// Non-JSON frames are ignored by the client parser, not fatal.
		return "", nil
	}

	kind, _ := frame["type"].(string)
	id, _ := frame["id"].(string)

	c.mu.Lock()

	// A superseded socket's late frame belongs to subscriptions the next socket has
	// re-sent: applying it would move their cursor, and it would free a slot the new
	// socket's re-subscribe still holds.
	if scoped && c.attachGeneration != generation {
		c.mu.Unlock()

		return "", nil
	}

	entry := c.subscriptions[id]
	shape := c.shapes[id]

	// The server answered this subscription, so a retry an earlier hint scheduled is moot. A
	// `data`, `delta`, `resume` or `settled` cancels it only once applied, below: one that cannot
	// be applied answers nothing, and the retry's snapshot is what unfreezes the subscription.
	if kind == "ack" {
		c.retries.cancel(id)
	}

	// ANY frame bearing a re-sent subscription's id proves the server has taken it off its
	// plate: an `ack`, but equally the `error` that refuses it or a `data` that overtakes its
	// ack. Releasing here rather than per type keeps an unanticipated frame, or a case that
	// returns early, from stalling the drain.
	pacedSend := c.send
	pacedGeneration := c.attachGeneration
	released := c.releaseResubscribeSlotLocked(id)
	c.mu.Unlock()

	// Pumped once this frame is applied, whichever case returns: a write the pump makes can
	// replace the socket, and a frame read before that must not land after the new socket's.
	// Not this frame's error: returning it would end the caller's read loop, and the dead
	// socket's detach starts the next resend anyway.
	if released && pacedSend != nil {
		defer func() { _, _ = c.pumpResubscribes(pacedSend, pacedGeneration, time.Time{}) }()
	}

	switch kind {
	case "ack":
		return kind, nil
	case "data", "delta":
		// A re-sent subscribe can leave two seeds of one subscription in flight, and the
		// older may land last: applied, it would roll the value and the resume cursor back.
		// It answers nothing, so it also leaves a pending retry-hint re-subscribe armed.
		if kind == "data" && entry != nil {
			c.mu.Lock()
			stale := isStaleSeed(entry, frame)
			c.mu.Unlock()

			if stale {
				return kind, nil
			}
		}

		payload, present := frame["data"]
		if !present || payload == nil {
			payload = frame["delta"]
		}

		value, err := DecodeWire(payload)
		if err != nil {
			// A malformed payload belongs on THIS subscription's error callback,
			// not on the socket read loop's stack. Returning it ended the caller's
			// loop — and with it every other subscription on this client — over one
			// bad frame.
			if entry != nil && kind == "delta" {
				// A run that lost a frame cannot complete, and a later frame would commit against
				// a base missing it: drop the run and freeze, as an unmergeable row change does.
				c.mu.Lock()
				frozen := entry.poisoned
				entry.poisoned = true
				entry.discardRun()
				c.mu.Unlock()

				// A frozen subscription ignores delta frames, so the refusal is already reported.
				if !frozen && entry.onError != nil {
					entry.onError(SubscriptionError{Code: CodeWireDecodeFailed, Message: err.Error()})
				}

				return "error", nil
			}

			if entry != nil {
				c.mu.Lock()
				entry.discardRun()
				c.mu.Unlock()
			}

			if entry != nil && entry.onError != nil {
				entry.onError(SubscriptionError{Code: "INVALID_FRAME", Message: err.Error()})
			}

			return "error", nil
		}

		if entry != nil {
			var deferred []func()

			c.mu.Lock()

			// A row-change delta merges into the server base, not into what the user
			// sees: the overlay is re-folded onto the merged base below.
			if kind == "data" {
				entry.poisoned = false
				// A snapshot is authoritative: held frames are not merged onto it.
				entry.discardRun()
			} else if entry.poisoned {
				c.mu.Unlock()

				return kind, nil
			}

			// A run's later frames merge onto the frames before them, not the committed base.
			base := entry.state.ServerBase
			if entry.hasPending {
				base = entry.pending
			}

			merged, publish := resolveDataPayload(kind, base, value)
			if !publish {
				entry.poisoned = true
				entry.discardRun()
				notice := entry.onError
				c.mu.Unlock()

				// Reported once, when the freeze starts: an app that stays silent shows a stale list.
				if notice != nil {
					notice(SubscriptionError{Code: "delta_unmergeable", Message: "row change could not be merged; subscription frozen until a snapshot or resubscribe"})
				}

				return kind, nil
			}

			// A non-final frame of a run is held: no publish, and no cursor, epoch or overlay
			// movement until the run's last frame commits it.
			if kind == "delta" && frame["more"] == true {
				entry.pending = merged
				entry.hasPending = true
				c.mu.Unlock()

				return kind, nil
			}

			entry.discardRun()
			c.retries.cancel(id)
			c.advanceLocked(entry, frame)
			entry.state.ServerBase = merged
			entry.hasValue = true

			// `cursor` is OPTIONAL on a data/delta frame, and one that omits it
			// must LEAVE the tracked cursor where it was. Nulling it strands every
			// pending layer: the tracked cursor is what a later commitCursor is
			// compared against, so the confirm that should have dropped the overlay
			// keeps it and the write renders twice.
			if cursor := asCursor(frame["cursor"]); cursor != nil {
				entry.state.ServerCursor = cursor
			}

			// Drop the overlays this frame has caught up with, then RE-FOLD the
			// rest onto the new authoritative base rather than clobbering them:
			// a still-queued write's predicted value has to survive an unrelated
			// delta on the same query.
			DropConfirmedLayers(&entry.state, entry.state.ServerCursor)
			NotifySubscription(&entry.state, FoldOptimistic(entry.state.ServerBase, entry.state.Layers), &deferred)
			c.mu.Unlock()

			// Handlers run outside the mutex: one that subscribes would otherwise
			// deadlock on the lock it is already inside.
			runDeferred(deferred)
		}

		return kind, nil
	case "resume", "settled":
		if entry != nil {
			var deferred []func()

			c.mu.Lock()

			// The cached value is current as of the cursor it resumed from, so a run cut off
			// before it is void.
			if kind == "resume" {
				entry.discardRun()
			}

			// A settled mid-run is not the run's last frame: its cursor would move the resume
			// position past frames that were never applied, so drop the run and hold the cursor.
			if kind == "settled" && entry.hasPending {
				entry.discardRun()
				entry.poisoned = true
				c.mu.Unlock()

				return kind, nil
			}

			// A poisoned subscription ignores these frames too: their cursor would move
			// the resume position past the dropped row change.
			if entry.poisoned {
				c.mu.Unlock()

				return kind, nil
			}

			c.retries.cancel(id)
			c.advanceLocked(entry, frame)

			// A resume/settled frame advances the cursor without a value change —
			// but a write whose result was byte-identical for this query still
			// committed at or under this cursor, so its overlay is confirmed. Sweep
			// here too, not just on data frames, or a no-visible-change write leaves
			// its prediction on screen until some unrelated write happens to produce
			// a data frame — indefinitely on a quiet query.
			if cursor := asCursor(frame["cursor"]); cursor != nil {
				entry.state.ServerCursor = cursor
			}

			if DropConfirmedLayers(&entry.state, entry.state.ServerCursor) {
				NotifySubscription(&entry.state, FoldOptimistic(entry.state.ServerBase, entry.state.Layers), &deferred)
			}

			c.mu.Unlock()

			runDeferred(deferred)
		}

		return kind, nil
	case "error":
		subscriptionError := SubscriptionError{Message: "subscription error"}

		if envelope, ok := frame["error"].(map[string]any); ok {
			if code, ok := envelope["code"].(string); ok {
				subscriptionError.Code = code
			}

			if message, ok := envelope["message"].(string); ok && message != "" {
				subscriptionError.Message = message
			}

			subscriptionError.Data, subscriptionError.Hint, subscriptionError.Why, subscriptionError.DocsURL = errorDetail(envelope)
		}

		if message, ok := frame["message"].(string); ok && message != "" {
			subscriptionError.Message = message
		}

		// Token expiry is a session signal, not a subscription failure: it notifies
		// whether or not the frame names a subscription, and is not routed to one.
		if subscriptionError.Code == "TOKEN_EXPIRED" {
			c.notifyTokenExpired()

			return kind, nil
		}

		// A hint schedules one re-subscribe of a query (cold) or a shape (from its checkpoint); a
		// hint-less error ends the subscription, so an earlier hint's retry is dropped. A refusal for
		// sending frames too fast is re-sent a bounded number of times in a row, then stays reported.
		envelope, _ := frame["error"].(map[string]any)
		delay, hasHint := retryHint(envelope)

		c.mu.Lock()

		if c.subscriptions[id] != nil || c.shapes[id] != nil {
			// A late frame from a detached or closed socket must not arm a retry no sender can fire.
			c.retries.refuse(id, delay, hasHint, subscriptionError.Code == "TOO_MANY_FRAMES", c.send != nil)
		}

		var whisperRefused []whisperListener

		refusedUnder := c.attachGeneration
		if frame["id"] == nil {
			// pacedGeneration is the attach generation a socket's frame was read under, taken with its
			// first lock; a re-attach since then makes it stale here. HandleFrame's frame is the attached
			// socket's, whichever that is now.
			readUnder := pacedGeneration
			if !scoped {
				readUnder = c.attachGeneration
			}

			whisperRefused = c.whisperRefusedLocked(frame["topic"], subscriptionError, readUnder)
		}

		c.mu.Unlock()

		// BOTH registries: an error frame is addressed by subscription id, and a
		// shape id is one. Looking only in the query registry made every
		// server-side shape failure unreportable.
		if entry != nil && entry.onError != nil {
			entry.onError(subscriptionError)
		}

		if shape != nil && shape.onError != nil {
			shape.onError(subscriptionError)
		}

		c.deliverWhisperRefusal(whisperRefused, subscriptionError, refusedUnder)

		return kind, nil
	case "complete":
		// NON-DESTRUCTIVE, and that is the whole point: deleting the entry takes
		// it out of the map ResendSubscriptions walks, so the query froze for
		// the life of the process across every future reconnect, with nothing
		// reported. Fan a cancellation to the listener and leave the
		// registration in place; the next reconnect resubscribes it.
		if entry != nil && entry.onError != nil {
			entry.onError(SubscriptionError{Code: "SUBSCRIPTION_CANCELLED", Message: "subscription was cancelled by the server"})
		}

		return kind, nil
	case "pokeStart":
		pokeID, _ := frame["pokeId"].(string)

		c.mu.Lock()

		if c.pokes == nil {
			c.pokes = map[string]*pokeBuffer{}
		}

		if _, exists := c.pokes[pokeID]; !exists {
			c.pokeOrder = append(c.pokeOrder, pokeID)
		}

		c.pokes[pokeID] = &pokeBuffer{
			bases:          map[string]any{},
			baseCheckpoint: frame["baseCheckpoint"],
			epoch:          frame["epoch"],
			parts:          map[string][]map[string]any{},
			resets:         map[string]bool{},
			sigs:           map[string]any{},
		}

		// Evict oldest-first at the cap; a poke that old is no longer going to
		// see its pokeEnd.
		for len(c.pokeOrder) > MaxPendingPokes {
			delete(c.pokes, c.pokeOrder[0])
			c.pokeOrder = c.pokeOrder[1:]
		}

		c.mu.Unlock()

		return kind, nil
	case "pokePart":
		c.bufferPokePart(frame)

		return kind, nil
	case "pokeEnd":
		c.applyPoke(frame)

		return kind, nil
	case "whisper":
		// A topic that is not a non-empty string, or data that will not decode, is
		// dropped: a frame that cannot be routed or read reaches no listener.
		topic, _ := frame["topic"].(string)
		if topic == "" {
			return kind, nil
		}

		value, err := DecodeWire(frame["data"])
		if err != nil {
			return kind, nil
		}

		c.mu.Lock()
		listeners := append([]whisperListener(nil), c.whispers[topic]...)
		c.mu.Unlock()

		// Listeners run outside the mutex, for the same reason as data handlers.
		for _, entry := range listeners {
			entry.handle(value)
		}

		return kind, nil
	default:
		return kind, nil
	}
}

// whisperRefusedLocked returns the listeners with an onError that an id-less error frame reaches. Whisper
// frames carry no id. The socket's authorization cap reaches every topic, whether or not the frame names
// one; NOT_IMPLEMENTED reaches the topic it names, and is kept for the listeners that join it later. A frame
// from a socket a newer attach or a detach has replaced reaches nobody and is not kept: the listeners
// registered now belong to the replacement (readUnder is the attach generation the frame was read
// under: the frame is decoded outside c.mu). No other id-less error is a whisper verdict. Caller holds
// c.mu.
func (c *Client) whisperRefusedLocked(topic any, refusal SubscriptionError, readUnder int) []whisperListener {
	if readUnder != c.attachGeneration {
		return nil
	}

	var reached []whisperListener

	add := func(entries []whisperListener) {
		for _, entry := range entries {
			if entry.onError != nil {
				reached = append(reached, entry)
			}
		}
	}

	if refusal.Code == "TOO_MANY_WHISPER_TOPICS" {
		for _, entries := range c.whispers {
			add(entries)
		}
	} else if name, ok := topic.(string); ok && refusal.Code == "NOT_IMPLEMENTED" {
		listeners := c.whispers[name]
		add(listeners)

		if len(listeners) > 0 {
			if c.whisperRefusals == nil {
				c.whisperRefusals = map[string]whisperRefusal{}
			}

			c.whisperRefusals[name] = whisperRefusal{generation: readUnder, err: refusal}
		}
	}

	return reached
}

// deliverWhisperRefusal runs each listener's onError, in order, outside c.mu. generation is the attach
// generation the listeners were selected under: once a newer attach has replaced that socket, its
// replacement rejoins every surviving listener and answers for itself.
func (c *Client) deliverWhisperRefusal(listeners []whisperListener, refusal SubscriptionError, generation int) {
	for _, entry := range listeners {
		c.deliverWhisperRefusalTo(entry, refusal, generation)
	}
}

// deliverWhisperRefusalTo runs entry's onError if it is still registered and its socket has not been
// replaced: an earlier handler, or another goroutine, may have removed it or attached a new socket. From
// the check until onError returns, the listener's leave waits on the run this records, so no leave can
// land in between and return first.
func (c *Client) deliverWhisperRefusalTo(entry whisperListener, refusal SubscriptionError, generation int) {
	self := goroutineID()

	c.mu.Lock()

	if _, listening := c.liveWhisperIDs[entry.id]; !listening || c.attachGeneration != generation {
		c.mu.Unlock()

		return
	}

	if c.refusalsRunning == nil {
		c.refusalsRunning = map[int]*refusalRun{}
	}

	if c.refusalCallbacks == nil {
		c.refusalCallbacks = map[uint64]int{}
	}

	run := c.refusalsRunning[entry.id]
	if run == nil {
		run = &refusalRun{done: make(chan struct{})}
		c.refusalsRunning[entry.id] = run
	}

	run.count++
	c.refusalCallbacks[self]++

	c.mu.Unlock()

	defer func() {
		c.mu.Lock()
		defer c.mu.Unlock()

		if c.refusalCallbacks[self]--; c.refusalCallbacks[self] == 0 {
			delete(c.refusalCallbacks, self)
		}

		if run.count--; run.count == 0 {
			delete(c.refusalsRunning, entry.id)
			close(run.done)
		}
	}()

	if c.whisperRefusalChecked != nil {
		c.whisperRefusalChecked()
	}

	notifyWhisperRefused(entry.onError, refusal)
}

// insideRefusalCallback reports whether the calling goroutine is running one of c's refusal callbacks.
func (c *Client) insideRefusalCallback() bool {
	self := goroutineID()

	c.mu.Lock()
	defer c.mu.Unlock()

	return c.refusalCallbacks[self] > 0
}

// goroutineID returns the calling goroutine's id, read from the "goroutine N [...]" header runtime.Stack
// writes first: Go exposes no goroutine identity, and a leave needs to know whether its own goroutine is
// running one of the client's refusal callbacks, not merely some client's. Ids start at 1.
func goroutineID() uint64 {
	var buffer [64]byte

	header := buffer[:runtime.Stack(buffer[:], false)]
	header = header[len("goroutine "):]

	var id uint64

	for _, digit := range header {
		if digit < '0' || digit > '9' {
			break
		}

		id = id*10 + uint64(digit-'0')
	}

	return id
}

// notifyWhisperRefused isolates one onError's panic. A refusal can reach every joined topic, so one
// handler must not stop the others from hearing it, nor end the socket read loop HandleFrame runs on.
func notifyWhisperRefused(onError ErrorHandler, err SubscriptionError) {
	defer func() { _ = recover() }()

	onError(err)
}

// bufferPokePart stashes one part until its pokeEnd arrives.
func (c *Client) bufferPokePart(frame map[string]any) {
	pokeID, _ := frame["pokeId"].(string)
	shapeID, _ := frame["shapeId"].(string)
	rows, _ := frame["rowsPatch"].([]any)

	operations := make([]map[string]any, 0, len(rows))

	for _, row := range rows {
		if operation, ok := row.(map[string]any); ok {
			operations = append(operations, operation)
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	// A part for an unknown poke is dropped: without its pokeStart there is no
	// atomic batch to join, and guessing would apply a fragment of one.
	if buffer := c.pokes[pokeID]; buffer != nil {
		if _, seen := buffer.parts[shapeID]; !seen {
			buffer.partOrder = append(buffer.partOrder, shapeID)
		}

		buffer.parts[shapeID] = append(buffer.parts[shapeID], operations...)

		if signature, isString := frame["checkpointSig"].(string); isString {
			if buffer.sigs == nil {
				buffer.sigs = map[string]any{}
			}

			buffer.sigs[shapeID] = signature
		}

		base := frame["baseCheckpoint"]
		if base == nil {
			base = buffer.baseCheckpoint
		}

		if base != nil {
			if buffer.bases == nil {
				buffer.bases = map[string]any{}
			}

			buffer.bases[shapeID] = base
		}

		if reset, _ := frame["reset"].(bool); reset {
			if buffer.resets == nil {
				buffer.resets = map[string]bool{}
			}

			buffer.resets[shapeID] = true
		}
	}
}

// forgetPokeOrder drops one id from the eviction order. Called when a buffer
// leaves c.pokes by any route other than eviction, so the order list tracks the
// map rather than growing a stale entry per completed poke. Caller holds c.mu.
func (c *Client) forgetPokeOrder(pokeID string) {
	for index, candidate := range c.pokeOrder {
		if candidate == pokeID {
			c.pokeOrder = append(c.pokeOrder[:index], c.pokeOrder[index+1:]...)

			return
		}
	}
}

// applyPoke applies a whole poke in one step and fires each touched shape's
// callback with the resulting view.
func (c *Client) applyPoke(frame map[string]any) {
	pokeID, _ := frame["pokeId"].(string)

	c.mu.Lock()
	buffer := c.pokes[pokeID]
	delete(c.pokes, pokeID)
	c.forgetPokeOrder(pokeID)

	if buffer == nil {
		c.mu.Unlock()

		return
	}

	type delivery struct {
		handler RowsHandler
		rows    []any
		onError ErrorHandler
		err     SubscriptionError
	}

	deliveries := make([]delivery, 0, len(buffer.parts))

	var reseeds []*shapeSubscription

	for _, shapeID := range buffer.partOrder {
		operations := buffer.parts[shapeID]
		shape := c.shapes[shapeID]
		if shape == nil {
			continue
		}

		// Every row is decoded BEFORE the view is touched: a poke applies whole
		// or not at all. Clearing for a reset and then failing on a row left the
		// view half-applied (or empty), and skipping the row while advancing the
		// checkpoint past it meant no resume would ever send it again. A refused
		// poke leaves the view, checkpoint and epoch as they were and reports on
		// the shape's error callback; other shapes in the same poke still apply.
		decoded, err := decodePokeRows(operations)
		if err != nil {
			if shape.onError != nil {
				deliveries = append(deliveries, delivery{onError: shape.onError, err: SubscriptionError{Code: CodeWireDecodeFailed, Message: err.Error()}})
			}

			continue
		}

		// A forked epoch (the changelog timeline was reset) or a base that is not
		// the checkpoint this view is at (a poke went missing — or was refused
		// above) means the ops are a diff against a view we do not hold. Splicing
		// them on would corrupt it, so drop the view, clear its resume point, tell
		// its callback, skip the ops and re-subscribe cold so the server re-seeds.
		// A reset part is exempt: it carries the whole membership anyway.
		base, based := buffer.bases[shapeID]
		epochForked := buffer.epoch != nil && shape.epoch != nil && !reflect.DeepEqual(buffer.epoch, shape.epoch)
		baseDiverged := based && shape.checkpoint != nil && !reflect.DeepEqual(base, shape.checkpoint)

		if !buffer.resets[shapeID] && (epochForked || baseDiverged) {
			shape.rows = map[string]any{}
			shape.order = nil
			shape.checkpoint = nil
			shape.checkpointSig = nil
			shape.epoch = nil
			reseeds = append(reseeds, shape)

			if shape.onRows != nil {
				deliveries = append(deliveries, delivery{handler: shape.onRows, rows: []any{}})
			}

			continue
		}

		// A `reset` part carries the shape's COMPLETE membership, so it is
		// authoritative on its own: drop whatever we hold, then apply it. Splicing
		// it onto the view instead keeps every row that left the shape while we
		// were disconnected — a (re)seed is inserts-only, so nothing ever removes
		// them and they render for the life of the client. The flag is the only
		// signal: `baseCheckpoint` is absent on most live poke paths, and a
		// retention re-seed arrives with the epoch unchanged.
		if buffer.resets[shapeID] {
			shape.rows = map[string]any{}
			shape.order = nil
		}

		// Deleted slots are counted per key and dropped in one pass after the ops: removing each
		// from the order slice as it goes would scan the slice per delete. A key set again after
		// its delete is appended, so its stale slots always come before the live one.
		var stale map[string]int

		for index, operation := range operations {
			key, _ := operation["key"].(string)
			op, _ := operation["op"].(string)

			if op == "delete" {
				if _, present := shape.rows[key]; present {
					delete(shape.rows, key)

					if stale == nil {
						stale = map[string]int{}
					}

					stale[key]++
				}

				continue
			}

			value, present := decoded[index]
			if !present {
				// A value-less upsert is membership-only; it must not blank an
				// existing row.
				continue
			}

			if _, existing := shape.rows[key]; !existing {
				shape.order = append(shape.order, key)
			}

			shape.rows[key] = value
		}

		shape.order = dropStale(shape.order, stale)

		if checkpoint, ok := frame["checkpoint"]; ok {
			shape.checkpoint = checkpoint
			// The signature vouches for this checkpoint alone: a poke that carries none leaves nothing to echo.
			shape.checkpointSig = buffer.sigs[shapeID]
		}

		if epoch, ok := frame["epoch"]; ok {
			shape.epoch = epoch
		}

		rows := make([]any, 0, len(shape.order))
		for _, key := range shape.order {
			rows = append(rows, shape.rows[key])
		}

		if shape.onRows != nil {
			deliveries = append(deliveries, delivery{handler: shape.onRows, rows: rows})
		}
	}

	send := c.send
	c.mu.Unlock()

	// Callbacks run outside the lock: a handler that subscribes or unsubscribes
	// would otherwise deadlock on the mutex it is already inside.
	for _, item := range deliveries {
		if item.onError != nil {
			item.onError(item.err)

			continue
		}

		item.handler(item.rows)
	}

	// The cold re-subscribe for every view dropped above (id, name and args
	// never change after SubscribeShape, so reading them unlocked is safe).
	if send != nil {
		for _, shape := range reseeds {
			if frame, err := BuildShapeSubscribeFrame(shape.id, shape.name, shape.args, nil, nil, nil); err == nil {
				_ = send(frame)
			}
		}
	}
}

// decodePokeRows decodes the value of every upsert in one shape's buffered
// operations, keyed by operation index. A value-less (or null) upsert has no
// entry: it is membership-only.
func decodePokeRows(operations []map[string]any) (map[int]any, error) {
	decoded := make(map[int]any, len(operations))

	for index, operation := range operations {
		if op, _ := operation["op"].(string); op == "delete" {
			continue
		}

		value, present := operation["value"]
		if !present || value == nil {
			continue
		}

		row, err := DecodeWire(value)
		if err != nil {
			return nil, err
		}

		decoded[index] = row
	}

	return decoded, nil
}

// dropStale drops the first stale[key] slots of each key from keys in one pass, keeping the order of
// the rest.
func dropStale(keys []string, stale map[string]int) []string {
	if len(stale) == 0 {
		return keys
	}

	kept := keys[:0]

	for _, key := range keys {
		if count := stale[key]; count > 0 {
			stale[key] = count - 1

			continue
		}

		kept = append(kept, key)
	}

	return kept
}

// discardRun drops a held delta run; call with mu held.
func (s *subscription) discardRun() {
	s.pending = nil
	s.hasPending = false
}

// discardRunsLocked drops every held run, for a socket that ended or never opened; call
// with mu held.
func (c *Client) discardRunsLocked() {
	for _, entry := range c.subscriptions {
		entry.discardRun()
	}
}

// isStaleSeed reports whether a data frame is an older seed of a subscription that already
// holds a newer one: same epoch, lower cursor. Different or missing epochs are a timeline
// change and apply. The caller holds the mutex.
func isStaleSeed(entry *subscription, frame map[string]any) bool {
	cursor, isNumber := frame["cursor"].(float64)
	if !isNumber || cursor != math.Trunc(cursor) || !entry.hasValue {
		return false
	}

	held, hasHeld := entry.cursor.(float64)
	if !hasHeld {
		return false
	}

	epoch, isString := frame["epoch"].(string)
	heldEpoch, heldIsString := entry.epoch.(string)

	return isString && heldIsString && epoch == heldEpoch && cursor < held
}

// advanceLocked moves the resume point. The caller holds the mutex: every frame
// path has to update the resume point and the optimistic state in one critical
// section so a concurrent frame cannot interleave between them.
func (c *Client) advanceLocked(entry *subscription, frame map[string]any) {
	// Only an integer is a cursor. A string or fractional one is kept off the
	// resume point: resending it verbatim asks the server to resume from "9".
	if cursor, ok := frame["cursor"].(float64); ok && cursor == math.Trunc(cursor) {
		entry.cursor = cursor
	}

	if epoch, ok := frame["epoch"]; ok {
		entry.epoch = epoch
	}
}

// runDeferred runs the notifications queued while the mutex was held.
func runDeferred(deferred []func()) {
	for _, call := range deferred {
		call()
	}
}

// WSURL derives the socket URL: the origin with the scheme swapped, plus the
// shard and admin-ticket query parameters when present. wsTicket is the
// ephemeral admin sub-token (POST /_lunora/admin/ws-token); the session
// credential never rides the URL — the connect frame AttachSocket sends carries it.
func (c *Client) WSURL(shardKey string, wsTicket string) string {
	endpoint := joinURL(c.BaseURL, WSPath)

	switch {
	case strings.HasPrefix(endpoint, "https://"):
		endpoint = "wss://" + strings.TrimPrefix(endpoint, "https://")
	case strings.HasPrefix(endpoint, "http://"):
		endpoint = "ws://" + strings.TrimPrefix(endpoint, "http://")
	}

	params := make([]string, 0, 2)
	if shardKey != "" {
		params = append(params, "shard="+url.QueryEscape(shardKey))
	}

	if wsTicket != "" {
		params = append(params, "token="+url.QueryEscape(wsTicket))
	}

	if len(params) == 0 {
		return endpoint
	}

	separator := "?"
	if strings.Contains(endpoint, "?") {
		separator = "&"
	}

	return endpoint + separator + strings.Join(params, "&")
}

func joinURL(base string, path string) string {
	return strings.TrimSuffix(base, "/") + path
}
