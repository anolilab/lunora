//! The offline-capable write path: `submit`, the flush, and the settle
//! reporting that ties the optimistic engine ([`crate::optimistic`]) to the write
//! queue ([`crate::offline`]).
//!
//! [`Client::mutation`] stays what it always was — one direct HTTP round-trip
//! that fails when the deployment is unreachable — because the generated surface
//! calls it and a typed wrapper must keep returning a typed result.
//! [`Client::submit`] is the write path that survives a dropped socket.

use std::collections::HashMap;
use std::collections::HashSet;
use std::time::{Duration, Instant};

use crate::client::{envelopeless_error, error_detail, ApiError, Client, ClientError, Subscription, TransportError};
use crate::key::stable_wire_key;
use crate::offline::{
    random_id, replay_identity_verdict, same_shard, Discarded, Precondition, QueuedMutation, ReplayVerdict, SettledHandler, AUTH_REPLAY_ERROR_CODES,
    CODE_CLIENT_CLOSED, CODE_OFFLINE_IDENTITY_CHANGED, CODE_OFFLINE_NOT_QUEUED, CODE_OFFLINE_WRITE_UNENCODABLE, CODE_PAYLOAD_TOO_LARGE,
    CODE_WIRE_DECODE_FAILED, MAX_BATCH_BYTES, MAX_BATCH_ENTRIES, MAX_RETRY_AFTER_MS, RATE_LIMIT_ERROR_CODES, TRANSIENT_ERROR_CODES,
};
use crate::optimistic::{apply_layer, confirm_layer, constant, rollback_layer, shared, SharedTransform};
use crate::wire::{decode_wire, encode_wire, WireValue};
use serde_json::{json, Value};

/// What [`Client::submit`] did with a write.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MutationStatus {
    /// The write went out and the server answered.
    Committed,
    /// The socket was down and the write was enqueued for replay.
    Queued,
    /// A settled verdict, never a `submit` outcome.
    Rejected,
}

/// What [`Client::submit`] did with a write.
///
/// This is the deliberate divergence from `@lunora/client`, whose `mutation()`
/// returns a promise that stays PENDING until a queued write finally replays. A
/// pending promise is a fine thing to hold in a browser event loop and a bad
/// thing to hold on a blocked thread, so the ports return the outcome
/// immediately and report the eventual verdict through `on_settled` (per write)
/// or [`Client::on_mutation_settled`] (per client). A caller that must not report
/// success early checks `status`.
#[derive(Debug)]
pub struct MutationOutcome {
    pub status: MutationStatus,
    pub mutation_id: String,
    pub value: WireValue,
    pub commit_cursor: Option<i64>,
    /// `WIRE_DECODE_FAILED` when the write COMMITTED but its result does not
    /// decode (`value` is then `Null`); `None` otherwise. The same report a
    /// replayed write's settled event carries.
    pub error: Option<ApiError>,
}

/// The terminal verdict on a queued write, once it replays.
#[derive(Debug)]
pub struct MutationSettled {
    pub mutation_id: String,
    pub status: MutationStatus,
    pub value: WireValue,
    /// The coded reason a write was dropped; `None` on a commit.
    pub error: Option<ApiError>,
    /// `false` for a write restored from durable storage: the caller that
    /// submitted it is gone, so this event is the ONLY report it produces.
    pub had_awaiter: bool,
}

/// What one [`Client::flush_offline_queue`] pass achieved.
#[derive(Debug, Default)]
pub struct FlushReport {
    /// The ids the server accepted.
    pub committed: Vec<String>,
    /// The ids dropped on a server verdict, an identity change, or a stale
    /// precondition.
    pub rejected: Vec<String>,
    /// The ids left queued for the next reconnect.
    pub requeued: Vec<String>,
    /// The ids dropped because their precondition no longer held.
    pub conflicted: Vec<String>,
    /// Milliseconds the server asked the caller to wait before flushing again,
    /// when a replay came back rate-limited. `None` otherwise. The client
    /// enforces it too — a flush inside the window is a no-op — so this is for a
    /// caller that schedules its own retry.
    pub retry_after_ms: Option<i64>,
}

/// A constant optimistic override for one subscribed query.
///
/// The sibling ports hand a mutable local-store handle to a caller-supplied
/// callback so it can read the cache and write several queries in one pass. Rust
/// gets the same capability split in two: read with [`Client::query_value`] /
/// [`Client::all_queries`] before submitting, then declare the patches here. The
/// callback form would have to hand out a `&mut` reborrow of the client from
/// inside `submit`, which is only sound while nothing else touches it — and this
/// client deliberately has no interior mutability to make that checkable. Reading
/// first is equivalent: `&mut self` means nothing can change in between.
pub struct OptimisticQuery {
    pub function_path: String,
    pub args: WireValue,
    pub value: WireValue,
}

