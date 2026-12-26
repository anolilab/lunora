package lunora

// The offline-capable write path: Submit, the flush, and the settle reporting
// that ties the optimistic engine (optimistic.go) to the write queue
// (offline.go).
//
// Mutation stays what it always was — one direct HTTP round-trip that fails when
// the deployment is unreachable — because the generated surface calls it and a
// typed wrapper must keep returning a typed result. Submit is the write path that
// survives a dropped socket.

import (
	"encoding/json"
	"errors"
	"time"
)

// TransientErrorCodes are the coded errors a replay must NOT treat as the
// server's final word.
//
// The shard was momentarily unreachable, the worker's identity resolver threw (IDENTITY_UNAVAILABLE: the
// worker never looked at the write), or its delivery authorization changed
// before the reply could be released (DELIVERY_FENCED: the write may have
// committed), so the identical call under the same idempotency key is expected
// to succeed or replay its stored result later, and dropping the write would lose
// it to a transient condition. Every other coded error IS a verdict: replaying it
// would only re-trigger the same failure, which is a poison-message loop.
var TransientErrorCodes = map[string]bool{"DELIVERY_FENCED": true, "IDENTITY_UNAVAILABLE": true, "SHARD_ERROR": true, "SHARD_UNAVAILABLE": true}

// RateLimitErrorCodes are the codes that say "not now" rather than "no".
//
// A rate-limited replay is the one verdict a durable queue must never honour:
// the write is perfectly valid and the server is asking for it later, so
// dropping it loses data for being punctual. The delay comes from the envelope's
// data.retryAfterMs (see protocol/fixtures/rpc.json's responseError.with-data).
var RateLimitErrorCodes = map[string]bool{"TOO_MANY_REQUESTS": true}

// AuthHoldErrorCodes are the codes that refuse the CREDENTIAL, not the write.
//
// A write queued offline replays with whatever bearer the client held when it
// went offline, which has very often expired by the reconnect; settling it
// would destroy the user's own durable write over a problem one token refresh
// fixes. So a replay HOLDS it — re-queued like a transient code.
var AuthHoldErrorCodes = map[string]bool{"TOKEN_EXPIRED": true, "UNAUTHENTICATED": true, "UNAUTHORIZED": true}

// CodePayloadTooLarge is the worker's answer to a body over its cap. Coded, so
// it arrives as a whole-batch envelope — which every other coded envelope is a
// verdict on every entry, and this one is not.
const CodePayloadTooLarge = "PAYLOAD_TOO_LARGE"

// MaxBatchEntries is the hard cap on entries in one batch, matching the server's
// own (shared/batch-wire.ts). A Durable Object is single-threaded and replays a
// batch's entries sequentially, so an unbounded one could pin a shard for tens
// of thousands of dispatches. A flush with a larger backlog chunks itself.
const MaxBatchEntries = 500

// MaxBatchBytes is the byte budget for one batch body: the worker's own 1 MiB
// body cap (packages/runtime/src/body-readers.ts) less 64 KiB of headroom for
// the request line, the headers and the JSON framing this estimate does not
// weigh. Written as the subtraction so the derivation stays visible.
//
// The entry cap alone is blind to size: 500 writes carrying bytes or long text
// exceed a megabyte, the worker answers 413 PAYLOAD_TOO_LARGE, and a whole-batch
// coded envelope is terminal for every entry — so a count-only chunker settles
// 500 durable writes rejected that would each have committed alone.
const MaxBatchBytes = 1048576 - 65536

// MutationStatus is what Submit did with a write.
type MutationStatus string

const (
	// MutationCommitted means the write went out and the server answered.
	MutationCommitted MutationStatus = "committed"
	// MutationQueued means the socket was down and the write was enqueued.
	MutationQueued MutationStatus = "queued"
	// MutationRejected is a settled verdict, never a Submit outcome.
	MutationRejected MutationStatus = "rejected"
)

// MutationOutcome is what Submit did with a write.
//
// This is the deliberate divergence from @lunora/client, whose mutation()
// returns a promise that stays PENDING until a queued write finally replays. A
// pending promise is a fine thing to hold in a browser event loop and a bad thing
// to hold in a goroutine, so the ports return the outcome immediately and report
// the eventual verdict through OnSettled (per write) or Client.OnMutationSettled
// (per client). A caller that must not report success early checks Status.
type MutationOutcome struct {
	Status       MutationStatus
	MutationID   string
	Value        any
	CommitCursor *int64
}

// MutationSettled is the terminal verdict on a queued write, once it replays.
type MutationSettled struct {
	MutationID string
	Status     MutationStatus
	Value      any
	Err        error
	// HadAwaiter is false for a write restored from durable storage: the caller
	// that submitted it is gone, so this event is the ONLY report it produces.
	HadAwaiter bool
}

// FlushReport is what one FlushOfflineQueue pass achieved.
type FlushReport struct {
	// Committed are the ids the server accepted.
	Committed []string
	// Rejected are the ids dropped on a server verdict, an identity change, or a
	// stale precondition.
	Rejected []string
	// Requeued are the ids left queued for the next reconnect.
	Requeued []string
	// Conflicted are the ids dropped because their precondition no longer held.
	Conflicted []string
	// RetryAfterMs is how long the server asked the caller to wait before
	// flushing again, when a replay came back rate-limited. Zero otherwise. The
	// client enforces it too — a flush inside the window is a no-op — so this is
	// for a caller that schedules its own retry.
	RetryAfterMs int
}

// SubmitOptions describes one offline-capable write.
type SubmitOptions struct {
	FunctionPath string
	Args         any
	// ShardKey is "" for the default shard.
	ShardKey string
	// MutationID is the idempotency key; minted when empty.
	MutationID string
	// Optimistic is the single-query shortcut: the transform is layered onto the
	// subscription registered under the SAME (FunctionPath, Args, ShardKey) as
	// this write, mirroring @lunora/client's per-call `optimistic`.
	Optimistic Transform
	// OptimisticUpdate is the general form — it may patch any number of
	// subscribed queries through the local store. Both settle together, against
	// the same commit cursor.
	OptimisticUpdate func(store *OptimisticLocalStore, args any)
	// Precondition is re-evaluated just before a QUEUED write replays; false
	// drops it rather than replaying a write that can only fail.
	Precondition func() bool
	// OnlineOnly is never queued, persisted or replayed. Where a normal write
	// would be queued, Submit returns an OfflineError coded CodeOfflineNotQueued
	// and the arguments never reach the queue or the persistence adapter. A send
	// that gets no reply while the socket is down is refused the same way, with
	// the transport error as its cause. It does not wait for a queue flush or
	// queue behind pending writes, so it may overtake them. For a credential or a
	// one-time token.
	OnlineOnly bool
	// OnSettled reports the eventual verdict on a queued write.
	OnSettled func(MutationSettled)
}

// onlineOnlyNotQueued is the refusal of an OnlineOnly write that would be queued.
// cause is the transport error when the write was sent and got no reply, nil when
// it was refused before anything was sent.
func onlineOnlyNotQueued(functionPath string, cause error) OfflineError {
	return OfflineError{Code: CodeOfflineNotQueued, Message: "'" + functionPath + "' is online-only and the connection is not live, so it was not queued", Err: cause}
}

// ErrClientClosed is returned by Submit after Close.
var ErrClientClosed = OfflineError{Code: CodeClientClosed, Message: "client is closed"}

// SetOfflineQueue replaces the write queue — to configure capacity, a
// persistence adapter, or an app version. Call it before the first write.
func (c *Client) SetOfflineQueue(queue *OfflineQueue) {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.offline = queue
}

// OfflineQueue returns the write queue backing Submit.
//
// Its methods carry no lock of their own, so mutating the returned queue from a
// second goroutine while the client is running is the caller's problem. The
// client itself only ever touches it with its own mutex held.
func (c *Client) OfflineQueue() *OfflineQueue {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.offline
}

// PendingMutationCount is how many writes are waiting for the socket.
func (c *Client) PendingMutationCount() int {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.offline.Size()
}

// OnMutationSettled observes every queued write's terminal verdict, returning an
// unsubscribe. This is the ONLY report a write restored from durable storage
// produces — its original caller did not survive the restart.
func (c *Client) OnMutationSettled(listener func(MutationSettled)) func() {
	c.mu.Lock()
	index := len(c.settledListeners)
	c.settledListeners = append(c.settledListeners, listener)
	c.mu.Unlock()

	return func() {
		c.mu.Lock()
		defer c.mu.Unlock()

		if index < len(c.settledListeners) {
			c.settledListeners[index] = nil
		}
	}
}