/// One offline-capable write.
pub struct SubmitOptions {
    pub function_path: String,
    pub args: WireValue,
    /// `None` routes to the default shard.
    pub shard_key: Option<String>,
    /// The idempotency key; minted when `None`.
    pub mutation_id: Option<String>,
    /// The single-query shortcut: the transform is layered onto every
    /// subscription registered under the SAME `(function_path, args, shard_key)`
    /// as this write, mirroring `@lunora/client`'s per-call `optimistic`. An
    /// `Arc` because each of those subscriptions gets its own layer, so each
    /// rebases independently onto its own base.
    pub optimistic: Option<SharedTransform>,
    /// Constant overrides for any number of subscribed queries. Settles together
    /// with `optimistic`, against the same commit cursor.
    pub optimistic_queries: Vec<OptimisticQuery>,
    /// Re-evaluated just before a QUEUED write replays; `false` drops it rather
    /// than replaying a write that can only fail.
    pub precondition: Option<Precondition>,
    /// Never queued, persisted or replayed. Where a normal write would be queued,
    /// `submit` fails with `CODE_OFFLINE_NOT_QUEUED` before any optimistic layer
    /// is installed, so the arguments never reach the queue or the persistence
    /// adapter. A send that gets no reply while the socket is down fails the same
    /// way, with the transport error as its source. It does not wait for a queue
    /// flush or queue behind pending writes, so it may overtake them. For a
    /// credential or a one-time token.
    pub online_only: bool,
    /// Reports the eventual verdict on a queued write.
    pub on_settled: Option<SettledHandler>,
}

impl SubmitOptions {
    /// A write with no optimistic overlay and no precondition.
    pub fn new(function_path: impl Into<String>, args: WireValue) -> Self {
        Self {
            args,
            function_path: function_path.into(),
            mutation_id: None,
            on_settled: None,
            optimistic: None,
            online_only: false,
            optimistic_queries: Vec::new(),
            precondition: None,
            shard_key: None,
        }
    }

    pub fn with_shard_key(mut self, shard_key: impl Into<String>) -> Self {
        self.shard_key = Some(shard_key.into());

        self
    }

    pub fn with_optimistic(mut self, optimistic: SharedTransform) -> Self {
        self.optimistic = Some(optimistic);

        self
    }

    pub fn with_optimistic_query(mut self, function_path: impl Into<String>, args: WireValue, value: WireValue) -> Self {
        self.optimistic_queries.push(OptimisticQuery {
            args,
            function_path: function_path.into(),
            value,
        });

        self
    }
}

/// Builds the coded error a discarded write settles with.
fn coded(code: &str, message: &str) -> ApiError {
    ApiError {
        code: code.to_string(),
        data: None,
        message: message.to_string(),
        transient: false,
        source: None,
        ..ApiError::default()
    }
}

/// The refusal of an online-only write that would be queued. `cause` is the
/// transport failure when the write was sent and got no reply, `None` when it was
/// refused before anything was sent.
fn not_queued(function_path: &str, cause: Option<TransportError>) -> ClientError {
    let message = format!("'{function_path}' is online-only and the connection is not live, so it was not queued");

    ClientError::Api(Box::new(ApiError {
        source: cause,
        ..coded(CODE_OFFLINE_NOT_QUEUED, &message)
    }))
}

impl Client {
    /// Observes every queued write's terminal verdict.
    ///
    /// This is the ONLY report a write restored from durable storage produces —
    /// its original caller did not survive the restart.
    pub fn on_mutation_settled(&mut self, listener: SettledHandler) {
        self.settled_listeners.push(listener);
    }