// Submit writes, sending it now or queueing it until the socket is back.
//
// It returns as soon as the write is either committed or durably queued. A queued
// write's optimistic overlay stays displayed until the replay's commit cursor is
// reached by a server frame; a failed one rolls back. A write that committed but
// whose result could not be decoded returns its committed outcome together with
// an APIError coded CodeWireDecodeFailed.
func (c *Client) Submit(options SubmitOptions) (MutationOutcome, error) {
	c.mu.Lock()
	closed := c.closed
	// Read before any overlay is applied, so a refused online-only write leaves
	// nothing to roll back. A socket that detaches after this read is caught by the
	// check under the lock below.
	queuesNow := c.send == nil && (c.wasEverConnected || c.offline.QueueBeforeFirstConnect())
	c.mu.Unlock()

	if closed {
		return MutationOutcome{}, ErrClientClosed
	}

	if options.OnlineOnly && queuesNow {
		return MutationOutcome{}, onlineOnlyNotQueued(options.FunctionPath, nil)
	}

	writeID := options.MutationID
	if writeID == "" {
		writeID = RandomID()
	}

	confirms, rollbacks := c.applyOptimistic(options)

	// The offline decision and the enqueue are ONE critical section. Split, a
	// socket that attaches in the gap lets a flush run to completion between
	// them, and the write lands in a queue nothing will drain until the next
	// disconnect — after Submit has already answered "queued".
	c.mu.Lock()

	// Re-checked HERE, not just on the way in: a Close landing in between takes
	// the lock, drains the queue and clears the sender, so this write would enqueue
	// into a queue that was just emptied and nothing will ever flush a closed
	// client — the caller is told "queued", the settle never fires, and the overlay
	// never rolls back.
	if c.closed {
		c.mu.Unlock()
		c.settleLayers(nil, rollbacks, nil)

		return MutationOutcome{}, ErrClientClosed
	}

	queue := c.offline
	queueIt := c.send == nil && (c.wasEverConnected || queue.QueueBeforeFirstConnect())

	// Refused with the layers rolled back, which is what a closed client does
	// above. The layers were installed before the lock, so they cannot be skipped.
	if queueIt && options.OnlineOnly {
		c.mu.Unlock()
		c.settleLayers(nil, rollbacks, nil)

		return MutationOutcome{}, onlineOnlyNotQueued(options.FunctionPath, nil)
	}

	var evicted []Discarded

	if queueIt {
		evicted = queue.Enqueue(c.newQueuedWriteLocked(options, writeID, confirms, rollbacks))
	}

	c.mu.Unlock()

	if queueIt {
		// The cap's eviction comes back as a value precisely so it can settle
		// here, with the mutex released.
		c.reportDiscarded(evicted)

		return MutationOutcome{MutationID: writeID, Status: MutationQueued}, nil
	}

	// No client id argument: rpcFull falls back to Client.ClientID(), which is the
	// id issuing this write.
	value, commitCursor, err := c.rpcFull(options.FunctionPath, options.Args, options.ShardKey, writeID, "", c.AuthToken())
	if err != nil && !isUndecodableResult(err) {
		c.settleLayers(nil, rollbacks, nil)

		// An online-only write that got no reply while the socket is down is refused
		// as a queued write would have been, the transport failure as its cause. A
		// coded reply, and any failure while connected, surface as they are.
		if options.OnlineOnly && !c.Online() && c.isTransportFailure(err, options.Args) {
			return MutationOutcome{}, onlineOnlyNotQueued(options.FunctionPath, err)
		}

		return MutationOutcome{}, err
	}

	// Confirmed against the write's COMMITTED cursor, so the overlay drops when
	// (or once) a frame at that cursor lands — never on this call's return, which
	// races the socket broadcast. A write whose result would not decode still
	// committed: its overlay confirms, and the outcome comes back WITH the error.
	c.settleLayers(confirms, nil, commitCursor)

	return MutationOutcome{CommitCursor: commitCursor, MutationID: writeID, Status: MutationCommitted, Value: value}, err
}

// HydrateOfflineQueue restores writes persisted in a prior session and returns
// their shard keys ("" for the default shard).
//
// Open a socket for each returned key and flush it to replay them. A restored
// write has no live caller, so its verdict arrives only through
// OnMutationSettled.
func (c *Client) HydrateOfflineQueue() ([]string, error) {
	c.mu.Lock()
	shardKeys, evicted, err := c.offline.Hydrate()
	c.mu.Unlock()

	if err != nil {
		return nil, err
	}

	// A restored record has no per-write handler, which is exactly why the settle
	// must not be routed through one: the client's own listeners report it, or a
	// durable write the cap dropped disappears in silence.
	c.reportDiscarded(evicted)

	return shardKeys, nil
}