    /// Writes, sending it now or queueing it until the socket is back.
    ///
    /// It returns as soon as the write is either committed or durably queued. A
    /// queued write's optimistic overlay stays displayed until the replay's
    /// commit cursor is reached by a server frame; a failed one rolls back.
    pub fn submit(&mut self, options: SubmitOptions) -> Result<MutationOutcome, ClientError> {
        if self.closed {
            return Err(ClientError::Api(Box::new(coded(CODE_CLIENT_CLOSED, "client is closed"))));
        }

        let write_id = options.mutation_id.clone().unwrap_or_else(random_id);
        let queue_it = self.send.is_none() && (self.was_ever_connected || self.offline_queue.queue_before_first_connect);

        // Refused before anything is installed, so no overlay outlives the call.
        if queue_it && options.online_only {
            return Err(not_queued(&options.function_path, None));
        }

        let layers = self.apply_optimistic(&options);

        // The optimistic transforms are user code and may drop the socket, so the decision above can be
        // stale. It is taken again now: an online-only write that would queue is refused, and its overlay
        // is rolled back, rather than sent or queued.
        let queue_now = self.send.is_none() && (self.was_ever_connected || self.offline_queue.queue_before_first_connect);

        if queue_now && options.online_only {
            self.rollback_layers(&layers);

            return Err(not_queued(&options.function_path, None));
        }

        if queue_now {
            self.enqueue_write(options, write_id.clone(), layers);

            return Ok(MutationOutcome {
                commit_cursor: None,
                error: None,
                mutation_id: write_id,
                status: MutationStatus::Queued,
                value: WireValue::Null,
            });
        }

        match self.rpc_raw(
            &options.function_path,
            &options.args,
            options.shard_key.as_deref(),
            Some(&write_id),
            None,
            self.auth_token(),
        ) {
            Ok((result, commit_cursor)) => {
                // Confirmed against the write's COMMITTED cursor, so the overlay
                // drops when (or once) a frame at that cursor lands — never on
                // this call's return, which races the socket broadcast. A result
                // that does not decode still committed, so it is reported beside
                // the committed outcome rather than as a failed call.
                self.confirm_layers(&layers, commit_cursor);

                let (value, error) = decode_committed(&result);

                Ok(MutationOutcome {
                    commit_cursor,
                    error,
                    mutation_id: write_id,
                    status: MutationStatus::Committed,
                    value,
                })
            }
            // An online-only write that got no reply while the socket is down is refused
            // as a queued write would have been, the transport failure as its cause. A
            // missing poster is also a `Transport` error, but nothing was attempted, so
            // it is not one; a coded reply and any failure while connected surface as is.
            Err(ClientError::Transport(cause)) if options.online_only && self.send.is_none() && self.has_poster() => {
                self.rollback_layers(&layers);

                Err(not_queued(&options.function_path, Some(TransportError(cause))))
            }
            Err(error) => {
                self.rollback_layers(&layers);

                Err(error)
            }
        }
    }

    /// Restores writes persisted in a prior session and returns their shard keys.
    ///
    /// Open a socket for each returned key and flush it to replay them. A restored
    /// write has no live caller, so its verdict arrives only through
    /// [`Client::on_mutation_settled`].
    pub fn hydrate_offline_queue(&mut self) -> Result<Vec<Option<String>>, ClientError> {
        let (shard_keys, evicted) = self
            .offline_queue
            .hydrate(|raw| decode_wire(raw).map_err(|error| error.to_string()))
            .map_err(ClientError::Transport)?;

        self.report_discarded(evicted);

        Ok(shard_keys)
    }

    /// Replays one shard's queued writes, in order, over HTTP. Call it when that
    /// shard's socket comes back.
    ///
    /// Each write replays under its own idempotency key, so one the server already
    /// committed is de-duplicated rather than applied twice. Per write: success
    /// confirms its optimistic overlay against the ECHOED commit cursor; a coded
    /// verdict is terminal; a transient failure — a raw transport error, or one of
    /// [`TRANSIENT_ERROR_CODES`] — stops the flush and re-queues that write and
    /// every unreplayed one, in order, for the next attempt.
    pub fn flush_offline_queue(&mut self, shard_key: Option<&str>) -> FlushReport {
        let mut report = FlushReport::default();

        // A server that answered "not now" gets waited out. Without this the
        // caller's own reconnect loop replays the identical burst immediately and
        // earns the same 429, indefinitely.
        if let Some(deadline) = self.flush_not_before {
            let now = Instant::now();

            if now < deadline {
                report.retry_after_ms = Some((deadline - now).as_millis() as i64 + 1);

                return report;
            }
        }
        // The consumer's predicates run HERE, never inside the queue: they are the
        // consumer's code, so the queue only ever sees the verdicts.
        let stale: HashSet<String> = self
            .offline_queue
            .items()
            .iter()
            .filter(|item| item.precondition.as_ref().is_some_and(|check| !check()))
            .map(|item| item.id.clone())
            .collect();
        let conflicted = self.offline_queue.drain_conflict(&stale);

        for discarded in &conflicted {
            self.offline_queue.unpersist(&discarded.entry.id);
            report.conflicted.push(discarded.entry.id.clone());
            report.rejected.push(discarded.entry.id.clone());
        }

        self.report_discarded(conflicted);

        let drained = self.offline_queue.drain(|item| same_shard(item.shard_key.as_deref(), shard_key));

        if drained.is_empty() {
            return report;
        }

        // Gated against ONE identity snapshot: a flush is a single authenticated
        // burst, so every write in it runs under one identity — and is SENT with
        // the token snapshotted beside it, never whichever is held when its
        // request goes out. A write whose owner cannot be told (nobody signed in)
        // is HELD: back on the queue in its place, still persisted, unsettled —
        // the reference's "unknown" verdict.
        let current = self.identity_fingerprint();
        let token = self.auth_token().map(str::to_string);
        let order: HashMap<String, usize> = drained.iter().enumerate().map(|(index, entry)| (entry.id.clone(), index)).collect();
        let mut held = Vec::new();
        let mut sendable = Vec::with_capacity(drained.len());

        for entry in drained {
            match replay_identity_verdict(&entry.identity, &current) {
                ReplayVerdict::Match => {
                    sendable.push(entry);

                    continue;
                }
                ReplayVerdict::Unknown => {
                    held.push(entry);

                    continue;
                }
                ReplayVerdict::Mismatch => {}
            }

            self.offline_queue.unpersist(&entry.id);
            report.rejected.push(entry.id.clone());
            self.report_discarded(vec![Discarded {
                code: CODE_OFFLINE_IDENTITY_CHANGED,
                entry,
                message: "offline mutation skipped: auth identity changed before replay",
            }]);
        }

        let encodable = self.encodable_or_settle_terminal(sendable, &mut report);
        let mut leftover = self.replay(encodable, &mut report, token.as_deref());

        // Every write that did not settle goes back to the FRONT once, in the
        // order it was drained, so a held write keeps its place in line.
        leftover.append(&mut held);
        leftover.sort_by_key(|entry| order.get(&entry.id).copied());

        if !leftover.is_empty() {
            report.requeued.extend(leftover.iter().map(|item| item.id.clone()));
            self.offline_queue.requeue(leftover);
        }

        report
    }