// FlushOfflineQueue replays one shard's queued writes, in order, over HTTP. Call
// it when that shard's socket comes back.
//
// Each write replays under its own idempotency key, so one the server already
// committed is de-duplicated rather than applied twice. Per write: success
// confirms its optimistic overlay against the ECHOED commit cursor; a coded
// verdict is terminal; a transient failure — a raw transport error, or one of
// TransientErrorCodes — stops the flush and re-queues that write and every
// unreplayed one, in order, for the next attempt. Before any of that, each write
// passes the identity gate (ReplayIdentityVerdict): a write queued as someone
// else is rejected CodeOfflineIdentityChanged, and one whose owner cannot be
// told because nobody is signed in is held, unsettled.
func (c *Client) FlushOfflineQueue(shardKey string) (report FlushReport) {
	c.mu.Lock()
	queue := c.offline
	identity := c.identityFingerprintLocked()
	token := c.authToken
	remaining := time.Until(c.flushNotBefore)
	c.mu.Unlock()

	// A server that answered "not now" gets waited out. Without this the caller's
	// own reconnect loop replays the identical burst immediately and earns the
	// same 429, indefinitely.
	if remaining > 0 {
		report.RetryAfterMs = int(remaining/time.Millisecond) + 1

		return report
	}

	conflicted := c.dropStalePreconditions(queue)

	for _, discarded := range conflicted {
		report.Conflicted = append(report.Conflicted, discarded.Entry.ID)
		report.Rejected = append(report.Rejected, discarded.Entry.ID)
	}

	c.reportDiscarded(conflicted)

	c.mu.Lock()
	drained := queue.Drain(func(item *QueuedMutation) bool { return item.ShardKey == shardKey })
	c.mu.Unlock()

	if len(drained) == 0 {
		return report
	}

	// EVERY drained write that did not settle goes back to the FRONT, in order:
	// a held write, a transient failure, a slot the server never answered, the
	// chunks after a stop — and whatever was still in hand when a panic nothing
	// anticipated (a consumer's poster, a callback) unwound the flush. The replay
	// paths never requeue themselves; doing it once, here, is what keeps a panic
	// from losing drained writes that were no longer in the queue and not yet
	// settled. Over `drained`, not the replayable ones, so a held write keeps its
	// place in line.
	defer func() {
		recovered := recover()
		settled := map[string]bool{}

		for _, ids := range [][]string{report.Committed, report.Rejected} {
			for _, id := range ids {
				settled[id] = true
			}
		}

		var leftover []*QueuedMutation

		for _, item := range drained {
			if !settled[item.ID] {
				leftover = append(leftover, item)
				report.Requeued = append(report.Requeued, item.ID)
			}
		}

		if len(leftover) > 0 {
			c.mu.Lock()
			queue.Requeue(leftover)
			c.mu.Unlock()
		}

		if recovered != nil {
			panic(recovered)
		}
	}()

	// Gated against ONE identity snapshot: a flush is a single authenticated
	// burst, so every write in it runs under one identity — and is SENT with the
	// token snapshotted beside it, never the one held when its request goes out,
	// or a token swapped mid-flush would carry the rest of the pass. A write
	// whose owner cannot be told (nobody signed in) is HELD: back on the queue,
	// still persisted, unsettled — the reference's "unknown" verdict.
	replayable := make([]*QueuedMutation, 0, len(drained))

	for _, item := range drained {
		switch ReplayIdentityVerdict(item.Identity, identity) {
		case ReplayUnknown:
			continue
		case ReplayMismatch:
			report.Rejected = append(report.Rejected, item.ID)
			c.dropTerminally(queue, item, CodeOfflineIdentityChanged, "offline mutation skipped: auth identity changed before replay")

			continue
		case ReplayMatch:
		}

		// A write whose arguments cannot be wire-encoded can never reach the
		// server, and a codec failure carries no code — so the transient rule
		// ("anything uncoded is a transport blip, re-queue it") would replay it on
		// every reconnect forever, never settling its caller, never rolling its
		// overlay back, and blocking the whole FIFO behind it. Partitioned BEFORE
		// the replay loop so only the survivors are sent.
		if _, err := EncodeWire(argsOrEmpty(item.Args)); err != nil {
			report.Rejected = append(report.Rejected, item.ID)
			c.dropTerminally(queue, item, CodeOfflineWriteUnencodable, "offline mutation dropped: its arguments cannot be wire-encoded: "+err.Error())

			continue
		}

		replayable = append(replayable, item)
	}

	// A lone write rides the single-call path, which is the proven one. Two or
	// more coalesce into batch round trips — the flaky-reconnect win, where N
	// queued writes cost a handful of hops instead of N.
	if len(replayable) == 1 {
		c.replaySequential(queue, replayable, &report, token)

		return report
	}

	// Chunks replay sequentially, which is what preserves FIFO across a flush
	// longer than one batch. A whole-chunk transport failure stops the flush,
	// leaving every write not yet sent queued, in order, rather than sending on
	// into a connection that just failed.
	for _, chunk := range chunkBatches(replayable) {
		if c.replayBatched(queue, chunk, &report, token) {
			break
		}
	}

	return report
}

// entryBytes estimates a batch entry's contribution to the request body.
//
// The args dominate and are the only part that can be large; the constant covers
// the entry's fixed keys and the comma joining it to the next one. Encoding twice
// (here and in replayBatched) is deliberate — the flush is the slow path, and
// carrying the encoded form through the chunker would put a second
// representation of every queued write in memory. An args set that will not
// encode costs its fixed part only; the caller already partitioned those out.
func entryBytes(item *QueuedMutation) int {
	size := 0

	if encoded, err := EncodeWire(argsOrEmpty(item.Args)); err == nil {
		if payload, err := json.Marshal(encoded); err == nil {
			size = len(payload)
		}
	}

	return size + len(item.FunctionPath) + len(item.ID) + 160
}

// chunkBatches splits a flush into batch bodies the worker will accept.
//
// By BYTES as well as by count: the worker reads a batch body under a 1 MiB
// budget and answers 413 PAYLOAD_TOO_LARGE past it, so 500 writes carrying bytes
// or long text are one request the server refuses whole. A single write over the
// budget still forms its own chunk — splitting cannot help it, and replayBatched
// settles it on the answer.
func chunkBatches(items []*QueuedMutation) [][]*QueuedMutation {
	var (
		chunks  [][]*QueuedMutation
		current []*QueuedMutation
		size    int
	)

	for _, item := range items {
		cost := entryBytes(item)

		if len(current) > 0 && (len(current) >= MaxBatchEntries || size+cost > MaxBatchBytes) {
			chunks = append(chunks, current)
			current = nil
			size = 0
		}

		current = append(current, item)
		size += cost
	}

	if len(current) > 0 {
		chunks = append(chunks, current)
	}

	return chunks
}

// MaxRetryAfterMs caps the delay a rate limit can impose on the next flush. A
// server (or a proxy in front of one) that names an hour would otherwise park a
// queue of durable writes for an hour; the reference client clamps at the same
// minute.
const MaxRetryAfterMs = 60_000

// retryAfterMs is how long a rate-limited replay asks to wait, if the envelope
// said, clamped at MaxRetryAfterMs. Zero when the server named no delay — the
// caller then decides its own backoff rather than hammering.
//
// Only the envelope's data.retryAfterMs is read. protocol/README.md §4.3 allows
// the Retry-After HEADER as the alternative hint, and this port cannot honour
// that half: the injected HTTPPoster surfaces (status, body, err) and no
// response headers, and widening that contract for one optional hint would
// change every consumer's transport.
func retryAfterMs(err error) int {
	var apiError APIError

	if !errors.As(err, &apiError) || !RateLimitErrorCodes[apiError.Code] {
		return 0
	}

	data, ok := apiError.Data.(map[string]any)
	if !ok {
		return 0
	}

	// encoding/json decodes every number as float64.
	delay, ok := data["retryAfterMs"].(float64)
	if !ok || delay <= 0 {
		return 0
	}

	return min(int(delay), MaxRetryAfterMs)
}

// noteRetryAfter records a rate limit's delay and holds the next flush off until
// it passes.
func (c *Client) noteRetryAfter(report *FlushReport, err error) {
	delay := retryAfterMs(err)
	if delay == 0 {
		return
	}

	report.RetryAfterMs = delay

	c.mu.Lock()
	defer c.mu.Unlock()

	deadline := time.Now().Add(time.Duration(delay) * time.Millisecond)
	if deadline.After(c.flushNotBefore) {
		c.flushNotBefore = deadline
	}
}

// replaySequential replays writes one at a time, each with token. FIFO is
// preserved by the loop: a transient failure stops it, and the flush requeues
// that write and every one after it, in order.
func (c *Client) replaySequential(queue *OfflineQueue, replayable []*QueuedMutation, report *FlushReport, token string) {
	for _, item := range replayable {
		value, commitCursor, err := c.rpcFull(item.FunctionPath, item.Args, item.ShardKey, item.ID, item.ClientID, token)
		if err == nil || isUndecodableResult(err) {
			// An undecodable result is still a commit: re-sending returns the same
			// unreadable result, so it settles committed carrying the error.
			c.unpersist(queue, item.ID)
			// Recorded BEFORE the settle runs its callbacks: the flush guard
			// requeues whatever the report does not name, and this write's durable
			// record is already gone — requeued, it would be sent twice.
			report.Committed = append(report.Committed, item.ID)
			c.settleCommitted(item, value, commitCursor, err)

			continue
		}

		if isTransient(err) {
			c.noteRetryAfter(report, err)

			// Nothing after this write may go out ahead of it: replaying out of
			// order is how a durable queue corrupts the data it was protecting.
			return
		}

		c.unpersist(queue, item.ID)
		report.Rejected = append(report.Rejected, item.ID)
		c.settleRejected(item, err)
	}
}

// replayBatched replays one chunk over POST /_lunora/rpc-batch.
//
// The worker forwards the entries to their shard, which dispatches each through
// its ordinary single-call path — so per-entry mutationId idempotency and
// in-order application are inherited from the proven route rather than
// re-implemented here.
//
// token is the bearer the pass was gated against. It returns whether the caller
// should STOP because the whole chunk failed at the transport level. A write it
// does not settle is requeued by the flush, once and in order.
func (c *Client) replayBatched(queue *OfflineQueue, items []*QueuedMutation, report *FlushReport, token string) bool {
	calls := make([]map[string]any, 0, len(items))

	for index, item := range items {
		encoded, err := EncodeWire(argsOrEmpty(item.Args))
		if err != nil {
			// Unreachable: the caller already partitioned the unencodable writes
			// out. Re-queue rather than drop, so a future encoder change cannot
			// silently lose a durable write here.
			return true
		}

		clientID := item.ClientID
		if clientID == "" {
			clientID = c.ClientID()
		}

		call := map[string]any{
			"args":         encoded,
			"functionPath": item.FunctionPath,
			// The slot this entry's result comes back in.
			"id": index,
			// The same stable key the single-call replay sends, beside the id that
			// namespaces its de-duplication row for an anonymous caller. Per ENTRY,
			// not on the outer request: a batch is one hop, but its entries are
			// dispatched as independent single calls.
			"mutationId": item.ID,
			"clientId":   clientID,
		}

		if item.ShardKey != "" {
			call["shardKey"] = item.ShardKey
		}

		calls = append(calls, call)
	}

	status, body, err := c.rpcBatch(calls, token)
	if err != nil {
		// Transport failure — nothing committed, so retry everything.
		return true
	}

	if results, ok := body["results"].([]any); ok {
		c.settleBatchSlots(queue, items, results, report)

		return false
	}

	// No per-slot results: one verdict on the whole batch, classified by the
	// predicate the single-call path uses. A coded envelope by its code alone —
	// a bad request, an authorization denial, a coded 5xx are terminal for every
	// entry; a reply with no envelope by its status — transport, except a 413.
	batchError := envelopelessError(status, "no error envelope")
	if envelope, ok := body["error"].(map[string]any); ok {
		batchError = batchSlotError(envelope, "batch rejected")
	}

	// The body was too big, not wrong — every entry in it would have committed
	// alone. Halve and retry, whether or not the 413 carried an envelope (an edge
	// in front of the worker refuses with its own page): the estimate
	// chunkBatches used cannot see the framing actually measured, and only the
	// answer can. A chunk of one falls through to the terminal verdict below.
	if batchError.Code == CodePayloadTooLarge && len(items) > 1 {
		middle := len(items) / 2

		// A left half that stopped the flush leaves the right half unsent, and
		// the flush requeues it in order rather than sending past a failure.
		return c.replayBatched(queue, items[:middle], report, token) || c.replayBatched(queue, items[middle:], report, token)
	}

	// A shard blip or a rate limit is not a verdict on the batch's contents.
	// Requeue it whole and stop the flush, exactly as the single-call path does
	// for the same codes.
	if isTransient(batchError) {
		c.noteRetryAfter(report, batchError)

		return true
	}

	for _, item := range items {
		c.unpersist(queue, item.ID)
		report.Rejected = append(report.Rejected, item.ID)
		c.settleRejected(item, batchError)
	}

	return false
}