    /// Splits gated writes into the ones that can reach the wire and the ones that
    /// never can, settling the latter TERMINALLY.
    ///
    /// A write whose args are outside the wire codec fails deterministically, not
    /// transiently — but a codec error carries no code, so the transient rule
    /// ("anything uncoded is a blip, re-queue it") would retry it on every
    /// reconnect forever: never settling its caller, never rolling back its
    /// overlay, and — because a requeue goes to the FRONT — blocking every write
    /// behind it in the FIFO. Encoding is cheap and the flush is the slow
    /// reconnect path, so it happens up front.
    fn encodable_or_settle_terminal(&mut self, sendable: Vec<QueuedMutation>, report: &mut FlushReport) -> Vec<QueuedMutation> {
        let mut encodable = Vec::with_capacity(sendable.len());

        for entry in sendable {
            let Err(error) = encode_wire(&entry.args) else {
                encodable.push(entry);

                continue;
            };

            self.offline_queue.unpersist(&entry.id);
            self.rollback_layers(&entry.layers);
            report.rejected.push(entry.id.clone());
            self.emit_settled(
                &entry,
                MutationStatus::Rejected,
                WireValue::Null,
                Some(coded(CODE_OFFLINE_WRITE_UNENCODABLE, &format!("offline mutation cannot be encoded: {error}"))),
            );
        }

        encodable
    }

    /// Replays the gated writes with `token`, returning the ones to re-queue, in
    /// order. Re-queuing is the caller's, once, beside the held writes.
    fn replay(&mut self, sendable: Vec<QueuedMutation>, report: &mut FlushReport, token: Option<&str>) -> Vec<QueuedMutation> {
        // A lone write rides the single-call path, which is the proven one. Two
        // or more coalesce into batch round trips — the flaky-reconnect win,
        // where N queued writes cost a handful of hops instead of N.
        if sendable.len() < 2 {
            return self.replay_sequential(sendable, report, token);
        }

        let mut to_requeue: Vec<QueuedMutation> = Vec::new();
        let mut stopped = false;

        for chunk in chunk_batches(sendable) {
            if stopped {
                // A whole-chunk transport failure already happened. Leave every
                // write not yet sent queued, in order, rather than sending on
                // into a connection that just failed.
                to_requeue.extend(chunk);

                continue;
            }

            // Chunks replay sequentially, which is what preserves FIFO across a
            // flush longer than one batch.
            let (requeue, stop) = self.replay_batched(chunk, report, token);

            to_requeue.extend(requeue);
            stopped = stop;
        }

        to_requeue
    }

    /// Replays writes one at a time. FIFO is preserved by the loop itself.
    /// Returns the write that failed transiently and every one after it.
    fn replay_sequential(&mut self, sendable: Vec<QueuedMutation>, report: &mut FlushReport, token: Option<&str>) -> Vec<QueuedMutation> {
        let mut pending = sendable.into_iter();

        while let Some(entry) = pending.next() {
            let outcome = self.rpc_raw(
                &entry.function_path,
                &entry.args,
                entry.shard_key.as_deref(),
                Some(&entry.id),
                entry.client_id.as_deref(),
                token,
            );

            match outcome {
                Ok((result, commit_cursor)) => self.settle_committed(&entry, &result, commit_cursor, report),
                Err(error) if is_transient(&error) => {
                    if let ClientError::Api(inner) = &error {
                        self.note_retry_after(report, inner);
                    }

                    // Nothing after this write may go out ahead of it: replaying
                    // out of order is how a durable queue corrupts the data it
                    // was protecting.
                    let mut requeue = vec![entry];

                    requeue.extend(pending);

                    return requeue;
                }
                Err(error) => {
                    self.offline_queue.unpersist(&entry.id);
                    self.rollback_layers(&entry.layers);
                    report.rejected.push(entry.id.clone());

                    let coded_error = match error {
                        ClientError::Api(inner) => *inner,
                        other => coded("INTERNAL", &other.to_string()),
                    };

                    self.emit_settled(&entry, MutationStatus::Rejected, WireValue::Null, Some(coded_error));
                }
            }
        }

        Vec::new()
    }

    /// Replays one chunk over `POST /_lunora/rpc-batch`.
    ///
    /// The worker forwards the entries to their shard, which dispatches each
    /// through its ordinary single-call path — so per-entry `mutationId`
    /// idempotency and in-order application are inherited from the proven route
    /// rather than re-implemented here.
    ///
    /// Returns the writes to put back and whether the caller should STOP because
    /// the whole chunk failed at the transport level. Re-queuing is the
    /// caller's, once and in order, so a write cannot land twice in the queue.
    fn replay_batched(&mut self, items: Vec<QueuedMutation>, report: &mut FlushReport, token: Option<&str>) -> (Vec<QueuedMutation>, bool) {
        let mut calls = Vec::with_capacity(items.len());

        for (index, item) in items.iter().enumerate() {
            let Ok(encoded) = encode_wire(&item.args) else {
                // Unreachable: `encodable_or_settle_terminal` already partitioned
                // these out. Re-queue rather than drop, so a future codec change
                // cannot silently lose a durable write here.
                return (items, true);
            };

            let mut call = json!({
                "args": encoded,
                "functionPath": item.function_path,
                // The slot this entry's result comes back in.
                "id": index,
                // The same stable key the single-call replay sends, beside the id
                // that namespaces its de-duplication row for an anonymous caller.
                // Per ENTRY, not on the outer request: a batch is one hop, but its
                // entries are dispatched as independent single calls.
                "mutationId": item.id,
                "clientId": item.client_id.clone().unwrap_or_else(|| self.client_id.clone()),
            });

            if let Some(shard_key) = item.shard_key.as_deref().filter(|key| !key.is_empty()) {
                call["shardKey"] = Value::String(shard_key.to_string());
            }

            calls.push(call);
        }

        let Ok((status, body)) = self.rpc_batch(calls, token) else {
            // Transport failure — nothing committed, so retry everything.
            return (items, true);
        };

        if let Some(results) = body.get("results").and_then(Value::as_array) {
            let results = results.clone();

            return (self.settle_batch_slots(items, &results, report), false);
        }

        // No per-slot results: ONE verdict on the whole batch, reached by the
        // rule the single-call path uses. A coded envelope is classified by its
        // code alone, whatever the status; an envelope-less reply by its status
        // (`envelopeless_error`), so a proxy's HTML 413 is the same
        // PAYLOAD_TOO_LARGE the worker's coded one is.
        let error = match body.get("error").filter(|value| value.is_object()) {
            Some(envelope) => batch_slot_error(envelope, "batch rejected"),
            None => envelopeless_error(status),
        };

        // The body was too big, not wrong — every entry in it would have
        // committed alone. Halve and retry; the estimate `chunk_batches` used
        // cannot see the framing the worker actually measured, and only the
        // answer can. A chunk halved down to one write falls through to the
        // terminal verdict below: splitting cannot help it.
        if error.code == CODE_PAYLOAD_TOO_LARGE && items.len() > 1 {
            let mut left = items;
            let right = left.split_off(left.len() / 2);
            let (mut requeue, stop) = self.replay_batched(left, report, token);

            if stop {
                // The left half stopped the flush, so the right half is put back
                // unsent — after it, in order.
                requeue.extend(right);

                return (requeue, true);
            }

            let (right_requeue, stop) = self.replay_batched(right, report, token);

            requeue.extend(right_requeue);

            return (requeue, stop);
        }

        // A shard blip, a rate limit or a reply with no envelope is not a verdict
        // on the batch's contents. Requeue it whole and stop the flush, exactly
        // as the single-call path does for the same answers.
        if api_is_transient(&error) {
            self.note_retry_after(report, &error);

            return (items, true);
        }

        for entry in items {
            self.offline_queue.unpersist(&entry.id);
            self.rollback_layers(&entry.layers);
            report.rejected.push(entry.id.clone());
            self.emit_settled(&entry, MutationStatus::Rejected, WireValue::Null, Some(error.clone()));
        }

        (Vec::new(), false)
    }