// settleBatchSlots demuxes a batch reply back onto the writes it replayed, in
// input order, classifying each slot exactly as replaySequential classifies a
// whole response. A write it leaves unsettled is requeued by the flush.
func (c *Client) settleBatchSlots(queue *OfflineQueue, items []*QueuedMutation, results []any, report *FlushReport) {
	bySlot := make(map[int]map[string]any, len(results))

	for _, entry := range results {
		slot, ok := entry.(map[string]any)
		if !ok {
			continue
		}

		id, isNumber := slot["id"].(float64)
		payload, isObject := slot["body"].(map[string]any)

		if isNumber && isObject {
			bySlot[int(id)] = payload
		}
	}

	for index, item := range items {
		payload, answered := bySlot[index]
		if !answered {
			// The server never returned this slot. It may or may not have
			// committed, so retry it — the mutationId makes that safe.
			continue
		}

		if raw, present := payload["error"]; present {
			envelope, isObject := raw.(map[string]any)
			if !isObject {
				// An `error` key holding a string, a null, an array or a number
				// is no envelope (protocol/README.md 4.2), and a slot carries no
				// HTTP status of its own to classify it by — so nothing readable
				// came back about this entry, which is exactly the position of a
				// slot the server never returned. 4.3 retries that one. Falling
				// through to the commit branch below settled a durable write
				// COMMITTED with a null result and un-persisted it.
				continue
			}

			slotError := batchSlotError(envelope, "request failed")

			// The SAME predicate the whole-batch and single-call paths use, not a
			// second code set: a durable write's fate must not depend on how many
			// siblings were queued alongside it. The server reached no verdict on
			// this entry — it could not reach the shard, or a limiter refused to
			// look — so the write goes back on the queue rather than being reported
			// as failed, and a rate limit's hint defers the next flush.
			if isTransient(slotError) {
				c.noteRetryAfter(report, slotError)

				continue
			}

			c.unpersist(queue, item.ID)
			report.Rejected = append(report.Rejected, item.ID)
			c.settleRejected(item, slotError)

			continue
		}

		var commitCursor *int64

		if cursor, ok := payload["commitCursor"].(float64); ok {
			exact := int64(cursor)
			commitCursor = &exact
		}

		// Decoded BEFORE the durable record goes, so the outcome is decided first.
		// A slot whose result will not decode still COMMITTED: replaying it can
		// only return the identical unreadable result, so it settles committed,
		// carrying the decode error, and the loop carries on to the next slot.
		var settleErr error

		value, err := DecodeWire(payload["result"])
		if err != nil {
			settleErr = APIError{Code: CodeWireDecodeFailed, Message: "batch slot result could not be decoded: " + err.Error()}
		}

		c.unpersist(queue, item.ID)
		report.Committed = append(report.Committed, item.ID)
		c.settleCommitted(item, value, commitCursor, settleErr)
	}

}

// batchSlotError rebuilds an APIError from a slot's or a batch's error envelope,
// defaulting the way ParseRPCEnvelope does.
func batchSlotError(envelope map[string]any, fallback string) APIError {
	code, _ := envelope["code"].(string)
	message, _ := envelope["message"].(string)

	if code == "" {
		code = "INTERNAL"
	}

	if message == "" {
		message = fallback
	}

	var data any

	if payload, present := envelope["data"]; present && payload != nil {
		if decoded, err := DecodeWire(payload); err == nil {
			data = decoded
		}
	}

	return APIError{Code: code, Data: data, Message: message}
}

// dropStalePreconditions weeds out the writes whose assumptions died while the
// client was offline, before anything replays.
//
// Two phases on purpose. The predicate is the CONSUMER's, so it is evaluated
// with the mutex released; the drop that acts on its verdict then runs under the
// mutex, because a queue mutated with the lock down loses whatever another
// goroutine enqueued between the partition and the reassignment.
func (c *Client) dropStalePreconditions(queue *OfflineQueue) []Discarded {
	c.mu.Lock()
	pending := queue.Items()
	c.mu.Unlock()

	stale := map[string]bool{}

	for _, item := range pending {
		if item.Precondition != nil && !item.Precondition() {
			stale[item.ID] = true
		}
	}

	if len(stale) == 0 {
		return nil
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	conflicted := queue.DrainConflict(stale)

	for _, discarded := range conflicted {
		queue.Unpersist(discarded.Entry.ID)
	}

	return conflicted
}

// dropTerminally un-persists a write that must never replay and settles it.
func (c *Client) dropTerminally(queue *OfflineQueue, item *QueuedMutation, code string, message string) {
	c.unpersist(queue, item.ID)
	c.reportDiscarded([]Discarded{{Code: code, Entry: item, Message: message}})
}

// unpersist forgets one durable record with the mutex held, so a concurrent
// enqueue cannot interleave with the queue's persistence bookkeeping.
func (c *Client) unpersist(queue *OfflineQueue, mutationID string) {
	c.mu.Lock()
	defer c.mu.Unlock()

	queue.Unpersist(mutationID)
}

// reportDiscarded settles every write the queue let go of without sending it.
//
// Runs with the mutex RELEASED: a rejection rolls optimistic layers back, which
// re-acquires it, and sync.Mutex is not reentrant. Every discard path funnels
// through here, so an eviction can never drop a durable write in silence — which
// matters most for a hydrated record, whose original caller did not survive the
// restart.
func (c *Client) reportDiscarded(discarded []Discarded) {
	for _, item := range discarded {
		c.settleRejected(item.Entry, item.Err())
	}
}

// settleRejected is a write's terminal failure verdict.
//
// The client-level emission is UNCONDITIONAL, and the per-write handler rides
// along with it rather than replacing it. Reporting only through the entry's own
// handler is what made an evicted hydrated write settle to nobody: it has no
// handler, having been restored from storage rather than submitted.
func (c *Client) settleRejected(entry *QueuedMutation, err error) {
	if entry.OnRollback != nil {
		entry.OnRollback()
	}

	c.emitSettled(MutationSettled{
		Err:        err,
		HadAwaiter: entry.LiveAwaiter,
		MutationID: entry.ID,
		Status:     MutationRejected,
	}, entry.OnSettled)
}

// isUndecodableResult reports a call that committed but whose result could not
// be decoded — a commit, never a failure to retry.
func isUndecodableResult(err error) bool {
	var apiError APIError

	return errors.As(err, &apiError) && apiError.resultUndecodable
}

// isTransportFailure reports a direct send that got no HTTP reply: the injected
// poster itself failed. A coded reply is an APIError, and an unconfigured poster
// and arguments the codec refuses fail before anything is sent, so none of those
// count.
func (c *Client) isTransportFailure(err error, args any) bool {
	var apiError APIError

	if errors.As(err, &apiError) || c.Post == nil {
		return false
	}

	_, encodeErr := EncodeWire(argsOrEmpty(args))

	return encodeErr == nil
}

// isTransient reports whether a failed replay may be retried rather than dropped.
//
// A raw error from the injected poster is the network, not the server: no verdict
// was reached, so the write is still good.
func isTransient(err error) bool {
	var apiError APIError

	if errors.As(err, &apiError) {
		return apiError.Transient || TransientErrorCodes[apiError.Code] || RateLimitErrorCodes[apiError.Code] || AuthHoldErrorCodes[apiError.Code]
	}

	return true
}

// applyOptimistic registers both optimistic APIs' layers and delivers the
// resulting notifications.
//
// It takes and releases the mutex itself rather than running inside the caller's
// critical section: OptimisticUpdate is a consumer closure, and one that touched
// the client it was handed would deadlock on a mutex Submit was holding. The
// store it is given re-takes the lock per operation instead.
func (c *Client) applyOptimistic(options SubmitOptions) ([]func(*int64, *[]func()), []func(*[]func())) {
	var (
		confirms  []func(*int64, *[]func())
		rollbacks []func(*[]func())
		deferred  []func()
	)

	if options.Optimistic != nil {
		c.mu.Lock()

		for _, state := range c.findStatesLocked(options.FunctionPath, options.Args, options.ShardKey) {
			if handle := ApplyOptimisticLayer(state, options.Optimistic, &deferred); handle != nil {
				confirms = append(confirms, handle.Confirm)
				rollbacks = append(rollbacks, handle.Rollback)
			}
		}

		c.mu.Unlock()
	}

	if options.OptimisticUpdate != nil {
		store := NewOptimisticLocalStore(
			func(functionPath string, args any) []*OptimisticState {
				return c.findStatesLocked(functionPath, args, options.ShardKey)
			},
			func(functionPath string) []QueryEntry {
				var entries []QueryEntry

				for _, entry := range c.subscriptions {
					if entry.functionPath == functionPath && entry.shardKey == options.ShardKey {
						entries = append(entries, QueryEntry{Args: entry.args, Value: entry.state.LastValue})
					}
				}

				return entries
			},
			&deferred,
		)
		store.guard = func(operation func()) {
			c.mu.Lock()
			defer c.mu.Unlock()

			operation()
		}

		if runUpdate(store, options) {
			confirms = append(confirms, store.Confirms...)
			rollbacks = append(rollbacks, store.Rollbacks...)
		} else {
			// A panicking update unwinds only its OWN writes, so the cache is
			// left exactly as it was found, and the write itself proceeds.
			c.mu.Lock()
			RollbackAll(store.Rollbacks, &deferred)
			c.mu.Unlock()
		}
	}

	runDeferred(deferred)

	return confirms, rollbacks
}

// runUpdate invokes an OptimisticUpdate, reporting whether it completed.
func runUpdate(store *OptimisticLocalStore, options SubmitOptions) (ok bool) {
	defer func() {
		if recover() != nil {
			ok = false
		}
	}()

	options.OptimisticUpdate(store, options.Args)

	return true
}

// findStatesLocked returns the live subscriptions registered under exactly this
// (functionPath, args, shardKey).
//
// A linear scan, unlike @lunora/client's keyed registry, and deliberately: this
// client does not de-duplicate subscriptions, so several can share one triple and
// all of them must receive the overlay. The scan is over a handful of entries on
// the write path, never the frame path.
func (c *Client) findStatesLocked(functionPath string, args any, shardKey string) []*OptimisticState {
	argsKey, err := StableWireKey(argsOrEmpty(args))
	if err != nil {
		return nil
	}

	var matches []*OptimisticState

	for _, entry := range c.subscriptions {
		if entry.functionPath == functionPath && entry.argsKey == argsKey && entry.shardKey == shardKey {
			matches = append(matches, &entry.state)
		}
	}

	return matches
}

// newQueuedWriteLocked builds the durable record of one write. Runs with the
// mutex held: it reads the identity and client id the write is stamped with.
func (c *Client) newQueuedWriteLocked(
	options SubmitOptions,
	writeID string,
	confirms []func(*int64, *[]func()),
	rollbacks []func(*[]func()),
) *QueuedMutation {
	return &QueuedMutation{
		Args:         options.Args,
		ClientID:     c.clientID,
		FunctionPath: options.FunctionPath,
		ID:           writeID,
		// Bound at enqueue time, so the write can only ever replay as whoever
		// made it.
		Identity:    c.identityFingerprintLocked(),
		LiveAwaiter: true,
		OnCommit: func(commitCursor *int64) {
			c.settleLayers(confirms, nil, commitCursor)
		},
		OnRollback:   func() { c.settleLayers(nil, rollbacks, nil) },
		OnSettled:    options.OnSettled,
		Precondition: options.Precondition,
		ShardKey:     options.ShardKey,
	}
}

// settleCommitted confirms the overlay BEFORE the caller is told, so the gapless
// drop is already in place when the confirming frame lands. err is non-nil only
// for a commit whose result could not be decoded (CodeWireDecodeFailed).
func (c *Client) settleCommitted(item *QueuedMutation, value any, commitCursor *int64, err error) {
	if item.OnCommit != nil {
		item.OnCommit(commitCursor)
	}

	c.emitSettled(MutationSettled{
		Err:        err,
		HadAwaiter: item.LiveAwaiter,
		MutationID: item.ID,
		Status:     MutationCommitted,
		Value:      value,
	}, item.OnSettled)
}

// settleLayers runs a write's confirms or rollbacks under the mutex and delivers
// the resulting notifications outside it.
func (c *Client) settleLayers(confirms []func(*int64, *[]func()), rollbacks []func(*[]func()), commitCursor *int64) {
	var deferred []func()

	c.mu.Lock()
	ConfirmAll(confirms, commitCursor, &deferred)
	RollbackAll(rollbacks, &deferred)
	c.mu.Unlock()

	runDeferred(deferred)
}

func (c *Client) emitSettled(event MutationSettled, onSettled func(MutationSettled)) {
	c.mu.Lock()
	listeners := make([]func(MutationSettled), 0, len(c.settledListeners)+1)

	if onSettled != nil {
		listeners = append(listeners, onSettled)
	}

	for _, listener := range c.settledListeners {
		if listener != nil {
			listeners = append(listeners, listener)
		}
	}

	c.mu.Unlock()

	for _, listener := range listeners {
		notifySettled(listener, event)
	}
}

// notifySettled isolates one observer's panic: a write's terminal verdict is the
// only report a restored write ever produces, so one bad observer must not stop
// the rest from being told.
func notifySettled(listener func(MutationSettled), event MutationSettled) {
	defer func() { _ = recover() }()

	listener(event)
}