    /// Demuxes a batch reply back onto the writes it replayed, in input order,
    /// classifying each slot exactly as [`Client::replay_sequential`] classifies
    /// a whole response. Returns the writes the caller must re-queue.
    fn settle_batch_slots(&mut self, items: Vec<QueuedMutation>, results: &[Value], report: &mut FlushReport) -> Vec<QueuedMutation> {
        let mut by_slot: HashMap<u64, &Value> = HashMap::new();

        for entry in results {
            if let (Some(id), Some(slot)) = (entry.get("id").and_then(Value::as_u64), entry.get("body").filter(|value| value.is_object())) {
                by_slot.insert(id, slot);
            }
        }

        let mut requeue = Vec::new();

        for (index, entry) in items.into_iter().enumerate() {
            let Some(slot) = by_slot.get(&(index as u64)) else {
                // The server never returned this slot. It may or may not have
                // committed, so retry it — the `mutationId` makes that safe.
                requeue.push(entry);

                continue;
            };

            if slot.get("error").is_some_and(|value| !value.is_object()) {
                // An `error` key holding a string, a null, an array or a number
                // is no envelope (§4.2), and a slot carries no HTTP status of
                // its own to classify it by — so nothing readable came back
                // about this entry, which is exactly the position of a slot the
                // server never returned. §4.3 retries that one. Falling through
                // to the commit branch below settled a durable write COMMITTED
                // with a null result and un-persisted it.
                requeue.push(entry);

                continue;
            }

            if let Some(envelope) = slot.get("error").filter(|value| value.is_object()) {
                let error = batch_slot_error(envelope, "request failed");

                // Through the SAME predicate the whole-batch and single-call paths
                // use, never a second code set: a slot's `body` is exactly a §4.2
                // envelope, so a durable write's fate must not depend on which of
                // the three paths carried it. Transient means the server reached
                // no verdict on that entry — it could not reach the shard, or a
                // limiter refused to look — so the write goes back on the queue
                // rather than being reported as failed.
                if api_is_transient(&error) {
                    self.note_retry_after(report, &error);
                    requeue.push(entry);

                    continue;
                }

                self.offline_queue.unpersist(&entry.id);
                self.rollback_layers(&entry.layers);
                report.rejected.push(entry.id.clone());
                self.emit_settled(&entry, MutationStatus::Rejected, WireValue::Null, Some(error));

                continue;
            }

            let commit_cursor = slot.get("commitCursor").and_then(Value::as_i64);

            self.settle_committed(&entry, slot.get("result").unwrap_or(&Value::Null), commit_cursor, report);
        }

        requeue
    }

    /// Settles a write the server COMMITTED, on either replay path.
    ///
    /// The result is decoded FIRST, and a result that does not decode changes
    /// nothing about the verdict: the write committed, and replaying it could
    /// only return the same result, so retrying parks the head of the queue
    /// forever. It settles committed with no value and the decode error attached
    /// (`WIRE_DECODE_FAILED`). Then, in order: the durable record goes, and the
    /// overlay is confirmed BEFORE the caller is told, so the gapless drop is
    /// already in place when the confirming frame lands.
    fn settle_committed(&mut self, entry: &QueuedMutation, result: &Value, commit_cursor: Option<i64>, report: &mut FlushReport) {
        let (value, error) = decode_committed(result);

        self.offline_queue.unpersist(&entry.id);
        self.confirm_layers(&entry.layers, commit_cursor);
        report.committed.push(entry.id.clone());
        self.emit_settled(entry, MutationStatus::Committed, value, error);
    }

    /// Registers both optimistic paths' layers, returning `(subscription id,
    /// layer id)` for each so the write can settle them later.
    fn apply_optimistic(&mut self, options: &SubmitOptions) -> Vec<(String, u64)> {
        let mut applied = Vec::new();

        if let Some(transform) = &options.optimistic {
            let key = args_key(&options.args);
            let ids: Vec<String> = self
                .subscriptions
                .iter()
                .filter(|(_, entry)| matches(entry, &options.function_path, &key, options.shard_key.as_deref()))
                .map(|(id, _)| id.clone())
                .collect();

            for id in ids {
                let Some(entry) = self.subscriptions.get_mut(&id) else {
                    continue;
                };

                // A fresh box per subscription over the SAME closure: the layer
                // keeps the transform rather than the value it first produced, so
                // each one re-derives from its own base on every server frame.
                // Storing the predicted value here instead would turn a rebasing
                // layer into a constant one and lose the whole point.
                let Some(layer_id) = apply_layer(&mut entry.state, shared(transform)) else {
                    continue;
                };

                applied.push((id.clone(), layer_id));

                let displayed = entry.state.last_value.clone();

                entry.publish(displayed);
            }
        }

        for patch in &options.optimistic_queries {
            let key = args_key(&patch.args);
            let ids: Vec<String> = self
                .subscriptions
                .iter()
                .filter(|(_, entry)| matches(entry, &patch.function_path, &key, options.shard_key.as_deref()))
                .map(|(id, _)| id.clone())
                .collect();

            for id in ids {
                let Some(entry) = self.subscriptions.get_mut(&id) else {
                    continue;
                };

                if let Some(layer_id) = apply_layer(&mut entry.state, constant(patch.value.clone())) {
                    applied.push((id.clone(), layer_id));

                    let displayed = entry.state.last_value.clone();

                    entry.publish(displayed);
                }
            }
        }

        applied
    }

    fn confirm_layers(&mut self, layers: &[(String, u64)], commit_cursor: Option<i64>) {
        for (subscription_id, layer_id) in layers {
            let Some(entry) = self.subscriptions.get_mut(subscription_id) else {
                continue;
            };

            if confirm_layer(&mut entry.state, *layer_id, commit_cursor) {
                let displayed = entry.state.last_value.clone();

                entry.publish(displayed);
            }
        }
    }

    /// Unwinds a write's layers, most-recent-first.
    ///
    /// LIFO, not FIFO: layers compose by fold order, so removing an earlier one
    /// first would re-fold the later ones onto a base they never saw.
    fn rollback_layers(&mut self, layers: &[(String, u64)]) {
        for (subscription_id, layer_id) in layers.iter().rev() {
            let Some(entry) = self.subscriptions.get_mut(subscription_id) else {
                continue;
            };

            if rollback_layer(&mut entry.state, *layer_id) {
                let displayed = entry.state.last_value.clone();

                entry.publish(displayed);
            }
        }
    }

    fn enqueue_write(&mut self, options: SubmitOptions, write_id: String, layers: Vec<(String, u64)>) {
        // Bound at enqueue time, so the write can only ever replay as whoever
        // made it.
        let identity = self.identity_fingerprint();
        // Never a substitute value: a record persisted as `args: null` hydrates
        // after a restart as a write that replays SUCCESSFULLY with empty args,
        // which is corruption rather than failure. The queue reports the failed
        // append and keeps the write in memory with its real args, and the next
        // flush settles it terminally.
        let encoded = encode_wire(&options.args).map_err(|error| error.to_string());
        let entry = QueuedMutation {
            args: options.args,
            client_id: Some(self.client_id.clone()),
            function_path: options.function_path,
            id: write_id,
            identity,
            layers,
            live_awaiter: true,
            on_settled: options.on_settled,
            precondition: options.precondition,
            shard_key: options.shard_key,
        };

        let evicted = self.offline_queue.enqueue(entry, encoded);

        self.report_discarded(evicted);
    }

    /// Rolls back and reports every write the queue discarded without sending it.
    ///
    /// Every discard path funnels through here, so an eviction can never drop a
    /// durable write in silence — which matters most for a hydrated record, whose
    /// original caller did not survive the restart.
    pub(crate) fn report_discarded(&mut self, discarded: Vec<Discarded>) {
        for item in discarded {
            self.rollback_layers(&item.entry.layers);
            self.emit_settled(&item.entry, MutationStatus::Rejected, WireValue::Null, Some(coded(item.code, item.message)));
        }
    }

    /// Records a rate limit's delay, and holds the next flush off until it passes.
    fn note_retry_after(&mut self, report: &mut FlushReport, error: &ApiError) {
        let Some(delay) = retry_after_ms(error) else {
            return;
        };

        report.retry_after_ms = Some(delay);

        let deadline = Instant::now() + Duration::from_millis(delay as u64);

        if self.flush_not_before.is_none_or(|current| current < deadline) {
            self.flush_not_before = Some(deadline);
        }
    }

    fn emit_settled(&self, entry: &QueuedMutation, status: MutationStatus, value: WireValue, error: Option<ApiError>) {
        let event = MutationSettled {
            error,
            had_awaiter: entry.live_awaiter,
            mutation_id: entry.id.clone(),
            status,
            value,
        };

        if let Some(handler) = &entry.on_settled {
            handler(&event);
        }

        for listener in &self.settled_listeners {
            listener(&event);
        }
    }
}

/// A committed write's result, or — when THIS client cannot decode it — no value
/// and the coded `WIRE_DECODE_FAILED`. Decided by where the failure arose, never
/// by a code string: a server that answers `WIRE_DECODE_FAILED` refused the write.
fn decode_committed(result: &Value) -> (WireValue, Option<ApiError>) {
    match decode_wire(result) {
        Ok(value) => (value, None),
        Err(error) => (
            WireValue::Null,
            Some(coded(CODE_WIRE_DECODE_FAILED, &format!("committed, but its result does not decode: {error}"))),
        ),
    }
}

/// Rebuilds an [`ApiError`] from a slot's or a batch's error envelope,
/// defaulting the way `parse_rpc_response` does.
fn batch_slot_error(envelope: &Value, fallback: &str) -> ApiError {
    let detail = error_detail(envelope);

    ApiError {
        code: envelope.get("code").and_then(Value::as_str).unwrap_or("INTERNAL").to_string(),
        data: detail.data,
        hint: detail.hint,
        why: detail.why,
        docs_url: detail.docs_url,
        message: envelope.get("message").and_then(Value::as_str).unwrap_or(fallback).to_string(),
        // A coded envelope is a verdict: its code alone decides a replay, as
        // on the single-call path (`crate::client::rpc_result`).
        transient: false,
        source: None,
    }
}

/// A batch entry's contribution to the request body, in bytes.
///
/// The args dominate and are the only part that can be large; the constant covers
/// the entry's fixed keys and the comma joining it to the next one. Encoding twice
/// (here and in [`Client::replay_batched`]) is deliberate — the flush is the slow
/// path, and carrying the encoded form through the chunker would put a second
/// representation of every queued write in memory.
fn entry_bytes(item: &QueuedMutation) -> usize {
    let args = encode_wire(&item.args).map_or(0, |encoded| encoded.to_string().len());

    args + item.function_path.len() + item.id.len() + 160
}

/// Splits a flush into batch bodies the worker will accept.
///
/// By BYTES as well as by count: the worker reads a batch body under a 1 MiB
/// budget and answers `413 PAYLOAD_TOO_LARGE` past it, so 500 writes carrying
/// bytes or long text are one request the server refuses whole. A single write
/// over the budget still forms its own chunk — splitting cannot help it, and
/// [`Client::replay_batched`] settles it on the answer.
///
/// Chunked by hand rather than with `chunks()`, which needs `Clone`: a queued
/// write owns its settle closures and is deliberately move-only.
fn chunk_batches(items: Vec<QueuedMutation>) -> Vec<Vec<QueuedMutation>> {
    let mut chunks: Vec<Vec<QueuedMutation>> = Vec::new();
    let mut current: Vec<QueuedMutation> = Vec::new();
    let mut size = 0;

    for item in items {
        let cost = entry_bytes(&item);

        if !current.is_empty() && (current.len() >= MAX_BATCH_ENTRIES || size + cost > MAX_BATCH_BYTES) {
            chunks.push(std::mem::take(&mut current));
            size = 0;
        }

        size += cost;
        current.push(item);
    }

    if !current.is_empty() {
        chunks.push(current);
    }

    chunks
}

/// How long a rate-limited replay asks to wait, if the envelope said.
///
/// `None` when the server named no delay — the caller then decides its own
/// backoff rather than hammering, which is what [`FlushReport::retry_after_ms`]
/// reports.
pub fn retry_after_ms(error: &ApiError) -> Option<i64> {
    if !RATE_LIMIT_ERROR_CODES.contains(&error.code.as_str()) {
        return None;
    }

    let Some(WireValue::Object(fields)) = &error.data else {
        return None;
    };

    fields.iter().find(|(key, _)| key == "retryAfterMs").and_then(|(_, value)| match value {
        // Clamped: the hint is a number the server chose, and honouring an
        // unbounded one parks a durable queue for as long as it says.
        WireValue::Number(delay) if *delay > 0.0 => Some((*delay as i64).min(MAX_RETRY_AFTER_MS)),
        _ => None,
    })
}

/// Whether a coded server answer left the write still worth replaying: a shard
/// blip, a rate limit, a refused credential (held for the next token), or a
/// reply with no envelope at all.
fn api_is_transient(error: &ApiError) -> bool {
    let code = error.code.as_str();

    error.transient || TRANSIENT_ERROR_CODES.contains(&code) || RATE_LIMIT_ERROR_CODES.contains(&code) || AUTH_REPLAY_ERROR_CODES.contains(&code)
}

/// Whether a failed replay may be retried rather than dropped.
///
/// A transport error is the network, not the server: no verdict was reached, so
/// the write is still good. A CODEC error is the opposite — the value cannot be
/// encoded now and will not encode any better on the next reconnect, so retrying
/// it is a poison loop that also blocks every write behind it. (The flush already
/// weeds those out before the replay loop; this keeps the classification honest
/// for anything the encode pass could not see.)
pub fn is_transient(error: &ClientError) -> bool {
    match error {
        ClientError::Api(inner) => api_is_transient(inner),
        ClientError::Wire(_) => false,
        ClientError::Transport(_) => true,
        ClientError::Refused(_) => false,
    }
}

/// The stable key a subscription is matched on.
///
/// A value the codec cannot encode — or cannot key — yields the empty string,
/// which simply means no optimistic write targets that subscription. Never a
/// wrong match: a write's key is derived the same way, and a write whose args
/// cannot be encoded cannot be sent either.
pub(crate) fn args_key(args: &WireValue) -> String {
    stable_wire_key(args).unwrap_or_default()
}

/// Whether one write's optimistic overlay targets this subscription.
///
/// Shard keys compare through [`same_shard`], so an absent key and an empty one
/// are one shard: a write submitted with `""` must still find the subscription
/// registered without one, or its overlay silently fails to target.
pub(crate) fn matches(entry: &Subscription, function_path: &str, args_key: &str, shard_key: Option<&str>) -> bool {
    entry.function_path == function_path && entry.args_key == args_key && same_shard(entry.shard_key.as_deref(), shard_key)
}
