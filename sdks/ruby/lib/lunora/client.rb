# frozen_string_literal: true

require "json"
require "monitor"
require "uri"

require_relative "delta"
require_relative "key"
require_relative "offline"
require_relative "optimistic"
require_relative "wire"

module Lunora
  RPC_PATH = "/_lunora/rpc"
  # Where a flush of two or more queued writes goes: one hop carrying
  # independent calls.
  RPC_BATCH_PATH = "/_lunora/rpc-batch"
  WS_PATH = "/_lunora/ws"

  # Hard cap on entries in one batch, matching the server's own
  # (+shared/batch-wire.ts+). A Durable Object is single-threaded and replays a
  # batch's entries sequentially, so an unbounded one could pin a shard for tens
  # of thousands of dispatches. A flush with a larger backlog chunks itself.
  MAX_BATCH_ENTRIES = 500

  # Byte budget for one batch body, under the worker's own 1 MiB body cap
  # (+packages/runtime/src/body-readers.ts+). The entry cap alone is blind to
  # size: 500 writes carrying bytes or long text exceed a megabyte, the worker
  # answers 413 PAYLOAD_TOO_LARGE, and a whole-batch coded envelope is terminal
  # for every entry — so a count-only chunker settles 500 durable writes rejected
  # that would each have committed alone. The 64 KiB of headroom covers the
  # request line, the headers and the JSON framing this estimate does not weigh.
  MAX_BATCH_BYTES = 1_048_576 - 65_536

  # The worker's answer to a body over its cap. Coded, so it arrives as a
  # whole-batch envelope — which every other coded envelope is a verdict on every
  # entry, and this one is not.
  PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE"

  # A call the server answered with SUCCESS but whose result does not decode. The
  # call committed; only its value is unreadable, so a queued write settles
  # +committed+ carrying this code instead of being retried forever.
  WIRE_DECODE_FAILED = "WIRE_DECODE_FAILED"

  # Ceiling on a delay this client will actually sit out, matching the browser
  # client's own clamp. A server (or a proxy inventing one) that names an hour
  # would otherwise strand a durable queue for an hour, with no way for the
  # consumer to tell a deliberate backoff from a stuck client.
  MAX_RETRY_AFTER_MS = 60_000
  # How many times in a row a subscribe refused for sending frames too fast is re-sent at the
  # server's hint before the refusal stays reported and nothing more is sent. Any answer to the id
  # restarts the count.
  MAX_RATE_LIMIT_RETRIES = 5

  # How many un-applied poke buffers to retain before evicting the oldest. A
  # buffer is only released at its +pokeEnd+; a socket that drops mid-poke never
  # sends one, so without a bound the abandoned buffers accumulate for the life
  # of the client — one per reconnect, and unbounded against a peer that opens
  # pokes it never closes. Concurrent in-flight pokes number in the low single
  # digits, so this is far above any legitimate working set.
  MAX_PENDING_POKES = 64

  # How many re-sent +subscribe+ frames a reconnect keeps unanswered at once
  # before it waits for a reply. Each one runs its query server-side to build a
  # snapshot, and most land on the one default-shard Durable Object, so an
  # unpaced burst can knock it over (RESUBSCRIBE_CONCURRENCY in
  # packages/client/src/client-tuning.ts, issue #796).
  RESUBSCRIBE_CONCURRENCY = 3

  # Seconds an unanswered re-subscribe holds its slot before the next one goes
  # out without it. A slot no reply ever frees would stop every queued
  # re-subscribe until the next reconnect, which is worse than the burst the
  # pacing avoids.
  RESUBSCRIBE_ACK_TIMEOUT = 10.0

  # A coded error from an RPC error envelope.
  #
  # +transient+ says the call did not reach a verdict: the reply carried no
  # envelope and nothing readable (an edge error page, a WAF block, a proxy). It
  # is set where the body is still in scope, because nothing downstream can
  # recover it: +code+ alone cannot tell an INTERNAL the function returned from
  # the INTERNAL this client synthesises for a body that never came from one. A
  # CODED envelope is never transient by status — its code is the verdict,
  # whatever the HTTP status (see +Client#transient?+).
  #
  # +hint+, +why+ and +docs_url+ are the server's advice for a reader, nil when
  # the envelope carried none or one of the wrong type; a hint sent as a list of
  # lines is one string, the lines joined by a newline.
  class ApiError < StandardError
    attr_reader :code, :data, :transient, :hint, :why, :docs_url

    def initialize(code, message, data = nil, transient = false, hint: nil, why: nil, docs_url: nil)
      super(message)
      @code = code
      @data = data
      @transient = transient
      @hint = hint
      @why = why
      @docs_url = docs_url
    end
  end

  # The CLIENT failed to decode the result of a call the server answered with
  # success, so the call committed. A distinct class, because the replay tells a
  # committed write from a refusal by where the failure arose: a server may send
  # the same public code WIRE_DECODE_FAILED in an envelope, and that is a refusal.
  class ResultDecodeError < ApiError; end

  # A subscription-scoped error the server pushed. +data+ is the wire-decoded
  # +data+ of the frame, +hint+, +why+ and +docs_url+ its advice for a reader;
  # each is nil when the frame carried none, or one of the wrong type.
  SubscriptionError = Struct.new(:code, :message, :data, :hint, :why, :docs_url) do
    # A copy no other listener shares, so one that edits its error changes
    # nothing another hears.
    def copy
      self.class.new(code&.dup, message.dup, Marshal.load(Marshal.dump(data)), hint&.dup, why&.dup, docs_url&.dup)
    end
  end

  # A joined room. Made by +Client#connect_room+; +close+ leaves it and is
  # idempotent, because the unsubscribe it wraps is.
  class Room
    def initialize(client, topic, leave)
      @client = client
      @topic = topic
      @leave = leave
      @closed = false
    end

    # Relay +message+ to the room's other members. False when it was not sent, and
    # nothing is queued: no socket is attached, the room's join is not yet sent on
    # it (see +Client#whisper+), or the room is closed — even while another listener
    # keeps the topic joined.
    def send(message) = !@closed && @client.whisper(@topic, message)

    def close
      @closed = true
      @leave.call
    end
  end

  # What +Client#submit+ did with a write: :committed (it went out and the server
  # answered) or :queued (the socket was down and it was enqueued for replay).
  #
  # This is the deliberate divergence from @lunora/client, whose +mutation()+
  # returns a promise that stays PENDING until a queued write finally replays. A
  # pending promise is a fine thing to hold in a browser event loop and a bad
  # thing to hold on a Ruby thread, so the ports return the outcome immediately
  # and report the eventual verdict through +on_settled+ (per write) or
  # +Client#on_mutation_settled+ (per client). A caller that must not report
  # success early checks +status+.
  MutationOutcome = Struct.new(:status, :mutation_id, :value, :commit_cursor, keyword_init: true) do
    def queued? = status == :queued
  end

  # The terminal verdict on a queued write, once it replays.
  #
  # +had_awaiter+ is false for a write restored from durable storage: the caller
  # that submitted it is gone, so this event is the ONLY report it produces. It
  # is always read from the entry's +live_awaiter+ rather than restated at the
  # settle site, so the two cannot drift apart.
  MutationSettled = Struct.new(:mutation_id, :status, :value, :error, :had_awaiter, keyword_init: true)

  # Everything +Client#submit+ was asked to do with one write.
  #
  # A struct rather than a parameter list threaded through three private methods:
  # a new option is then one field here instead of three signature edits, and the
  # write path reads the same in every port.
  SubmitOptions = Struct.new(
    :function_path, :args, :shard_key, :mutation_id, :optimistic,
    :optimistic_update, :precondition, :on_settled, :online_only,
    keyword_init: true
  )

  # What one +Client#flush_offline_queue+ pass achieved: the ids the server
  # accepted, the ids dropped on a verdict/identity change/stale precondition,
  # the ids left queued for the next reconnect, and the subset of the rejected
  # that failed their precondition.
  # +retry_after_ms+ is how long the server asked the caller to wait before
  # flushing again, when a replay came back rate-limited; nil otherwise. The
  # client enforces it too — a flush inside the window is a no-op — so this is
  # for a caller that schedules its own retry.
  FlushReport = Struct.new(:committed, :rejected, :requeued, :conflicted, :retry_after_ms, keyword_init: true) do
    def self.empty = new(committed: [], conflicted: [], rejected: [], requeued: [])
  end

  module_function

  # A clock that only moves forward, for the rate-limit window. Monotonic, so a
  # wall-clock adjustment cannot strand a queue for hours.
  def monotonic_now = Process.clock_gettime(Process::CLOCK_MONOTONIC)

  # Build the POST /_lunora/rpc body. +shard_key+ is omitted when nil OR empty,
  # which routes to the default shard.
  #
  # Empty is omitted rather than sent: the runtime treats an empty string as a
  # valid NAMED shard with its own Durable Object, while this client treats it as
  # the default one (+same_shard?+). Sending it would flush a write on the
  # default shard's socket and then replay it against a different shard from the
  # subscription its optimistic overlay updated.
  def build_rpc_body(function_path, args = nil, shard_key = nil)
    body = { "args" => encode_wire(args.nil? ? {} : args), "functionPath" => function_path }
    key = normalize_shard_key(shard_key)
    body["shardKey"] = key unless key.nil?
    body
  end

  # Return the decoded result, or raise ApiError.
  #
  # +status+ is required — not defaulted — for correctness: protocol/README.md
  # §4.2 says a non-2xx whose body carries no +error+ envelope surfaces as an
  # INTERNAL transport error. Without it a 502 with body {"message":"..."}
  # returns nil and raises nothing — the caller believes its mutation committed.
  #
  # An +error+ slot that is not an OBJECT is not an envelope either — a proxy's
  # {"error":"bad gateway"} page is the common one — so it falls through to the
  # same INTERNAL/transient verdict rather than being read as one. Read
  # unguarded it raised NoMethodError/TypeError past every ApiError handler the
  # caller has.
  #
  # +body+ is whatever the poster read: the parsed JSON, or the raw text when
  # the response was not JSON. Anything but a JSON object (+null+, +[]+, a
  # string, an HTML page) holds neither a result nor an envelope, and raises the
  # same INTERNAL/transient ApiError rather than the NoMethodError/TypeError that
  # reading it unguarded raised.
  def parse_rpc_response(body, status)
    envelope = body.is_a?(Hash) ? body["error"] : nil

    if envelope.is_a?(Hash)
      data = decode_error_data(envelope["data"])
      # Classified by its CODE alone (+Client#transient?+), whatever the status:
      # a coded 5xx is the server's verdict, and the batch path already read it
      # as one. A status-derived flag made the same reply terminal for a write
      # replayed in a batch and retried forever for one replayed alone.
      raise ApiError.new(envelope.fetch("code", "INTERNAL"), envelope.fetch("message", "request failed"), data, **error_detail(envelope))
    end

    # A 413 is PAYLOAD_TOO_LARGE whatever its body: an edge in front of the
    # worker refuses an oversized body with its own page. Read as generic
    # transport it re-queued a lone write whose replay can only be refused again.
    raise ApiError.new(PAYLOAD_TOO_LARGE, "HTTP 413 without an error envelope") if status == 413

    # No envelope at all, so this body never came from a Lunora function: an edge
    # error page, a WAF block, a proxy. Nothing reached the shard, which makes it
    # transport rather than a verdict — the batch path already classified the
    # identical response that way, and a lone queued write must not be dropped
    # for being alone.
    raise ApiError.new("INTERNAL", "HTTP #{status} without an error envelope", nil, true) unless (200..299).cover?(status)
    raise ApiError.new("INTERNAL", "HTTP #{status} with a body that is not a JSON object", nil, true) unless body.is_a?(Hash)

    decode_result(body["result"])
  end

  # A successful call's result, decoded. One that does not decode raises
  # ResultDecodeError (code WIRE_DECODE_FAILED) rather than the codec's own
  # error, so a caller can tell "committed, value unreadable" from a transport
  # failure — which is what a queued write's replay turns on.
  def decode_result(raw)
    decode_wire(raw)
  rescue WireFormatError => e
    raise ResultDecodeError.new(WIRE_DECODE_FAILED, "result cannot be wire-decoded: #{e.message}")
  end

  # An error envelope's +data+, decoded — or nil when the codec refuses it. The
  # envelope is still the server's coded verdict; letting the codec error
  # escape instead made it an uncoded failure the replay read as transport, and
  # re-queued the write at the head of the queue forever.
  def decode_error_data(raw)
    raw.nil? ? nil : decode_wire(raw)
  rescue WireFormatError
    nil
  end

  # The +hint+, +why+ and +docs_url+ an error envelope or frame carries, as
  # keyword arguments. A field of the wrong type is absent rather than an
  # error: it is advice for a reader, and a malformed one must not hide the
  # code. A hint sent as a list of lines is one string joined by a newline.
  def error_detail(envelope)
    hint = envelope["hint"]
    hint = hint.join("\n") if hint.is_a?(Array) && hint.all?(String)

    {
      hint: hint.is_a?(String) ? hint : nil,
      why: envelope["why"].is_a?(String) ? envelope["why"] : nil,
      docs_url: envelope["docsUrl"].is_a?(String) ? envelope["docsUrl"] : nil
    }
  end

  # The CDC cursor a write committed at, echoed on a mutation's response.
  #
  # nil when the call was a read, or when the shard has CDC off — the degraded
  # case the optimistic engine falls back to one-shot behaviour for.
  def parse_commit_cursor(body)
    cursor = body["commitCursor"]
    cursor.is_a?(Integer) ? cursor : nil
  end

  # +token+ is the session credential (protocol/README.md 5.1, 6). It is sent
  # here, in the first frame, and never in the socket URL.
  def build_connect_frame(client_id = nil, context = nil, token: nil, caps: nil)
    frame = { "id" => "connect", "type" => "connect" }
    frame["caps"] = caps unless caps.nil?
    frame["clientId"] = client_id unless client_id.nil?
    frame["context"] = context unless context.nil?
    frame["token"] = token unless token.nil?
    frame
  end

  def build_subscribe_frame(id, function_path, args = nil, table: nil, since_seq: nil, since_epoch: nil)
    query = {
      "args" => encode_wire(args.nil? ? {} : args),
      "functionPath" => function_path,
      "table" => table || function_path
    }
    query["sinceSeq"] = since_seq unless since_seq.nil?
    query["sinceEpoch"] = since_epoch unless since_epoch.nil?
    { "id" => id, "query" => query, "type" => "subscribe" }
  end

  def build_unsubscribe_frame(id) = { "id" => id, "type" => "unsubscribe" }

  # +since_checkpoint_sig+ is the server's signature over the checkpoint, echoed unchanged: the server resumes only from a
  # checkpoint it signed for this connection's claims and this shape, and re-seeds for anything else.
  def build_shape_subscribe_frame(id, name, args = nil, since_checkpoint: nil, since_epoch: nil, since_checkpoint_sig: nil)
    shape = { "name" => name }
    shape["args"] = encode_wire(args) unless args.nil?
    frame = { "id" => id, "shape" => shape, "type" => "shape_subscribe" }
    frame["sinceCheckpoint"] = since_checkpoint unless since_checkpoint.nil?
    frame["sinceEpoch"] = since_epoch unless since_epoch.nil?
    frame["sinceCheckpointSig"] = since_checkpoint_sig unless since_checkpoint_sig.nil?
    frame
  end

  def build_shape_unsubscribe_frame(id) = { "id" => id, "type" => "shape_unsubscribe" }

  def build_whisper_subscribe_frame(topic) = { "topic" => topic, "type" => "whisper_subscribe" }

  def build_whisper_unsubscribe_frame(topic) = { "topic" => topic, "type" => "whisper_unsubscribe" }

  # +data+ is wire-encoded, as every value is. An unencodable one raises
  # WireFormatError before anything is sent.
  def build_whisper_frame(topic, data) = { "data" => encode_wire(data), "topic" => topic, "type" => "whisper" }

  # The one owner of the re-subscribes a retry hint asked for: the monotonic deadline of each, per
  # query or shape id, and how many TOO_MANY_FRAMES refusals in a row were answered by a re-send,
  # which bounds them. The two end together (+cancel+), so no caller clears one and forgets the
  # other. Only a deadline that fires keeps its count, because the refusal it re-sends has not been
  # answered yet. The client's mutex guards both.
  class RetryBook
    attr_reader :deadlines

    def initialize
      @deadlines = {}
      @refusals = {}
    end

    # The id was answered, unsubscribed or is sent anew.
    def cancel(id)
      @deadlines.delete(id)
      @refusals.delete(id)
    end

    # The socket changed or the client closed.
    def clear
      @deadlines.clear
      @refusals.clear
    end

    # Record a refusal carrying a hint. A rate limit's retries used up leave the refusal reported
    # and drop any pending retry. +armable+ is false when no sender is attached, so a late frame
    # from a detached socket arms nothing.
    def refuse(id, delay, rate_limited, armable)
      if rate_limited
        @refusals[id] = @refusals.fetch(id, 0) + 1
        if @refusals[id] > MAX_RATE_LIMIT_RETRIES
          @deadlines.delete(id)
          return
        end
      end
      @deadlines[id] = Lunora.monotonic_now + delay if armable
    end

    # Put back a retry taken but not sent; a newer hint recorded meanwhile wins.
    def restore(id, deadline)
      @deadlines[id] ||= deadline
    end

    # Remove and return the ids due at +now+, keeping their counts.
    def take_due(now)
      due = @deadlines.select { |_id, deadline| deadline <= now }.keys
      due.each { |id| @deadlines.delete(id) }
      due
    end
  end
  private_constant :RetryBook

  # A Lunora deployment client.
  #
  # The HTTP poster and the socket frame sender are injected rather than
  # assumed, so the conformance suite runs with no network and a consumer keeps
  # its own transport, timeouts and socket library instead of inheriting ours.
  #
  # Safe to share across threads. One lock covers the subscription registry, the
  # shape views, the id counters and the socket sender, because the topology
  # every consumer has is a socket read loop on one thread and application code
  # subscribing on others. Frames and user callbacks are dispatched with the
  # lock RELEASED: +Mutex+ is not reentrant, so a callback that subscribes or a
  # sender that unsubscribes on a write failure would otherwise deadlock.
  class Client
    # One topic's membership on one attached socket. +joined+ is the last frame sent for it
    # (true for a join); a join that raises sets it to nil, since the join may have reached the
    # shard first, so the sender then sends whichever frame the listeners left ask for, and a
    # leave that raises clears it for the same reason (after an unknown join, leaving the topic
    # in the client's owed leaves). One sender at a time: a change made
    # while +writing+ is set only marks the topic, and that sender sends it once its own frame
    # returns. +failed+ stops it repeating a join the socket refused until a listener change
    # asks for it again.
    WhisperMembership = Struct.new(:generation, :joined, :writing, :failed)
    private_constant :WhisperMembership

    # One +whisper_subscribe+ call. +active+ is cleared, under the lock, when it is removed, so a
    # refusal already queued for it is dropped without searching its topic's list. +running+ counts
    # the refusal callbacks running for it, guarded by +@refusal_runs+; its unsubscribe waits for
    # none, so a callback not yet started when the unsubscribe returns never starts. A count, not a
    # lock: a callback may wait on a thread delivering it another refusal.
    WhisperListener = Struct.new(:id, :listener, :on_error, :active, :running)
    private_constant :WhisperListener

    # One attached socket's sender, and the owed whisper leave being sent on it. +draining+ is the
    # thread sending that leave, and then the frames +queued+ behind it: a frame any thread sends on
    # the socket meanwhile is queued and sent after it, in order, since the shard caps the topics a
    # socket may join and the leave may hold the slot a join needs.
    Attachment = Struct.new(:sender, :generation, :draining, :queued)
    private_constant :Attachment

    MEMBERSHIP_FRAMES = %w[whisper_subscribe whisper_unsubscribe].freeze
    private_constant :MEMBERSHIP_FRAMES

    HELD_REPLAY_FRAMES = %w[data delta resume settled].freeze
    private_constant :HELD_REPLAY_FRAMES

    # The bearer token every RPC carries; the next call picks up a new one.
    #
    # Nothing flushes on its own when it changes: call +flush_offline_queue+
    # after setting it, as on a reconnect. That flush is identity-gated, so it
    # cannot send one user's write with the next user's credential.
    def auth_token = @mutex.synchronize { @auth_token }

    # A token names the user it belongs to: it is refused (ArgumentError) unless
    # +identity+ is set first, and a refresh for the same identity keeps the
    # writes queued under it.
    def auth_token=(value)
      deferred = []

      @mutex.synchronize do
        # A token names the user it belongs to, so it is refused without an identity.
        raise ArgumentError, "a token needs its identity: set identity before auth_token" if !value.nil? && @identity.nil?

        @auth_token = value
      end

      run_callbacks(deferred)
    end

    # The WebSocket session credential, sent as +connect.token+ on every socket
    # open. It is not the RPC bearer: +auth_token+ does not change it, and it
    # never rides the socket URL. A new value starts a new credential generation,
    # so a refusal of the old one notifies +on_token_expired+ again.
    def session_token = @mutex.synchronize { @session_token }

    def session_token=(value)
      @mutex.synchronize do
        unless value == @session_token
          @session_token = value
          @credential_generation += 1
        end
      end
    end

    # An opaque, stable, NON-SECRET stamp for whoever is signed in — a user id,
    # not a bearer token. It is persisted alongside every queued write and
    # re-checked before that write replays, so a restart cannot push one user's
    # queued writes as another. It is required while a token is set: a token is
    # refused without one, and clearing it under a token is refused too. Any
    # string is accepted.
    #
    # Read and written under the same mutex the flush snapshots it under, rather
    # than through +attr_accessor+: a consumer setting it from a sign-in handler
    # while the socket thread is mid-flush is the ordinary case, and the write
    # path binds every queued write to whatever it reads here.
    def identity = @mutex.synchronize { @identity }

    # A change FROM a set identity to a different one (a sign-out included)
    # retires what the previous identity left live: every query and shape drops
    # its resume cursor and epoch, and every shape view is emptied and its
    # callback told so with +[]+. Those cursors were the previous identity's
    # position in the changelog and those rows were what IT could see; resuming
    # from them asks the server for a diff against a view this identity never
    # held and splices it onto someone else's rows. A first sign-in and a
    # re-assertion of the same identity evict nothing.
    #
    # The socket is the consumer's, so it is the consumer that reconnects it
    # under the new credential; the resubscribe +resend_subscriptions+ then
    # builds is a cold one.
    def identity=(value)
      deferred = []

      @mutex.synchronize do
        # The identity is not cleared under a token: the token is set to nil first.
        raise ArgumentError, "the identity cannot be cleared while a token is set: set auth_token to nil first" if value.nil? && !@auth_token.nil?

        evict_identity_session(deferred) unless @identity.nil? || @identity == value
        @identity = value
      end

      run_callbacks(deferred)
    end

    # The bearer token stays out of every rendering of the client: +p+, +pp+ and
    # an exception report all go through +inspect+, and the default one lists
    # every instance variable, +@auth_token+ included.
    def inspect = "#<#{self.class.name} url=#{@url.inspect}>"

    # The durable write queue backing +submit+.
    attr_accessor :offline_queue

    # +client_id+ defaults to a FRESH id per client instance, and must: the shard
    # namespaces an anonymous caller's idempotency rows by it
    # (+anon:<clientId>+), so a per-language constant would put every
    # unauthenticated user of this SDK in one key space — two of them submitting
    # the same caller-supplied +mutation_id+ and the second write silently
    # short-circuits to the first user's cached result.
    #
    # Pin one when the queue is DURABLE: a write replays under the id that issued
    # it, which is persisted with the record, and a stable per-device id is what
    # keeps a restarted client's de-duplication namespace the one it wrote under.
    #
    # A token needs its identity here too: +auth_token+ without +identity+ raises
    # ArgumentError, as the setter does.
    def initialize(url, http_post: nil, auth_token: nil, client_id: nil, offline_queue: nil, identity: nil)
      raise ArgumentError, "a token needs its identity: pass identity with auth_token" if !auth_token.nil? && identity.nil?

      @url = url
      @http_post = http_post
      @auth_token = auth_token
      @client_id = client_id || Lunora.random_id
      @offline_queue = offline_queue || OfflineQueue.new
      @identity = identity
      @send = nil
      @subscriptions = {}
      # The re-subscribes a retry hint asked for, per query or shape id. See +retry_due_subscriptions+.
      @retries = RetryBook.new
      # Query ids a reconnect has yet to re-send, in subscribe order, and the ones
      # sent and not yet heard back about, each with the monotonic deadline after
      # which it stops holding a slot. See +resend_subscriptions+.
      # Insertion-ordered ids still to send, a Hash so the per-frame membership test is O(1).
      @resubscribe_queue = {}
      @resubscribe_slots = {}
      # Per query, its last paced re-subscribe frame and whether claiming it lifted a freeze, so a
      # frame queued behind an owed whisper leave keeps the freeze until it goes out; see +write_frame+.
      @paced_resends = {}
      # Paced re-subscribe and cold retry frames another thread's drain has queued, until their writer sees
      # its send return.
      @queued_replays = {}.compare_by_identity
      # Cold retry frames +retry_due_subscriptions+ is writing, so a hand-off to a drain is recorded.
      @retry_frames = {}.compare_by_identity
      # Ids whose paced re-subscribe waits behind an owed whisper leave, not yet handed to the socket.
      @unsent_replays = Set.new
      # Per client: the thread-local count +refusal_callbacks+ reads.
      @refusal_callbacks_key = :"lunora_refusal_callbacks_#{object_id}"
      # Guards each WhisperListener's +running+; taken before +@mutex+, never with it held.
      @refusal_runs = Monitor.new
      @refusal_done = @refusal_runs.new_cond
      # Test seam, nil otherwise: runs as an unsubscribe outside a refusal callback comes to wait for
      # the refusal callbacks running for its listener, before it takes +@refusal_runs+.
      @whisper_leave_awaiting_refusal = nil
      # Set while a +pump_resubscribes+ call drains the queue onto the socket of attach
      # generation +@resubscribe_pump_generation+.
      @resubscribe_pumping = false
      @resubscribe_pump_generation = nil
      @shapes = {}
      @pokes = {}
      @next_id = 0
      @next_shape_id = 0
      @was_ever_connected = false
      # The monotonic instant before which a flush is a no-op, set when a replay
      # came back rate-limited and the envelope named a delay.
      @flush_not_before = 0.0
      @closed = false
      @settled_listeners = []
      # The queues backing every open +stream+, closed by +close+ so a consumer
      # blocked in one returns instead of hanging on a dead client.
      @streams = []
      @session_token = nil
      # Advances each time the session credential changes. A socket records the
      # generation it opened under; a refusal notifies only for the current one.
      @credential_generation = 0
      @socket_generation = nil
      @attach_generation = 0
      @last_notified_generation = nil
      @token_expired_listeners = []
      # Topic => [[listener id, listener, on_error]...], oldest first. A topic is present
      # exactly while it has a listener, and is joined with the server exactly then.
      @whispers = {}
      # Topic => [attach generation, code, message] of the refusal it got. A later
      # listener on the topic sends no join of its own, so it would never hear the
      # verdict without it. Frozen copies, never the error a callback was handed.
      @whisper_refusals = {}
      # Topic => the WhisperMembership its frames have on the attached socket. See
      # +sync_whisper_topic+.
      @whisper_memberships = {}
      # Topics whose join may have reached the attached socket's shard and whose leave raised.
      # Each frame sent on that socket sends the oldest one first; see +write_frame+.
      @owed_whisper_leaves = Set.new
      # Id => query or shape unsubscribe that raised while queued behind an owed whisper leave. Its
      # close had returned, so each frame sent on the socket sends the oldest one first.
      @owed_unsubscribes = {}
      # When +retry_due_subscriptions+ sends what is owed on a socket no frame has carried it on.
      @owed_flush_at = nil
      # [attachment, claim] of the +retry_due_subscriptions+ call writing what that socket owes.
      @owed_flush_claim = nil
      # The attached socket's writer state, which +retry_due_subscriptions+ sends owed frames through.
      @attachment = nil
      @next_listener_id = 0
      @mutex = Mutex.new
    end

    # Open the subscription channel on a freshly opened socket, and mark the
    # client online. The first frame is +connect+ (the client id, +context+ when
    # given, and the session credential when one is set), then a
    # +whisper_subscribe+ for every joined topic. Subscriptions are sent by
    # +resend_subscriptions+ after this returns, so they always follow connect.
    #
    # The lock is released around each send: a sender that calls back into the
    # client (to detach on a write failure, say) must not deadlock. Until connect
    # is out nothing is attached, so no frame can overtake it. A write that
    # raises leaves the client offline and propagates to the caller.
    #
    # It also latches "has connected at least once", which is what the write
    # queue gates on: a write made before the FIRST connect fails fast by
    # default, so a misconfigured endpoint surfaces on the first write instead of
    # silently filling a queue that will never flush.
    #
    # Returns the handler for the frames this socket reads: a lambda taking the raw
    # message, as +handle_frame+ does. Feed it every one. Once the socket is detached
    # or replaced it ignores them (returning nil), so a read loop still draining the
    # old socket cannot apply a stale frame to a subscription the next socket has
    # re-sent.
    def attach_socket(sender, context = nil)
      generation, connect = @mutex.synchronize do
        @send = nil
        @attachment = nil
        discard_held_runs
        @attach_generation += 1
        @retries.clear
        clear_resubscribes
        # The rejoins below hear this socket's own verdicts.
        @whisper_refusals.clear
        # Nothing is joined on the new socket yet: the rejoins below join every topic.
        @whisper_memberships.clear
        # The server dropped the old socket's memberships with it.
        @owed_whisper_leaves.clear
        @owed_unsubscribes.clear
        # Armed for what the old socket owed: what this one owes waits a full ack window.
        @owed_flush_at = nil
        @socket_generation = @credential_generation
        [@attach_generation,
         Lunora.build_connect_frame(@client_id, context, token: @session_token, caps: [Delta::PAGE_DELTA_CAPABILITY])]
      end

      sender.call(connect)

      joins = @mutex.synchronize do
        # A detach, or a newer attach, while connect was in flight supersedes this one: the
        # sender is not installed, so a detach the connect sender made stays in force.
        next nil unless @attach_generation == generation

        attachment = @attachment = Attachment.new(sender, generation, nil, [])
        @send = ->(frame) { write_frame(attachment, frame) }
        @was_ever_connected = true
        # A topic joined while connect was in flight is in this snapshot or sends
        # its own join, because @send is set in the same critical section.
        @whispers.keys
      end

      joins&.each { |topic| sync_whisper_topic(topic, generation) }
      ->(raw) { apply_frame(raw, generation) }
    end

    # Forget the sender, so subsequent writes queue rather than fail, and classify
    # the close that ended the socket. +close_code+ nil means no close frame.
    #
    # A 4001 is token expiry. A 4003 is a refused session credential, unless its
    # reason is exactly "connect deadline" (a socket that never sent connect
    # refused no credential). It notifies +on_token_expired+ once per credential
    # generation, and only for a socket that opened under the generation in force:
    # a socket opened under an earlier one refused a credential no longer used.
    def detach_socket(close_code = nil, reason = nil)
      expired = @mutex.synchronize do
        @send = nil
        @attachment = nil
        discard_held_runs
        @attach_generation += 1
        @retries.clear
        clear_resubscribes
        @whisper_refusals.clear
        @owed_whisper_leaves.clear
        @owed_unsubscribes.clear
        @owed_flush_at = nil
        expiry_notified_by_close?(close_code, reason)
      end

      notify_token_expired if expired
    end

    # Register a listener for token-expiry signals: a 4001 close, a
    # +TOKEN_EXPIRED+ error frame, and a refused session credential. The listener
    # is expected to fetch a fresh credential and assign +session_token+. Returns
    # the handle that unregisters it.
    def on_token_expired(listener)
      id = nil

      @mutex.synchronize do
        @next_listener_id += 1
        id = @next_listener_id
        @token_expired_listeners << [id, listener]
      end

      -> { @mutex.synchronize { @token_expired_listeners.reject! { |entry| entry.first == id } } }
    end

    # Join +topic+ and deliver its whispers to +listener+ (a block). The first
    # listener on a topic joins it with the server, and each attach rejoins every
    # topic. Returns the handle that removes this listener; removing the last one
    # leaves the topic and forgets it.
    #
    # A denied join is silent. +on_error+ receives, as a +SubscriptionError+, the
    # refusals the shard does report: NOT_IMPLEMENTED for a topic its delivery mode
    # cannot serve, and TOO_MANY_WHISPER_TOPICS when the socket has used its 256
    # whisper authorizations (one per distinct topic joined and per distinct
    # non-room topic sent to, since a room send is authorized on each message and
    # takes none; a reconnect resets them), which every joined topic receives. A
    # listener that joins a topic after this socket's NOT_IMPLEMENTED refusal of it
    # is handed that refusal too; TOO_MANY_WHISPER_TOPICS reaches only the
    # listeners registered when it arrives.
    #
    # A join whose send raises takes its listener with it before the error propagates; since the
    # join may have reached the shard, a leave is sent when no listener is left. A
    # join sent for a listener after its call returned (one that waited for a leave in
    # flight) is dropped when it fails, and the topic stays unjoined until the next
    # listener on it, whose call sends the join again, or the next attach.
    def whisper_subscribe(topic, on_error: nil, &listener)
      raise ArgumentError, "whisper_subscribe needs a block" if listener.nil?

      id, refusal, joining, generation, registration = @mutex.synchronize do
        @next_listener_id += 1
        fresh = !@whispers.key?(topic)
        # A join that failed after its caller returned left the topic unjoined with listeners on it.
        joining = fresh || whisper_join_failed?(topic)
        registration = WhisperListener.new(@next_listener_id, listener, on_error, true, 0)
        (@whispers[topic] ||= []) << registration
        # A call that sends the join hears that join's verdict, not one an earlier join got.
        [@next_listener_id, (current_whisper_refusal(topic) unless joining), joining, @attach_generation, registration]
      end

      sync_whisper_topic(topic, generation, id) if joining
      run_callbacks([-> { on_error.call(refusal) }]) if refusal && on_error

      lambda do
        generation = @mutex.synchronize { @attach_generation if leave_whisper_topic(topic, id) }
        # Waits out a refusal being delivered to it on another thread, except from inside one of this
        # client's refusal callbacks: two callbacks closing each other's rooms would wait on each
        # other. The callback already running then may still be running when this returns.
        await_refusal_callbacks(registration) unless refusal_callbacks.positive?
        sync_whisper_topic(topic, generation) if generation
      end
    end

    # Relay +data+ to the other members of +topic+. It is not queued: with no
    # socket attached this returns false and sends nothing. A room topic
    # ("room:<name>") with listeners here also returns false while its join is not
    # yet sent on the attached socket (it waits for a leave in flight, follows a
    # reconnect, or failed): the shard drops a room message from a socket that has
    # not joined the room.
    def whisper(topic, data)
      sender = @mutex.synchronize { @send unless topic.start_with?("room:") && whisper_join_pending?(topic) }
      return false if sender.nil?

      sender.call(Lunora.build_whisper_frame(topic, data))
    end

    # Join the room +name+ (the topic "room:<name>"). A room is never
    # acknowledged, so the returned handle's +send+ may be used at once. +on_error+
    # is +whisper_subscribe+'s.
    def connect_room(name, on_error: nil, &)
      topic = "room:#{name}"
      Room.new(self, topic, whisper_subscribe(topic, on_error: on_error, &))
    end

    def online? = @mutex.synchronize { !@send.nil? }

    # How many writes are waiting for the socket.
    def pending_mutation_count = @mutex.synchronize { @offline_queue.size }

    # Observe every queued write's terminal verdict; returns an unsubscribe.
    #
    # This is the ONLY report a write restored from durable storage produces —
    # its original caller did not survive the restart.
    def on_mutation_settled(listener)
      @mutex.synchronize { @settled_listeners << listener }
      -> { @mutex.synchronize { @settled_listeners.delete(listener) } }
    end

    # Reject every queued write so no caller waits on a dead client, and end
    # every open +stream+ once it has yielded what it already received. Durable
    # storage is untouched: the next session restores those writes.
    def close
      discarded, streams = @mutex.synchronize do
        @closed = true
        # An attach still in flight is superseded, so its sender is never installed after shutdown.
        @attach_generation += 1
        @send = nil
        @attachment = nil
        @retries.clear
        clear_resubscribes
        discard_held_runs
        @owed_whisper_leaves.clear
        @owed_unsubscribes.clear
        @owed_flush_at = nil
        [@offline_queue.clear, @streams.slice!(0..)]
      end

      streams.each(&:close)
      report_discarded(discarded)
    end

    def query(function_path, args = nil, shard_key = nil) = rpc(function_path, args, shard_key, nil)

    # Invoke a mutation over HTTP, right now.
    #
    # This is the direct write path and it raises when the deployment is
    # unreachable. For a write that should survive a dropped socket — queued,
    # replayed in order, optionally with an optimistic overlay — use +submit+.
    def mutation(function_path, args = nil, shard_key = nil, mutation_id: nil)
      rpc(function_path, args, shard_key, mutation_id)
    end

    # Same envelope as a mutation, but never an idempotency key: an action
    # performs external side effects and is not replayed against the shard, so
    # claiming mutation-style de-duplication for it would be a lie.
    def action(function_path, args = nil, shard_key = nil) = rpc(function_path, args, shard_key, nil)

    # +shard_key+ does NOT ride the subscribe frame: the protocol selects a
    # shard per SOCKET, via the +?shard=+ parameter +ws_url+ builds. It is
    # accepted so the generated surface is identical across languages, and it is
    # recorded so a write's optimistic overlay can target the right subscription
    # — this client holds one socket, so it must already be the shard that socket
    # was opened against.
    def subscribe(function_path, args, on_data, on_error = nil, shard_key = nil)
      id = nil

      locked_send do
        @next_id += 1
        id = "sub_#{@next_id}"
        @subscriptions[id] = {
          args: args, args_key: Lunora.stable_wire_key(args.nil? ? {} : args), cursor: nil, epoch: nil,
          function_path: function_path, holds_value: false, on_data: on_data, on_error: on_error, poisoned: false, run: nil,
          shard_key: shard_key,
          state: Optimistic::State.build(nil, on_data.nil? ? [] : [on_data])
        }
        Lunora.build_subscribe_frame(id, function_path, args)
      end

      lambda do
        sender, generation, released = @mutex.synchronize do
          @subscriptions.delete(id)
          @retries.cancel(id)
          @paced_resends.delete(id)
          @unsent_replays.delete(id)
          # Its frame will never be answered now, so the slot it holds goes to the next one.
          [@send, @attach_generation, release_resubscribe_slot(id)]
        end
        next if sender.nil?

        begin
          sender.call(Lunora.build_unsubscribe_frame(id))
        ensure
          # Pumped even after a failed unsubscribe write: the freed slot must not strand the queue.
          pump_resubscribes(sender, generation, raise_errors: false) if released
        end
      end
    end

    # A live query as an +Enumerator+, for +each+ and everything built on it.
    #
    # Each call opens its OWN subscription — at CALL time, so a frame arriving
    # before the first +next+ is not lost — and tears it down when the enumerator
    # is finished with: +break+ out of an +each+, or call +stop+ on the returned
    # unsubscribe. Returns +[enumerator, unsubscribe]+; use +subscribe+ directly
    # when the value outlives one loop.
    #
    # A subscription error is RAISED into the loop rather than yielded, which is
    # what stops a caller mistaking it for data. Backed by a +Thread::Queue+, so
    # a consumer on one thread and the frame dispatcher on another is the normal
    # case rather than a hazard.
    def watch(function_path, args = nil, shard_key = nil)
      values = Thread::Queue.new
      @mutex.synchronize { @streams << values }
      unsubscribe = subscribe(function_path, args, ->(value) { values << [:value, value] },
                              ->(error) { values << [:error, error] }, shard_key)
      # Idempotent: the enumerator calls it when its loop exits, and a caller may
      # call it as well, so the second call must not unsubscribe twice.
      stopped = false
      stop = lambda do
        first = @mutex.synchronize do
          next false if stopped

          stopped = true
        end
        next unless first

        @mutex.synchronize { @streams.delete(values) }
        unsubscribe.call
        # Wakes a consumer blocked in `pop` so `each` returns instead of hanging
        # on a subscription nothing will ever push to again.
        values.close
      end

      enumerator = Enumerator.new do |yielder|
        loop do
          kind, payload = values.pop
          break if kind.nil?
          raise ApiError.new(payload.code || "INTERNAL", payload.message) if kind == :error

          yielder << payload
        end
      ensure
        # A `break` or a raise out of the consumer's loop ends the enumerator here,
        # so the subscription is released without the caller holding `stop`.
        stop.call
      end

      [enumerator, stop]
    end

    # Open a partially-replicated keyed view. +on_rows+ fires once per applied
    # poke with the view's full contents, in insertion order.
    def subscribe_shape(name, args, on_rows, on_error = nil)
      id = nil

      locked_send do
        @next_shape_id += 1
        id = "shape_#{@next_shape_id}"
        @shapes[id] = { args: args, checkpoint: nil, checkpoint_sig: nil, epoch: nil, name: name, on_error: on_error, on_rows: on_rows,
                        rows: {} }
        Lunora.build_shape_subscribe_frame(id, name, args)
      end

      lambda do
        locked_send do
          @shapes.delete(id)
          @retries.cancel(id)
          Lunora.build_shape_unsubscribe_frame(id)
        end
      end
    end

    # Re-subscribe everything — queries AND shape views — after a reconnect,
    # carrying each subscription's resume cursor or checkpoint so the server can
    # skip results that have not changed.
    #
    # Without this the cursor/epoch tracked on every +data+ frame would be
    # write-only state and a reconnect would silently re-seed from scratch.
    # The frames are BUILT under the lock, not merely collected: each one carries
    # a +cursor+ the frame handler writes, so snapshotting the entries and
    # reading their cursors afterwards resends a torn frame.
    #
    # Query subscriptions go out at most +RESUBSCRIBE_CONCURRENCY+ at a time, in
    # subscribe order, as the reference client sends them: each of the rest is
    # sent once the socket's frame handler sees a frame for one already sent, or
    # once +retry_due_subscriptions+ finds one has gone unanswered for
    # +RESUBSCRIBE_ACK_TIMEOUT+ (the deadline is included in
    # +next_subscription_retry_at+). Shape subscriptions all go out here. A write
    # that raises propagates, and the query it failed to send goes back to the
    # front of the queue, so the next reply or due deadline sends it.
    def resend_subscriptions
      sender, generation, shapes = @mutex.synchronize do
        next [nil, nil, []] if @send.nil?

        # Every query frame is built up front, so args that no longer encode raise
        # to the caller here; later in the drain they can only be skipped.
        @subscriptions.each do |id, entry|
          Lunora.build_subscribe_frame(id, entry[:function_path], entry[:args], since_seq: entry[:cursor], since_epoch: entry[:epoch])
        end
        # BOTH registries. A resend that walks only the queries leaves every
        # shape view subscribed to a socket that no longer exists — silently, and
        # for the rest of the process's life. Shapes are not paced.
        shapes = @shapes.map { |id, entry| shape_resubscribe_frame(id, entry) }
        clear_resubscribes
        @resubscribe_queue = @subscriptions.keys.to_h { |id| [id, true] }
        [@send, @attach_generation, shapes]
      end
      return if sender.nil?

      pump_resubscribes(sender, generation, raise_errors: true)
      shapes.each do |frame|
        # A query write above may have replaced the socket, whose own resend sends these.
        break unless @mutex.synchronize { @attach_generation == generation }

        sender.call(frame)
      end
    end

    # Apply one server frame and return its type. Unknown types are ignored,
    # per the protocol's forward-compatibility rule.
    #
    # It applies a frame whatever socket it came from. Frames read from a socket go
    # through the handler +attach_socket+ returned for it instead, which ignores
    # them once that socket is detached or replaced.
    def handle_frame(raw) = apply_frame(raw, nil)

    # Write, sending it now or queueing it until the socket is back.
    #
    # +optimistic+ is the single-query shortcut: the transform is layered onto
    # the subscription registered under the SAME (function_path, args, shard_key)
    # as this write, mirroring @lunora/client's per-call +optimistic+.
    # +optimistic_update+ is the general form — it receives an
    # +Optimistic::LocalStore+ and may patch any number of subscribed queries.
    # Both settle together, against the same commit cursor.
    #
    # +precondition+ is re-evaluated just before a QUEUED write replays; a false
    # verdict drops it (the row it edited was deleted meanwhile) rather than
    # replaying a write that can only fail.
    #
    # +online_only+ is never queued, persisted or replayed. Where a normal write
    # would be queued it raises OfflineError coded OFFLINE_NOT_QUEUED before any
    # optimistic layer is installed, so its arguments never reach the queue or the
    # persistence adapter. It does not wait for a flush or queue behind pending
    # writes, so it may overtake them. For a credential or a one-time token.
    #
    # Returns as soon as the write is either committed or durably queued.
    def submit(function_path, args = nil, shard_key: nil, mutation_id: nil, optimistic: nil,
               optimistic_update: nil, precondition: nil, on_settled: nil, online_only: false)
      options = SubmitOptions.new(
        args: args, function_path: function_path, mutation_id: mutation_id || Lunora.random_id,
        on_settled: on_settled, optimistic: optimistic, optimistic_update: optimistic_update,
        precondition: precondition, shard_key: shard_key, online_only: online_only
      )

      # The consumer's transforms run with the lock RELEASED. Mutex is not
      # reentrant, so one that touches the client it was handed — another submit,
      # +pending_mutation_count+, +identity+ — would otherwise deadlock its own
      # thread.
      planned = plan_optimistic(options)
      deferred = []
      entry = nil

      confirms, rollbacks, evicted = @mutex.synchronize do
        # Checked here rather than on the way in, so a close cannot land between
        # the check and the enqueue and strand the write in a queue that was just
        # emptied.
        raise OfflineError.new(CLIENT_CLOSED, "client is closed") if @closed

        # ONE critical section for the offline decision AND the enqueue: a socket
        # that attaches between the two carries its flush past this write, which
        # then sits in a queue nothing will drain until the next disconnect —
        # after +submit+ has already answered "queued".
        queues_it = @send.nil? && (@was_ever_connected || @offline_queue.queue_before_first_connect)

        # Refused before anything is installed, so no overlay outlives the call.
        if queues_it && options.online_only
          raise OfflineError.new(OFFLINE_NOT_QUEUED, "'#{options.function_path}' is online-only and the connection is not live, so it was not queued")
        end

        handles = Optimistic.install(planned, deferred)
        confirmers = handles.map { |handle| handle.method(:confirm) }
        rollbackers = handles.map { |handle| handle.method(:rollback) }

        next [confirmers, rollbackers, []] unless queues_it

        entry = queued_write(options, confirmers, rollbackers)
        [confirmers, rollbackers, @offline_queue.enqueue(entry)]
      end

      deferred.each(&:call)
      report_discarded(evicted)

      return MutationOutcome.new(mutation_id: options.mutation_id, status: :queued) unless entry.nil?

      # The notifications above are subscriber callbacks, and one may drop the socket. An online-only write that
      # would now queue is refused here, with its overlays rolled back, rather than sent while the shard is down.
      if options.online_only && @mutex.synchronize { @send.nil? && (@was_ever_connected || @offline_queue.queue_before_first_connect) }
        settle_layers([], rollbacks, nil)
        raise OfflineError.new(OFFLINE_NOT_QUEUED, "'#{options.function_path}' is online-only and the connection is not live, so it was not queued")
      end

      begin
        value, commit_cursor = rpc_full(options.function_path, options.args, options.shard_key, options.mutation_id)
      rescue StandardError => e
        settle_layers([], rollbacks, nil)
        # A raw error from the poster is the transport, not a verdict (the replay reads it
        # the same way), so an online-only write that never reached the server while no
        # socket is open is refused rather than surfacing the raw error. An argument the
        # codec refuses never left the process, so it surfaces as itself.
        if options.online_only && !e.is_a?(ApiError) && !e.is_a?(WireFormatError) && !online?
          message = "'#{options.function_path}' is online-only and the connection is not live, so it was not queued"
          raise(OfflineError.new(OFFLINE_NOT_QUEUED, message), cause: e)
        end

        raise
      end

      # Confirmed against the write's COMMITTED cursor, so the overlay drops when
      # (or once) a frame at that cursor lands — never on this call's return,
      # which races the socket broadcast.
      settle_layers(confirms, [], commit_cursor)

      MutationOutcome.new(commit_cursor: commit_cursor, mutation_id: options.mutation_id, status: :committed, value: value)
    end

    # Restore writes persisted in a prior session; returns their shard keys.
    #
    # Open a socket for each returned key and flush it to replay them. A restored
    # write has no live caller, so its verdict arrives only through
    # +on_mutation_settled+ — including one the capacity cap drops here, which is
    # why the eviction is reported rather than left to a per-entry handler a
    # restored record does not have.
    def hydrate_offline_queue
      restored, evicted = @mutex.synchronize { @offline_queue.hydrate }

      report_discarded(evicted)

      restored
    end

    # Replay one shard's queued writes, in order, over HTTP. Call it when that
    # shard's socket comes back.
    #
    # Each write replays under its own idempotency key, so one the server already
    # committed is de-duplicated rather than applied twice. Per write: success
    # confirms its optimistic overlay against the ECHOED commit cursor; a coded
    # verdict is terminal (replaying it would only re-trigger the same failure);
    # a transient failure — a raw transport error, or one of
    # TRANSIENT_ERROR_CODES — stops the flush and re-queues that write and every
    # unreplayed one, in order, for the next attempt.
    #
    # A queued write whose args cannot be wire-encoded is settled terminally
    # first: a codec failure is deterministic, so classifying it as transient
    # would re-queue it on every reconnect forever, never settling its caller,
    # never rolling its overlay back, and — since a requeue goes to the FRONT —
    # blocking every write behind it in the FIFO.
    def flush_offline_queue(shard_key = nil)
      report = FlushReport.empty

      # The token is snapshotted beside the identity it gates on, and every
      # request of this pass is sent with it — never the one held when the
      # request goes out, or a token swapped mid-flush would carry the rest of
      # the pass under the identity the gate judged against the old one.
      queue, current_identity, current_token, remaining = @mutex.synchronize do
        [@offline_queue, identity_fingerprint, @auth_token, @flush_not_before - Lunora.monotonic_now]
      end

      # A server that answered "not now" gets waited out. Without this the
      # caller's own reconnect loop replays the identical burst immediately and
      # earns the same 429, indefinitely.
      if remaining.positive?
        report.retry_after_ms = (remaining * 1000).to_i + 1
        return report
      end

      conflicted = drain_conflicted(queue)

      @mutex.synchronize { conflicted.each { |discarded| queue.unpersist(discarded.entry.id) } }
      conflicted.each do |discarded|
        report.conflicted << discarded.entry.id
        report.rejected << discarded.entry.id
      end
      report_discarded(conflicted)

      drained = @mutex.synchronize { queue.drain { |item| Lunora.same_shard?(item.shard_key, shard_key) } }
      return report if drained.empty?

      held = []

      begin
        gated = gate_identity(queue, drained, current_identity, report, held)

        replay(queue, encodable(queue, gated, report), report, current_token)
      ensure
        # A drained write lives only in this frame until it is settled or
        # re-queued. Should anything unexpected raise out of the replay, put
        # every one that was neither back at the front, in order, before the
        # exception propagates — a flush must never lose a write.
        handled = (report.committed + report.rejected + report.requeued).to_h { |id| [id, true] }
        stranded = drained.reject { |item| handled.key?(item.id) }
        @mutex.synchronize { queue.requeue(stranded) } unless stranded.empty?
        restore_order(queue, drained, report) unless held.empty?
      end
    end

    # Re-subscribe every query (cold) and shape (from its checkpoint) whose retry hint has
    # elapsed, and return how many frames were sent. +now+ is a +Lunora.monotonic_now+ reading.
    # A query's re-subscribe is cold (no resume cursor), since the hint asks for a fresh snapshot;
    # a shape's carries its checkpoint and epoch. While no
    # socket is attached nothing is sent and nothing is dropped: the deadline waits
    # for the next one. A sender that raises stops the batch, and the retries not yet
    # written stay due; a socket change while the batch is sent stops it too.
    #
    # It also frees each slot of +resend_subscriptions+' pacing that has gone
    # unanswered past its deadline, and sends (and counts) the queued
    # re-subscribes that then fit. Those keep their resume cursor.
    #
    # Past the deadline +next_subscription_retry_at+ reports for them, it sends
    # (without counting) the unsubscribes and whisper leaves owed because their write
    # raised, which otherwise wait for the next frame sent on the socket.
    def retry_due_subscriptions(now = Lunora.monotonic_now)
      claim = Object.new
      sender = generation = batch = nil
      sent = unsent = 0
      begin
        Thread.handle_interrupt(Object => :never) do
          claimed = @mutex.synchronize do
            # A call made while another writes what this socket owes (from its sender, or another thread)
            # returns at once: the replies that write hears decide the due retries.
            next nil if @send.nil? || owed_flush_claimed?(@attachment, claim)

            due_at = @owed_flush_at
            # Decided with the drain claimed in one step: a drain under way leaves the deadline as it is,
            # so what it leaves owed is still due, and what it newly owes arms a window of its own.
            owed = claim_owed_flush(@attachment) if due_at && due_at <= now && @attachment
            if owed
              @owed_flush_at = nil
              @owed_flush_claim = [@attachment, claim]
            end
            [@send, @attach_generation, @attachment, owed, due_at]
          end
          next if claimed.nil?

          begin
            # Before the due retries are taken: a reply handled while an owed frame is written (an ack,
            # an applied frame, a terminal error or a newer hint) decides them, and an owed write that
            # raises leaves them pending.
            flush_due_owed(claimed[2], claimed[3], claimed[4]) if claimed[3]
            sender = claimed[0]
            generation = claimed[1]
            # Held outside this block: an interrupt deferred until now lands as it exits, and the rescue
            # below must find the batch to put it back.
            batch = take_due_retries(generation, claim, now)
          ensure
            # Released only once the due retries are taken, so no other call takes them while the owed
            # frames are written.
            @mutex.synchronize { @owed_flush_claim = nil if @owed_flush_claim&.last.equal?(claim) }
          end
        end
        return 0 if batch.nil?

        batch.each_with_index do |(id, frame), index|
          unsent = index
          current, registered = @mutex.synchronize { [@attach_generation == generation, @subscriptions.key?(id) || @shapes.key?(id)] }
          break unless current
          next unless registered

          # Counted in the same step as the write returns: an interrupt let in between would restore a
          # frame already sent, and its retry would send a second cold subscribe. Interrupts are let in
          # only inside the transport call, so a worker blocked there can still be stopped.
          Thread.handle_interrupt(Object => :never) do
            Thread.handle_interrupt(Object => :immediate) { sender.call(frame) }
            sent += 1
            unsent = index + 1
          end
        end
        unsent = batch.size
      ensure
        # An ensure, not a rescue: Thread#kill runs ensure clauses but no rescue. An interrupted write
        # ahead of the frame leaves it unsent too.
        settle_retry_batch(batch, unsent, generation, now) if batch
      end

      # Pumped only now: a slot claimed before a write above raised would keep its
      # slot and lose its freeze without ever going out. A socket attached while the
      # frames above were written has its own pacing, which this run must neither
      # expire nor drain onto the socket it captured.
      current = @mutex.synchronize do
        next false unless @attach_generation == generation

        expire_resubscribe_slots(now)
        true
      end
      return sent unless current

      sent + pump_resubscribes(sender, generation, now, raise_errors: true)
    end

    # The monotonic deadline of the earliest pending retry, paced re-subscribe or owed
    # frame, or nil when none is pending.
    def next_subscription_retry_at
      @mutex.synchronize do
        # Owed frames ride ahead of the next frame sent. On a socket that stays idle they go out one
        # ack window after this is first asked, so a write that keeps raising is not retried in a tight
        # loop. Paying the last of them forgets the deadline; see +drop_paid_owed_deadline+.
        now = Lunora.monotonic_now
        @owed_flush_at ||= now + RESUBSCRIBE_ACK_TIMEOUT unless @owed_unsubscribes.empty? && @owed_whisper_leaves.empty?
        owed = @owed_flush_at
        # A drain under way holds the flush off (see +claim_owed_flush+), so a deadline already passed
        # is reported an ack window on: the caller's timer polls rather than spins, and the deadline
        # itself stays for the first flush once the drain has ended.
        owed = now + RESUBSCRIBE_ACK_TIMEOUT if owed && owed <= now && @attachment&.draining
        [*@retries.deadlines.values, *@resubscribe_slots.values, *owed].min
      end
    end

    private

    # The frame that re-opens a shape view from where it stands: a reconnect's resend and a retry
    # hint's re-send both resume from the checkpoint and epoch the view holds, with the signature that vouches for them.
    def shape_resubscribe_frame(id, shape)
      Lunora.build_shape_subscribe_frame(id, shape[:name], shape[:args], since_checkpoint: shape[:checkpoint], since_epoch: shape[:epoch],
                                                                         since_checkpoint_sig: shape[:checkpoint_sig])
    end

    # Whether a call other than +claim+'s writes what +attachment+ owes. A retired socket's flush, still
    # blocked in its transport, does not hold up the next socket's. Runs with the lock held.
    def owed_flush_claimed?(attachment, claim)
      !@owed_flush_claim.nil? && @owed_flush_claim[0].equal?(attachment) && !@owed_flush_claim[1].equal?(claim)
    end

    # Take the retries due at +now+ and build their cold subscribe frames, or nil when an owed write's
    # sender call closed the client or replaced the socket (whose retries are its own), or when a call
    # that found no flush to make was overtaken by one now writing what is owed, whose replies decide
    # the due retries.
    def take_due_retries(generation, claim, now)
      @mutex.synchronize do
        next nil unless @attach_generation == generation
        next nil if owed_flush_claimed?(@attachment, claim)

        due = @retries.take_due(now)
        due.filter_map do |id|
          entry = @subscriptions[id]
          # A shape view resumes from its checkpoint, as a reconnect's resend does.
          if entry.nil?
            shape = @shapes[id]
            next nil if shape.nil?

            next [id, shape_resubscribe_frame(id, shape)]
          end

          entry[:cursor] = nil
          entry[:epoch] = nil
          frame = Lunora.build_subscribe_frame(id, entry[:function_path], entry[:args])
          @retry_frames[frame] = true
          [id, frame]
        end
      end
    end

    # Forget the paced re-subscribe. Runs with the lock held.
    def clear_resubscribes
      @resubscribe_queue = {}
      @resubscribe_slots.clear
      @paced_resends.clear
      @queued_replays.clear
      @unsent_replays.clear
    end

    # Take the next queued re-subscribe that fits in a free slot, build its frame and
    # claim the slot. Runs with the lock held. Returns +[id, entry, frame, was_poisoned]+,
    # or nil when none fits.
    #
    # The frame is BUILT here, at the moment it goes out, not when it was queued: it
    # reads the cursor and epoch the frame handler writes, and an identity change can
    # clear them while the subscription waits its turn.
    def claim_resubscribe(now)
      while @resubscribe_slots.size < RESUBSCRIBE_CONCURRENCY && !@resubscribe_queue.empty?
        id, = @resubscribe_queue.shift
        entry = @subscriptions[id]
        # Unsubscribed while it waited its turn: nothing to re-send.
        next if entry.nil?

        # Built before any state moves: args the caller mutated into something the
        # wire cannot carry are skipped, rather than stalling the queue behind them.
        frame = begin
          resume = !entry[:snapshot_owed]
          Lunora.build_subscribe_frame(id, entry[:function_path], entry[:args], since_seq: (entry[:cursor] if resume),
                                                                                since_epoch: (entry[:epoch] if resume))
        rescue WireFormatError
          next
        end

        # The replay from the old cursor re-applies the dropped change, and poisons
        # again if it is still unmergeable. Lifted only as its own frame goes out: a
        # subscription still queued is not replaying yet, so a delta reaching it must
        # not move the cursor past the dropped change.
        was_poisoned = entry[:poisoned]
        entry[:poisoned] = false
        entry[:run] = nil
        @resubscribe_slots[id] = now + RESUBSCRIBE_ACK_TIMEOUT
        @paced_resends[id] = [frame, was_poisoned]
        return [id, entry, frame, was_poisoned]
      end
      nil
    end

    # Send the queued re-subscribes that fit in the free slots on the socket of attach
    # generation +generation+, one at a time and with the lock released, and return how
    # many went out. Its slots are dated from the later of +not_before+ and the clock
    # when it starts: a late timer passes the deadline it was armed for, and slots dated
    # from that would already be (nearly) expired and pace nothing.
    #
    # One pump drains a socket's queue at a time. A slot freed while it writes is filled
    # by that pump once the write returns, so the queue goes out in subscribe order
    # however frames and unsubscribes interleave with it, and a caller that finds a pump
    # running returns at once, so a sender that re-enters the client neither deadlocks
    # nor sends out of turn. The generation is checked before every claim, so a pump
    # whose socket was replaced mid-drain writes nothing more to it.
    #
    # A send that raises means the server never saw that replay, so its dropped change
    # is still unapplied and a later delta must not advance the cursor past it: see
    # +restore_unsent_resubscribe+. An interrupt (Thread#raise, Interrupt, Thread#kill)
    # restores it the same way and is always re-raised: left claimed, the replay would never go out
    # on this socket and its hold would drop the query's frames. Off the caller's own
    # resend (+raise_errors+ false) an error is swallowed rather than raised into a frame
    # handler or an unsubscribe.
    def pump_resubscribes(sender, generation, not_before = nil, raise_errors:)
      now = @mutex.synchronize do
        next nil if @attach_generation != generation || (@resubscribe_pumping && @resubscribe_pump_generation == generation)

        @resubscribe_pumping = true
        @resubscribe_pump_generation = generation
        [not_before, Lunora.monotonic_now].compact.max
      end
      return 0 if now.nil?

      sent = 0
      pumping = true
      begin
        # As in +write_frame+, interrupts are let in only inside a transport call: one landing between the
        # claim and the handler below would leave the replay claimed, neither sent nor queued.
        Thread.handle_interrupt(Object => :never) do
          while (item = claim_paced_resubscribe(generation, now))
            delivered = false
            failure = nil
            begin
              transmit(sender, item[2])
              delivered = true
            rescue Exception => e # rubocop:disable Lint/RescueException -- an interrupt restores the replay too, then is re-raised
              failure = e
            ensure
              # In an ensure, since Thread#kill runs ensure clauses but no rescue.
              unless delivered
                restore_paced_resubscribe(item, generation)
                pumping = false
              end
            end
            if failure
              raise failure if raise_errors || !failure.is_a?(StandardError)

              return sent
            end
            sent += 1
            return sent unless unsubscribe_dropped_replay(sender, item, raise_errors)
          end
        end
        pumping = false
      ensure
        # Whatever else ended the drain, the flag is still this pump's to clear.
        @mutex.synchronize { stop_resubscribe_pump(generation) } if pumping
      end
      sent
    end

    # Put back a replay +pump_resubscribes+ claimed but did not send, and stop the pump.
    def restore_paced_resubscribe(item, generation)
      id, entry, frame, = item
      @mutex.synchronize do
        # Poisoned when claimed, or a frame of the old stream was dropped while the replay was held (see
        # +dispatch+), and neither a snapshot nor an identity change since has superseded the change the
        # query lacks.
        frozen = @paced_resends[id]&.first.equal?(frame) && @paced_resends[id][1]
        # Unless the interrupt landed once another thread's drain had queued the replay: sending or
        # restoring it is that drain's job, and its freeze holds until then.
        restore_unsent_resubscribe(id, entry, frame, frozen, generation) unless @queued_replays.delete(frame)
        stop_resubscribe_pump(generation)
      end
    end

    # The replay went out with the lock released, so an unsubscribe on another thread may have reached
    # the socket first; follow it with another, or the server keeps a subscription this client no longer
    # holds. Returns false when that write raised and +raise_errors+ is false.
    def unsubscribe_dropped_replay(sender, item, raise_errors)
      id, entry, frame, = item
      return true if @mutex.synchronize do
        @queued_replays.delete(frame)
        @subscriptions[id].equal?(entry)
      end

      transmit(sender, Lunora.build_unsubscribe_frame(id))
      true
    rescue StandardError
      raise if raise_errors

      false
    end

    # The next re-subscribe for +pump_resubscribes+ to write, or nil once the socket was
    # replaced or nothing fits. The pump is stopped in the same critical section that
    # finds nothing to claim, or a slot freed in between would find it still running and
    # never be filled.
    def claim_paced_resubscribe(generation, now)
      @mutex.synchronize do
        claimed = claim_resubscribe(now) if @attach_generation == generation
        stop_resubscribe_pump(generation) if claimed.nil?
        claimed
      end
    end

    # Runs with the lock held. Only while that socket is current: a newer generation's
    # pump owns the flag otherwise.
    def stop_resubscribe_pump(generation)
      @resubscribe_pumping = false if @attach_generation == generation
    end

    # A failed send's re-subscribe gets its freeze back and returns to the front of the queue, its slot
    # held one more ack window: nothing else pumps the line on a socket that stays open, and the slot's
    # deadline is the retry +next_subscription_retry_at+ reports. A replaced socket's resend owns the
    # queue by then, so nothing happens once the generation has moved on. Runs with the lock held.
    #
    # A frame of the old stream handled while the replay was written can have moved the base and the
    # cursor of a frozen query past the change it lacks, together. Rewound alone, the cursor would no
    # longer describe the base a mutation's confirmation is checked against; left, a resume from it
    # would skip the change. So both stay and the next replay asks for a snapshot. A cursor an identity
    # change cleared meanwhile stays clear the same way.
    def restore_unsent_resubscribe(id, entry, frame, was_poisoned, generation)
      return unless @attach_generation == generation

      if was_poisoned
        entry[:poisoned] = true
        query = frame["query"]
        entry[:snapshot_owed] = true if entry[:cursor] != query["sinceSeq"] || entry[:epoch] != query["sinceEpoch"]
      end
      @unsent_replays.delete(id)
      @resubscribe_slots[id] = Lunora.monotonic_now + RESUBSCRIBE_ACK_TIMEOUT
      @resubscribe_queue = { id => true }.merge(@resubscribe_queue) if @subscriptions[id].equal?(entry)
    end

    # ANY frame bearing a re-sent subscription's id proves the server has taken it
    # off its plate: an +ack+, but equally the +error+ that refuses it or a +data+
    # that overtakes its ack. Releasing here rather than per type keeps an
    # unanticipated frame, or a case that returns early, from stalling the drain.
    # Runs with the lock held; reports whether +id+ held a slot.
    def release_resubscribe_slot(id) # rubocop:disable Naming/PredicateMethod -- a release verb: the boolean reports whether it held a slot
      id.is_a?(String) && !@resubscribe_slots.delete(id).nil?
    end

    # +handle_frame+, ignoring the frame when +generation+ is given and the socket of
    # that attach generation is no longer the attached one.
    def apply_frame(raw, generation)
      return nil if %w[lunora-ping lunora-pong].include?(raw)

      frame = parse_frame(raw)

      # Non-JSON frames are ignored by the client parser, not fatal — and so is
      # JSON that is not an object (+null+, +[]+, +42+): indexing one raised a
      # TypeError out of the socket read loop, ending every subscription on it.
      return nil unless frame.is_a?(Hash)

      deferred = []
      released = false
      sender = current = nil
      kind = @mutex.synchronize do
        # A superseded socket's late frame belongs to subscriptions the next socket has
        # re-sent: applying it would move their cursor, and it would free a slot the new
        # socket's re-subscribe still holds.
        next nil unless generation.nil? || @attach_generation == generation

        # Except a slot held by a replay not yet on the socket, waiting its turn after its send raised or
        # queued behind an owed whisper leave: the frame answers the stream the replay never reached.
        released = !@resubscribe_queue.key?(frame["id"]) && !@unsent_replays.include?(frame["id"]) &&
                   release_resubscribe_slot(frame["id"])
        sender = @send
        current = @attach_generation
        dispatch(frame, deferred)
      end
      # Not this frame's error: raising would end the caller's read loop, and the
      # dead socket's detach starts the next resend anyway.
      pump_resubscribes(sender, current, raise_errors: false) if released && sender
      run_callbacks(deferred)
      kind
    end

    # Forget a retry batch's frames and put its unwritten retries back, unless the socket has changed
    # since (which cancels every retry) or a newer hint or an unsubscribe has decided them. A frame
    # another thread's drain queued before an interrupt reached its writer is that drain's to send or
    # put back.
    def settle_retry_batch(batch, unsent, generation, now)
      @mutex.synchronize do
        handed_off = batch.map do |(_id, frame)|
          @retry_frames.delete(frame)
          @queued_replays.delete(frame)
        end
        next unless @attach_generation == generation

        batch.each_with_index do |(id, _frame), index|
          next if index < unsent || handed_off[index]

          @retries.restore(id, now) if @subscriptions.key?(id) || @shapes.key?(id)
        end
      end
    end

    # The server's retry hint on a query error, in seconds, or nil when it sent no
    # hint this client can honour. Only a JSON number qualifies: +true+ and strings
    # are not, and a hint past the clamp is cut to it.
    def retry_after_seconds(envelope)
      delay = envelope["retryAfterMs"]
      return nil unless delay.is_a?(Numeric) && delay.finite? && delay >= 0

      [delay, MAX_RETRY_AFTER_MS].min / 1000.0
    end

    # Mutate the guarded state, then send the frame the block returns with the
    # lock released. A nil frame sends nothing.
    def locked_send
      frame = nil

      sender = @mutex.synchronize do
        frame = yield
        @send
      end

      sender.call(frame) unless sender.nil? || frame.nil?
    end

    # Runs with the lock held. Anything that calls back into user code is pushed
    # onto +deferred+ for +handle_frame+ to run once it has released the lock.
    def dispatch(frame, deferred)
      kind = frame["type"]
      entry = @subscriptions[frame["id"]]
      # The server answered the subscription, so a retry it was waiting on is moot. A +data+,
      # +delta+, +resume+ or +settled+ cancels it only once applied: one that cannot be applied
      # answers nothing, and the retry's snapshot is what unfreezes the subscription.
      @retries.cancel(frame["id"]) if kind == "ack"
      # A frame of the old stream, handled while the query's replay waits behind an owed write: applied,
      # it would move the base and cursor past the position the replay was built to resume from.
      if HELD_REPLAY_FRAMES.include?(kind) && @unsent_replays.include?(frame["id"])
        # Dropped, it is a change the query lacks: a replay that then fails leaves it frozen, as one
        # poisoned before, so a later frame cannot move the cursor past the gap.
        paced = @paced_resends[frame["id"]]
        paced[1] = true if paced
        return kind
      end

      case kind
      when "ack" then kind
      when "data", "delta" then deliver(entry, frame, kind, deferred)
      when "resume", "settled" then sweep(entry, frame, kind, deferred)
      when "error" then deliver_error(frame, kind, deferred)
      when "whisper" then deliver_whisper(frame, kind, deferred)
      when "complete" then cancel_subscription(entry, kind, deferred)
      when "pokeStart"
        # Evict oldest-first at the cap. A Hash preserves insertion order, so
        # the first key is the oldest buffer; one that old is no longer going to
        # see its +pokeEnd+.
        @pokes.shift while @pokes.size >= MAX_PENDING_POKES
        @pokes[frame["pokeId"]] = { base: frame["baseCheckpoint"], bases: {}, epoch: frame["epoch"], parts: {},
                                    resets: [], sigs: {} }
        kind
      when "pokePart" then buffer_poke_part(frame)
      when "pokeEnd" then apply_poke(frame, deferred)
      else kind
      end
    end

    def parse_frame(raw)
      JSON.parse(raw)
    rescue JSON::ParserError
      nil
    end

    def deliver(entry, frame, kind, deferred)
      # The older of two seeds of one subscription (a re-sent subscribe), landing last: applied, it rolls
      # the value and the resume cursor back. It answers nothing, so a pending retry stays armed.
      return kind if kind == "data" && stale_seed?(entry, frame)

      payload = kind == "data" ? frame["data"] : frame["delta"]

      begin
        value = Lunora.decode_wire(payload)
      rescue WireFormatError => e
        # A run with a frame missing can no longer be completed.
        entry[:run] = nil if entry

        # A refused run frame is a lost row change, like an unmergeable one: freeze so
        # the cursor stays before it, and report once, when the freeze starts.
        if entry && kind == "delta"
          return kind if entry[:poisoned]

          entry[:poisoned] = true
          handler = entry[:on_error]
          notice = SubscriptionError.new(WIRE_DECODE_FAILED, e.message)
          deferred << -> { handler.call(notice) } if handler
          return kind
        end

        # Delivered to the ONE subscription the frame is addressed to, never
        # raised out of +handle_frame+: the caller is a socket read loop, so a
        # raise here ends it and with it every other subscription on this client
        # — one malformed payload silently killing the whole stream.
        return deliver_error(
          { "error" => { "code" => "INVALID_FRAME", "message" => e.message }, "id" => frame["id"] },
          "error", deferred
        )
      end

      if entry
        state = entry[:state]
        is_data = kind == "data"

        # A snapshot is authoritative, so it ends a poisoned run.
        if is_data
          entry[:poisoned] = false
          entry[:snapshot_owed] = false
          entry[:run] = nil
          # It supersedes whatever change was dropped too, so a replay whose write then fails keeps this
          # snapshot's base and cursor together.
          paced = @paced_resends[frame["id"]]
          paced[1] = false if paced
        end

        # Once a row change has been dropped, every later delta is ignored, even
        # one carrying a cursor: advancing would move the resume position past
        # the dropped change and a reconnect would never replay it.
        return kind if entry[:poisoned]

        # A frame that is not a row change replaces the base, so a run held
        # against the old base can no longer commit onto it.
        entry[:run] = nil unless is_data || Delta.mutation_delta?(value)
        held = entry[:run]
        value = Delta.resolve_data_payload(value, is_data, held.nil? ? state.server_base : held)

        # A row change that cannot be merged into the base is never published as
        # the result. This port has no resubscribe-for-snapshot path, so the
        # previous value stays until the next data frame or a resubscribe, and
        # the subscription is poisoned so the cursor stays before the lost change.
        if value.equal?(UNMERGEABLE_DELTA)
          entry[:poisoned] = true
          entry[:run] = nil
          # Reported once, when the freeze starts: an app that stays silent shows a stale list.
          handler = entry[:on_error]
          if handler
            notice = SubscriptionError.new("delta_unmergeable", "row change could not be merged; subscription frozen until a snapshot or resubscribe")
            deferred << -> { handler.call(notice) }
          end
          return kind
        end

        # A frame marked +more+ opens or extends a run: it merges onto the held
        # payload and nothing is published or advanced until the run's last frame,
        # so a drop mid-run resumes from the cursor before the run.
        if !is_data && frame["more"] == true
          entry[:run] = value
          return kind
        end

        entry[:run] = nil
        @retries.cancel(frame["id"])
        advance(entry, frame)
        state.server_base = value
        entry[:holds_value] = true
        state.server_cursor = entry[:cursor] if entry[:cursor].is_a?(Integer)
        # Drop the overlays this frame has caught up with, then RE-FOLD the rest
        # onto the new authoritative base rather than clobbering them: a
        # still-queued write's predicted value has to survive an unrelated delta
        # on the same query.
        Optimistic.drop_confirmed?(state, state.server_cursor)
        Optimistic.notify(state, Optimistic.fold(state.server_base, state.layers), deferred)
      end

      kind
    end

    # A resume/settled frame advances the cursor without a value change — but a
    # write whose result was byte-identical for this query still committed at or
    # under this cursor, so its overlay is confirmed. Sweep here too, not just on
    # data frames, or a no-visible-change write leaves its prediction on screen
    # until some unrelated write happens to produce a data frame — indefinitely
    # on a quiet query. Only re-fold when something was actually dropped.
    def sweep(entry, frame, kind, deferred)
      # A poisoned subscription ignores this frame too: its cursor would move the
      # resume position past the dropped row change.
      return kind if entry && entry[:poisoned]

      # A resume frame replays from the committed cursor, so it drops a held run.
      # A settled frame's cursor sits past the held frames, which are never
      # published: advancing would resume beyond them, so it drops the run, freezes
      # the subscription and holds the cursor and epoch instead.
      if entry && entry[:run]
        entry[:run] = nil
        if kind == "settled"
          entry[:poisoned] = true
          return kind
        end
      end

      if entry
        @retries.cancel(frame["id"])
        advance(entry, frame)
        state = entry[:state]
        state.server_cursor = entry[:cursor] if entry[:cursor].is_a?(Integer)

        Optimistic.notify(state, Optimistic.fold(state.server_base, state.layers), deferred) if Optimistic.drop_confirmed?(state, state.server_cursor)
      end

      kind
    end

    def deliver_error(frame, kind, deferred)
      # Only an OBJECT is an envelope: +"error": 5+ or +[1]+ indexed as one
      # raised a TypeError out of the read loop.
      envelope = frame["error"].is_a?(Hash) ? frame["error"] : {}

      # A token expiry is a session signal. It notifies whether or not the frame
      # names a subscription, and it is never routed to one.
      if envelope["code"] == "TOKEN_EXPIRED"
        deferred << -> { notify_token_expired }
        return kind
      end

      message = [frame["message"], envelope["message"]].find { |text| text.is_a?(String) } || "subscription error"
      error = SubscriptionError.new(envelope["code"], message, Lunora.decode_error_data(envelope["data"]),
                                    *Lunora.error_detail(envelope).values_at(:hint, :why, :docs_url))
      id = frame["id"]

      handlers = [@subscriptions[id]&.fetch(:on_error, nil), @shapes[id]&.fetch(:on_error, nil)]
      handlers.compact.each do |handler|
        deferred << -> { handler.call(error) }
      end
      # Each whisper onError gets its own error, so one that edits it changes nothing another hears.
      if id.nil?
        generation = @attach_generation
        whisper_refused(frame["topic"], error).each do |entry|
          deferred << -> { deliver_whisper_refusal(entry, error.copy, generation) }
        end
      end

      # A hint schedules one re-subscribe of a query (cold) or a shape (from its checkpoint). An error
      # without a usable hint is how the server ends a subscription, so a retry an earlier hint
      # scheduled for it is cancelled rather than sent. A refusal for sending frames too fast is
      # re-sent a bounded number of times in a row, then stays reported.
      if @subscriptions.key?(id) || @shapes.key?(id)
        delay = retry_after_seconds(envelope)
        if delay.nil?
          @retries.cancel(id)
        else
          # A late frame from a detached or closed socket must not arm a retry no sender can fire.
          @retries.refuse(id, delay, envelope["code"] == "TOO_MANY_FRAMES", !@send.nil?)
        end
      end

      kind
    end

    # Make +topic+ joined on the socket of attach +generation+ exactly while it has listeners.
    #
    # Membership sends are serialised per topic and socket, and made with the lock released so a
    # sender that calls back into this client works. A writer already sending takes over any
    # change made meanwhile, so a leave and a join never land in the opposite order to the
    # changes that asked for them: after each send it compares the topic's listeners with the
    # last frame sent and sends again until they agree.
    #
    # The first send is this caller's own, and its error propagates once the topic is put right;
    # a later one is made on behalf of other changes, so its error is dropped. When the first send
    # is listener +id+'s join, a failure takes +id+ with it.
    #
    # As in +write_frame+, interrupts are let in only inside a transport call: a writer claimed and
    # interrupted before its release is installed would keep the topic busy for good.
    def sync_whisper_topic(topic, generation, id = nil, via: nil)
      Thread.handle_interrupt(Object => :never) { write_whisper_topic(topic, generation, id, via) }
    end

    def write_whisper_topic(topic, generation, id, via)
      sender, state = claim_whisper_membership(topic, generation)
      return if sender.nil?

      sender = via || sender

      error = nil
      first = true
      current = nil
      begin
        loop do
          joining = @mutex.synchronize do
            change = whisper_membership_change(topic, state)
            # Ends the turn in the critical section that found nothing to send, so a change made
            # after it finds no writer and sends itself.
            current = release_whisper_membership(topic, state) if change.nil?
            # The refusal kept for an earlier join is not this one's verdict.
            @whisper_refusals.delete(topic) if change
            # Taken before the join is sent, which sends owed leaves ahead of itself.
            if change
              @owed_whisper_leaves.delete(topic)
              drop_paid_owed_deadline
            end
            change
          end
          break if joining.nil?

          failure = send_whisper_membership(topic, sender, state, joining, first ? id : nil)
          error = failure if first
          first = false
        end
      ensure
        current ||= @mutex.synchronize do
          # Unwound (an Interrupt, a Thread#raise, a kill) while sending for changes other callers
          # deferred to this writer: no one else sends them, and what the socket holds is unknown.
          # Owing the leave hands the topic to the owed entry's writer, which sends the leave or the
          # join its listeners then ask for.
          if !first && @attach_generation == state.generation
            state.joined = nil
            @owed_whisper_leaves << topic
          end
          release_whisper_membership(topic, state)
        end
      end
      return if error.nil?

      # The socket attached while the join was sent may have rejoined the topic for the
      # listener the failure just removed.
      begin
        sync_whisper_topic(topic, current) if id && current != generation
      rescue StandardError
        nil
      end
      raise error
    end

    # Marks +topic+'s membership on attach +generation+ as being written and returns
    # [sender, membership], or nil when there is no such socket or a writer is already
    # sending, which then sends this change too.
    def claim_whisper_membership(topic, generation)
      @mutex.synchronize do
        next nil if @send.nil? || @attach_generation != generation

        state = @whisper_memberships[topic]
        state = @whisper_memberships[topic] = WhisperMembership.new(generation, false, false, false) if state.nil? || state.generation != generation
        # A listener change, so a frame the socket refused may be asked for again.
        state.failed = false
        next nil if state.writing

        state.writing = true
        [@send, state]
      end
    end

    # The frame +topic+ needs next, true to join and false to leave, or nil when there is
    # none to send. Runs with the lock held.
    def whisper_membership_change(topic, state)
      joining = @whispers.key?(topic)
      return nil if @attach_generation != state.generation || (state.failed && joining)

      joining == state.joined ? nil : joining
    end

    # Send one membership frame. Returns the error a failed send raised, after taking the
    # listener +id+ (when given) with it.
    def send_whisper_membership(topic, sender, state, joining, id)
      transmit(sender, joining ? Lunora.build_whisper_subscribe_frame(topic) : Lunora.build_whisper_unsubscribe_frame(topic))
      @mutex.synchronize { state.joined = joining }
      nil
    rescue StandardError => e
      @mutex.synchronize do
        if joining
          # The join may have reached the shard before it raised: unknown, so the next turn sends a
          # leave when no listener is left and a join otherwise.
          state.joined = nil
          # Taking the listener is a listener change: the ones left, if any, still need their join.
          state.failed = id.nil?
          leave_whisper_topic(topic, id) if id
        else
          # The leave may have reached the shard before it raised, so the topic counts as left:
          # the next listener sends the join, and a duplicate join is harmless. After a join that
          # may have reached it too, the leave is owed to the socket.
          @owed_whisper_leaves << topic if state.joined.nil? && @attach_generation == state.generation
          state.joined = false
        end
      end
      e
    end

    # Send +frame+ on +attachment+'s socket, the oldest owed whisper leave first. One owed leave per
    # frame, so a leave that keeps raising costs each frame one send; it stays owed and +frame+ is
    # sent anyway, its own outcome being its caller's. While a thread sends that leave and the frames
    # queued behind it, a frame any thread sends on the socket queues behind them, so no caller waits
    # on another's transport code; a whisper is not queued but reported unsent, being ephemeral.
    # Returns false, sending nothing, when the socket was replaced or detached while the leave was
    # sent (the next socket's resend carries what still matters), or when the leave's sender call
    # dropped what +frame+ subscribes.
    def write_frame(attachment, frame)
      # Interrupts are deferred except inside a transport call (+transmit+): one landing between taking
      # a drain or an owed frame and the handler that releases or restores it would leave the socket
      # draining with nobody to release it, or the owed frame neither sent nor owed.
      Thread.handle_interrupt(Object => :never) do
        topic, unsubscribe = @mutex.synchronize { claim_write(attachment, frame) }
        return false if topic == :unsent
        return true if topic == :queued

        begin
          send_claimed_write(attachment, frame, topic, unsubscribe)
        ensure
          finish_drain(attachment) if topic
        end
      end
    end

    # [topic, unsubscribe] for +write_frame+: :queued or :unsent while another writer drains, else the
    # owed leave to send first (claiming the drain) or nil, and the owed unsubscribe or nil. Runs with
    # the lock held.
    def claim_write(attachment, frame)
      if attachment.draining
        return [:unsent, nil] if frame["type"] == "whisper"

        attachment.queued << frame
        hold_freeze(frame)
        # Recorded with the hand-off, for +pump_resubscribes+ to tell from an interrupt landing after it.
        @queued_replays[frame] = true if paced_resend(frame) || @retry_frames.key?(frame)
        return [:queued, nil]
      end
      unsubscribe = @owed_unsubscribes.shift&.last if @attach_generation == attachment.generation
      drop_paid_owed_deadline
      owed = @owed_whisper_leaves.first if @attach_generation == attachment.generation
      attachment.draining = Thread.current if owed
      # A re-subscribe sent behind the leave or the unsubscribe is not out yet: a frame of the old
      # stream handled meanwhile must not move its query's cursor.
      hold_freeze(frame) if owed || unsubscribe
      [owed, unsubscribe]
    end

    # Send +frame+ behind what +claim_write+ found owed; see +write_frame+.
    def send_claimed_write(attachment, frame, topic, unsubscribe) # rubocop:disable Naming/PredicateMethod -- a send verb: the boolean reports whether +frame+ went out
      unless topic
        if unsubscribe
          send_owed_unsubscribe(attachment, unsubscribe)
          # Its sender call may have replaced the socket or dropped what +frame+ subscribes.
          return false unless @mutex.synchronize { still_to_send?(attachment, frame) }
        end
        transmit(attachment.sender, frame)
        return true
      end
      send_owed_unsubscribe(attachment, unsubscribe) if unsubscribe
      send_owed_leave(topic, attachment)
      return false unless @mutex.synchronize { still_to_send?(attachment, frame) }

      transmit(attachment.sender, frame)
      true
    end

    # A transport call, interruptible though its caller defers interrupts: a socket write that blocks
    # can still be stopped, and what the caller took is already covered by the handler that restores it.
    def transmit(sender, frame)
      Thread.handle_interrupt(Object => :immediate) do
        # One deferred until now lands here, before the frame is handed over: Ruby checks for it only at
        # the next method return, by when the transport would have sent the frame.
        Thread.pass if Thread.pending_interrupt?
        sender.call(frame)
      end
    end

    # Send the frames queued during +attachment+'s owed leave, then let other writers in. Held until
    # the queue is empty, so a frame sent meanwhile queues behind them rather than overtaking them.
    # Stops at a retired socket: the next socket's resend carries what still matters.
    def send_queued(attachment)
      in_flight = nil
      loop do
        later, owed, unsubscribe = @mutex.synchronize { next_queued(attachment) }
        break if later.nil?

        in_flight = later
        if owed || unsubscribe
          send_owed_leave(owed, attachment) if owed
          send_owed_unsubscribe(attachment, unsubscribe) if unsubscribe
          wanted = @mutex.synchronize { still_to_send?(attachment, later) if @attach_generation == attachment.generation }
          break if wanted.nil?

          in_flight = nil
          next unless wanted

          in_flight = later
        end
        begin
          transmit(attachment.sender, later)
        rescue StandardError => e
          # Its caller has returned, so the failure is dropped, and what its writer recorded undone.
          queued_frame_failed(attachment, later, e)
        end
        in_flight = nil
      end
    ensure
      release_drain(attachment, in_flight)
    end

    # The cleanup of a drain this thread claimed, installed with the claim and so run with interrupts
    # deferred: they are let in only inside a transport call, once the frame it sends is recorded in
    # flight, and the drain is released even when one lands there.
    def finish_drain(attachment)
      send_queued(attachment)
    ensure
      release_drain(attachment)
    end

    # Let other writers in if +attachment+'s drain is still this thread's. Left by an exception, a
    # Thread#kill or Thread#raise included: this drain sends nothing more of what other callers
    # queued, nor +in_flight+, the frame it held when interrupted.
    def release_drain(attachment, in_flight = nil)
      dropped = @mutex.synchronize do
        next [] unless attachment.draining.equal?(Thread.current)

        attachment.draining = nil
        frames = attachment.queued
        attachment.queued = []
        in_flight ? [in_flight, *frames] : frames
      end
      dropped.each { |frame| queued_frame_failed(attachment, frame) }
    end

    # [frame, owed leave or nil] for the next frame +send_queued+ sends, or nil once there is none.
    # Runs with the lock held.
    def next_queued(attachment)
      return nil unless attachment.draining.equal?(Thread.current)

      frame = nil
      if @attach_generation == attachment.generation
        frame = attachment.queued.shift
        frame = attachment.queued.shift until frame.nil? || frame_still_wanted?(frame)
      end
      if frame.nil?
        # Released in the critical section that found nothing left to send, so a frame queued
        # after it finds no drain and is sent by its own caller.
        attachment.queued.clear
        attachment.draining = nil
        return nil
      end

      # A leave that raised earlier in this queue may hold the slot this join needs, and likewise an
      # unsubscribe the slot a subscribe needs.
      owed = @owed_whisper_leaves.first if frame["type"] == "whisper_subscribe"
      unsubscribe = @owed_unsubscribes.shift&.last if %w[subscribe shape_subscribe].include?(frame["type"])
      drop_paid_owed_deadline
      lift_freeze(frame) unless owed || unsubscribe
      [frame, owed, unsubscribe]
    end

    # Whether +frame+, held back while what goes ahead of it was sent, is still to be sent on
    # +attachment+'s socket; lifts its freeze if so. Only now: a frame of the old stream handled while
    # that write was under way must not move the cursor of a re-subscribe still waiting behind it.
    # Runs with the lock held.
    def still_to_send?(attachment, frame)
      return false unless @attach_generation == attachment.generation && frame_still_wanted?(frame)

      lift_freeze(frame)
      true
    end

    # Claim +attachment+'s drain to send every owed unsubscribe and whisper leave, and return
    # [count, topics] for +send_owed+, or nil while a drain is under way: it sends what is owed ahead of
    # its own frames. The caller defers interrupts until +finish_drain+'s handler is installed. Runs with
    # the lock held.
    def claim_owed_flush(attachment)
      return nil if attachment.draining || @attach_generation != attachment.generation

      # A frame sent meanwhile queues behind these, as behind an owed leave.
      attachment.draining = Thread.current
      [@owed_unsubscribes.size, @owed_whisper_leaves.to_a]
    end

    # Send +count+ owed unsubscribes and the owed leaves of +topics+ once +claim_owed_flush+ claimed them.
    def send_owed(attachment, count, topics)
      # Counted, not drained: one that raises is owed again, at the back.
      count.times do
        unsubscribe = @mutex.synchronize do
          next nil unless @attach_generation == attachment.generation

          taken = @owed_unsubscribes.shift&.last
          drop_paid_owed_deadline
          taken
        end
        break if unsubscribe.nil?

        send_owed_unsubscribe(attachment, unsubscribe)
      end
      topics.each { |topic| send_owed_leave(topic, attachment) }
    end

    # [entry, was_poisoned] when +frame+ is the paced re-subscribe its query waits on, or nil. Runs
    # with the lock held.
    def paced_resend(frame)
      return nil unless frame["type"] == "subscribe"

      paced = @paced_resends[frame["id"]]
      entry = @subscriptions[frame["id"]]
      [entry, paced[1]] if paced && entry && paced[0].equal?(frame)
    end

    def owe_unsubscribe(attachment, frame)
      @mutex.synchronize do
        next unless @attach_generation == attachment.generation
        next if @subscriptions.key?(frame["id"]) || @shapes.key?(frame["id"])

        @owed_unsubscribes[frame["id"]] = frame
      end
    end

    # Owed again when it raises, at the back; its own failure is not the frame's caller's. Restored in
    # an ensure, since Thread#kill runs ensure clauses but no rescue.
    def send_owed_unsubscribe(attachment, frame)
      sent = false
      begin
        transmit(attachment.sender, frame)
        sent = true
      rescue StandardError
        nil
      ensure
        @mutex.synchronize { @owed_unsubscribes[frame["id"]] ||= frame if @attach_generation == attachment.generation } unless sent
      end
    end

    # Send what +claim_owed_flush+ claimed, then release the drain. An interrupt or a kill that cuts the
    # flush short (a write that raises is owed again and does not end it) puts back the deadline it took:
    # what it left owed on +attachment+ was due already, so it does not wait a fresh ack window.
    def flush_due_owed(attachment, owed, due_at)
      flushed = false
      begin
        send_owed(attachment, *owed)
        flushed = true
      ensure
        unless flushed
          @mutex.synchronize do
            next unless @attach_generation == attachment.generation
            next if @owed_unsubscribes.empty? && @owed_whisper_leaves.empty?

            @owed_flush_at ||= due_at
          end
        end
        finish_drain(attachment)
      end
    end

    # Forget the owed-frame deadline once the last owed frame is paid or superseded, so the next debt
    # waits a whole ack window of its own instead of inheriting a deadline that may have passed. One
    # whose write raises is owed again and arms a fresh one. Runs with the lock held.
    def drop_paid_owed_deadline
      @owed_flush_at = nil if @owed_unsubscribes.empty? && @owed_whisper_leaves.empty?
    end

    # Drop the paced re-subscribe slots whose ack deadline has passed, except one whose replay still
    # waits behind an owed whisper leave: no answer to it is late yet. Runs with the lock held.
    def expire_resubscribe_slots(now)
      @resubscribe_slots.each do |id, deadline|
        @resubscribe_slots[id] = now + RESUBSCRIBE_ACK_TIMEOUT if deadline <= now && @unsent_replays.include?(id)
      end
      @resubscribe_slots.delete_if { |_id, deadline| deadline <= now }
    end

    def shape_frame_failed(attachment, frame, cause)
      handler = @mutex.synchronize { @shapes[frame["id"]]&.fetch(:on_error, nil) if @attach_generation == attachment.generation }
      return unless handler

      message = cause ? "shape subscribe was not sent: #{cause.message}" : "shape subscribe was not sent"
      run_callbacks([-> { handler.call(SubscriptionError.new(nil, message)) }])
    end

    # How many of this client's refusal callbacks the calling thread is inside.
    def refusal_callbacks = Thread.current.thread_variable_get(@refusal_callbacks_key) || 0

    # An earlier callback of the same frame, or another thread, may have closed +entry+; it hears
    # nothing after its close. Nor once another socket replaced the one that refused: the listener
    # has joined again on the replacement.
    #
    # Checked and counted in one hold of +@refusal_runs+, which an unsubscribe takes after clearing
    # +active+: no unsubscribe can return between the check and the callback.
    def deliver_whisper_refusal(entry, error, generation)
      counted = @refusal_runs.synchronize do
        next false unless @mutex.synchronize { entry.active && @attach_generation == generation }

        entry.running += 1
      end
      return unless counted

      Thread.current.thread_variable_set(@refusal_callbacks_key, refusal_callbacks + 1)
      begin
        entry.on_error.call(error)
      ensure
        Thread.current.thread_variable_set(@refusal_callbacks_key, refusal_callbacks - 1)
        @refusal_runs.synchronize do
          entry.running -= 1
          @refusal_done.broadcast
        end
      end
    end

    def await_refusal_callbacks(registration)
      @whisper_leave_awaiting_refusal&.call
      @refusal_runs.synchronize { @refusal_done.wait_until { registration.running.zero? } }
    end

    # Freeze a queued re-subscribe's query again until the frame goes out. Runs with the lock held.
    def hold_freeze(frame)
      entry, was_poisoned = paced_resend(frame)
      return unless entry

      @unsent_replays << frame["id"]
      entry[:poisoned] = true if was_poisoned
    end

    # Lift the freeze +hold_freeze+ put back, as +frame+ goes out. Runs with the lock held.
    def lift_freeze(frame)
      entry, was_poisoned = paced_resend(frame)
      return unless entry

      @unsent_replays.delete(frame["id"])
      entry[:poisoned] = false if was_poisoned
    end

    # Undo what the writer of a queued frame that raised recorded: it counted the frame sent. A
    # paced re-subscribe goes back to the front of the line with its freeze, and another query
    # subscribe is due for retry, each as one whose own send raised. A join counts as failed, so
    # whispers to the room are refused until a listener sends it again; a leave is owed, as one that
    # raised in its writer's turn. A later frame of the topic still queued decides the membership
    # instead. A shape whose send raised is not re-sent, so its error callback hears it.
    def queued_frame_failed(attachment, frame, cause = nil)
      kind = frame["type"]
      return shape_frame_failed(attachment, frame, cause) if kind == "shape_subscribe"
      return owe_unsubscribe(attachment, frame) if %w[unsubscribe shape_unsubscribe].include?(kind)

      @mutex.synchronize do
        next unless @attach_generation == attachment.generation

        if kind == "subscribe"
          next unless @subscriptions.key?(frame["id"])

          entry, was_poisoned = paced_resend(frame)
          if entry
            @paced_resends.delete(frame["id"])
            restore_unsent_resubscribe(frame["id"], entry, frame, was_poisoned, attachment.generation)
          else
            # A slot it held would otherwise wait out the ack deadline of a frame never sent.
            @resubscribe_slots.delete(frame["id"])
            @retries.restore(frame["id"], Lunora.monotonic_now)
          end
          next
        end
        next unless MEMBERSHIP_FRAMES.include?(kind)

        topic = frame["topic"]
        next if attachment.queued.any? { |later| later["topic"] == topic && MEMBERSHIP_FRAMES.include?(later["type"]) }

        # Owed even when the writer has dropped the topic's record with its last listener.
        @owed_whisper_leaves << topic if kind == "whisper_unsubscribe"
        state = @whisper_memberships[topic]
        next if state.nil? || state.generation != attachment.generation

        if kind == "whisper_subscribe"
          state.joined = nil
          state.failed = true
        else
          state.joined = false
        end
      end
    end

    # Whether what +frame+ subscribes is still registered. Runs with the lock held.
    def frame_still_wanted?(frame)
      case frame["type"]
      when "subscribe" then @subscriptions.key?(frame["id"])
      when "shape_subscribe" then @shapes.key?(frame["id"])
      else true
      end
    end

    def send_owed_leave(topic, attachment)
      generation = attachment.generation
      state = @mutex.synchronize do
        next nil unless @owed_whisper_leaves.include?(topic) && @attach_generation == generation

        @owed_whisper_leaves.delete(topic)
        drop_paid_owed_deadline
        state = @whisper_memberships[topic]
        state = @whisper_memberships[topic] = WhisperMembership.new(generation, false, false, false) if state.nil? || state.generation != generation
        # Unknown again, so the topic's writer sends the leave, or the join a listener added since
        # asks for, in order with every other membership frame of the topic.
        state.joined = nil
        state
      end
      return if state.nil?

      sent = false
      begin
        # Straight to the socket: through @send it would queue behind itself.
        sync_whisper_topic(topic, generation, via: attachment.sender)
        sent = true
      ensure
        reowe_unsent_leave(topic, state, generation) unless sent
      end
    rescue StandardError
      nil
    end

    # Owe +topic+'s leave again when its write unwound past +send_whisper_membership+'s rescue (an
    # Interrupt, a Thread#raise), which then never recorded it: unless the socket was replaced or
    # another writer has sent its membership frame. Owed even when a listener joined the topic since:
    # that join deferred to the unwound writer, and the owed entry's writer sends it instead.
    def reowe_unsent_leave(topic, state, generation)
      @mutex.synchronize do
        next unless @attach_generation == generation

        current = @whisper_memberships[topic]
        # The unwound writer has released the topic, dropping the record its unknown state left.
        next unless current.nil? || (current.equal?(state) && current.joined.nil?)

        @owed_whisper_leaves << topic
      end
    end

    # Ends a writer's turn and returns the attach generation now. Runs with the lock held.
    def release_whisper_membership(topic, state)
      state.writing = false
      @whisper_memberships.delete(topic) if !state.joined && !@whispers.key?(topic) && @whisper_memberships[topic].equal?(state)
      @attach_generation
    end

    # Whether +topic+'s join on the attached socket failed and nothing has sent it
    # since. Runs with the lock held.
    def whisper_join_failed?(topic)
      state = @whisper_memberships[topic]
      !state.nil? && state.generation == @attach_generation && state.failed && !state.joined
    end

    # Whether +topic+ has listeners but no join sent on the attached socket. A send in
    # flight may be a leave, with the join to follow it. Runs with the lock held.
    def whisper_join_pending?(topic)
      return false unless @whispers.key?(topic)

      state = @whisper_memberships[topic]
      state.nil? || state.generation != @attach_generation || state.writing || !state.joined
    end

    # A fresh copy of the refusal the attached socket gave +topic+, or nil. Runs with
    # the lock held.
    def current_whisper_refusal(topic)
      generation, refusal = @whisper_refusals[topic]
      refusal.copy if generation == @attach_generation
    end

    # Removes the listener +id+ from +topic+, forgetting the topic with its last
    # listener. Returns whether it was the last. Runs with the lock held.
    def leave_whisper_topic(topic, id) # rubocop:disable Naming/PredicateMethod -- removes the listener; the boolean says it was the last
      listeners = @whispers.fetch(topic, [])
      leaving = listeners.find { |entry| entry.id == id }
      return false if leaving.nil?

      leaving.active = false
      remaining = listeners.reject { |entry| entry.equal?(leaving) }
      unless remaining.empty?
        @whispers[topic] = remaining
        return false
      end

      @whispers.delete(topic)
      @whisper_refusals.delete(topic)
      true
    end

    # Whisper frames carry no id. The socket's authorization cap reaches every topic,
    # whether or not the frame names one; NOT_IMPLEMENTED reaches the topic it names,
    # and is kept, as frozen copies, for the listeners that join it later. No other
    # id-less error is a whisper verdict. Returns the listeners with an +on_error+.
    # Runs with the lock held, on a frame of the attached socket.
    def whisper_refused(topic, error)
      entries = if error.code == "TOO_MANY_WHISPER_TOPICS"
                  @whispers.values.flatten(1)
                elsif error.code == "NOT_IMPLEMENTED" && topic.is_a?(String)
                  listeners = @whispers.fetch(topic, [])
                  @whisper_refusals[topic] = [@attach_generation, error.copy] unless listeners.empty?
                  listeners
                else
                  []
                end
      entries.select(&:on_error)
    end

    # A +complete+ frame cancels the subscription WITHOUT dropping it.
    #
    # Deleting the entry took it out of the hash +resend_subscriptions+ walks,
    # so the query froze for the life of the process across every future
    # reconnect, with nothing reported. Fan a cancellation to the listener and
    # leave the registration in place; the next reconnect resubscribes it.
    def cancel_subscription(entry, kind, deferred)
      handler = entry&.fetch(:on_error, nil)

      if handler
        error = SubscriptionError.new("SUBSCRIPTION_CANCELLED", "subscription was cancelled by the server")
        deferred << -> { handler.call(error) }
      end

      kind
    end

    # A whisper goes to its topic's listeners and nobody else. A frame whose topic
    # is not a non-empty string, or whose data will not decode, is dropped here:
    # it must not raise out of the read loop.
    def deliver_whisper(frame, kind, deferred)
      topic = frame["topic"]
      return kind unless topic.is_a?(String) && !topic.empty?

      listeners = @whispers.fetch(topic, [])
      return kind if listeners.empty?

      begin
        value = Lunora.decode_wire(frame["data"])
      rescue WireFormatError
        return kind
      end

      listeners.each { |entry| deferred << -> { entry.listener.call(value) } }
      kind
    end

    # Runs with the lock held. Decides whether this close is a token expiry and,
    # for a refusal, records the generation it notified for. The caller notifies
    # after releasing the lock.
    def expiry_notified_by_close?(close_code, reason)
      return true if close_code == 4001
      return false unless close_code == 4003 && reason != "connect deadline"
      return false unless @socket_generation == @credential_generation && @socket_generation != @last_notified_generation

      @last_notified_generation = @socket_generation
      true
    end

    # Runs the token-expiry listeners outside the lock, so one that assigns
    # +session_token+ does not deadlock. A listener that raises is contained, so
    # the others are still told and the caller's read loop keeps running.
    def notify_token_expired
      listeners = @mutex.synchronize { @token_expired_listeners.map(&:last) }

      listeners.each do |listener|
        listener.call
      rescue StandardError
        nil
      end
    end

    # Whether a +data+ frame is an older seed than the value +entry+ holds. Cursors compare only within
    # one epoch, and only against a value the subscription holds (+nil+ counts): a +resume+ or +settled+
    # can move the cursor before any value arrives.
    def stale_seed?(entry, frame)
      return false if entry.nil? || !entry[:holds_value] || !entry[:cursor].is_a?(Integer)

      cursor = frame["cursor"]
      epoch = frame["epoch"]
      cursor.is_a?(Integer) && epoch.is_a?(String) && epoch == entry[:epoch] && cursor < entry[:cursor]
    end

    def advance(entry, frame)
      return if entry.nil?

      # A cursor that is not an integer is not a cursor: kept verbatim, the next
      # resubscribe asked the server to resume from +"9"+.
      entry[:cursor] = frame["cursor"] if frame["cursor"].is_a?(Integer)
      entry[:epoch] = frame["epoch"] if frame["epoch"].is_a?(String)
    end

    # Parts buffer until pokeEnd: a poke is defined as an atomic batch, so
    # applying them as they arrive would expose a torn view, and a socket
    # dropping mid-poke would leave it permanently half-applied.
    def buffer_poke_part(frame)
      buffer = @pokes[frame["pokeId"]]
      # A part for an unknown poke is dropped — without its pokeStart there is
      # no batch to join, and guessing would apply a fragment of one.
      if buffer
        shape_id = frame["shapeId"]
        patch = frame["rowsPatch"] || []
        # A patch that is not a list is one malformed op, kept so that pokeEnd
        # refuses this shape's part whole rather than raising here.
        patch = [patch] unless patch.is_a?(Array)
        buffer[:parts][shape_id] = (buffer[:parts][shape_id] || []) + patch
        # The checkpoint the server computed this diff against: the part's own,
        # else the poke's.
        base = frame["baseCheckpoint"].nil? ? buffer[:base] : frame["baseCheckpoint"]
        buffer[:bases][shape_id] = base unless base.nil?
        buffer[:sigs][shape_id] = frame["checkpointSig"] if frame["checkpointSig"].is_a?(String)
        # A shape gets at most one part per poke, but record the flag sticky
        # (never cleared) so a server that splits a seed across parts still
        # replaces the view rather than merging into it.
        buffer[:resets] << shape_id if frame["reset"] == true
      end
      "pokePart"
    end

    def apply_poke(frame, deferred)
      buffer = @pokes.delete(frame["pokeId"])
      return "pokeEnd" if buffer.nil?

      buffer[:parts].each do |shape_id, operations|
        shape = @shapes[shape_id]
        next if shape.nil?

        # Every row is decoded BEFORE the view is touched, so a poke applies to
        # a shape whole or not at all. Clearing for a reset and then raising on
        # a bad row left the view torn (or empty) with nothing reported; skipping
        # the row advanced the checkpoint past a row it never held, so no resume
        # would ever send it again. Refused, the view, checkpoint and epoch stay
        # exactly as they were and the shape's error callback is told.
        begin
          decoded = decode_row_ops(operations)
        rescue WireFormatError => e
          deliver_error({ "error" => { "code" => WIRE_DECODE_FAILED, "message" => e.message }, "id" => shape_id },
                        "error", deferred)
          next
        end

        next if reseed_on_gap?(shape_id, shape, buffer, deferred)

        # A reset part carries the shape's COMPLETE membership, so it REPLACES
        # the view rather than patching it. Merging one keeps every row that left
        # the shape while this client was away: a (re)seed is inserts-only, so
        # nothing already held can ever be removed by it, and the stale row
        # renders for the life of the client. Nothing else on the wire says so —
        # a retention re-seed keeps the epoch, and most pokes carry no
        # +baseCheckpoint+ either.
        shape[:rows].clear if buffer[:resets].include?(shape_id)

        decoded.each { |operation| apply_row_op(shape, operation) }
        if frame["checkpoint"].is_a?(Integer)
          shape[:checkpoint] = frame["checkpoint"]
          # The signature vouches for this checkpoint alone: a poke that carries none leaves nothing to echo.
          shape[:checkpoint_sig] = buffer[:sigs][shape_id]
        end
        shape[:epoch] = frame["epoch"] if frame["epoch"].is_a?(String)
        emit_shape_rows(shape, deferred)
      end

      "pokeEnd"
    end

    # Drop the view and re-subscribe it cold when this poke was computed against
    # a position the view is not at; returns whether it did.
    #
    # An epoch mismatch means the changelog forked since the view last applied;
    # a base mismatch means the diff starts from a checkpoint the view never
    # reached (a refused or dropped poke). Splicing the ops onto the view anyway
    # lost the refused rows for good. A reset part is exempt: it carries the
    # complete membership and replaces the view on its own.
    def reseed_on_gap?(shape_id, shape, buffer, deferred)
      return false if buffer[:resets].include?(shape_id)

      base = buffer[:bases][shape_id]
      epoch_forked = !buffer[:epoch].nil? && !shape[:epoch].nil? && buffer[:epoch] != shape[:epoch]
      base_diverged = !base.nil? && !shape[:checkpoint].nil? && shape[:checkpoint] != base
      return false unless epoch_forked || base_diverged

      shape[:rows].clear
      shape[:checkpoint] = nil
      shape[:checkpoint_sig] = nil
      shape[:epoch] = nil
      emit_shape_rows(shape, deferred)

      sender = @send
      frame = Lunora.build_shape_subscribe_frame(shape_id, shape[:name], shape[:args])
      deferred << -> { sender.call(frame) } unless sender.nil?
      true
    end

    # Queue +on_rows+ with the view's current contents.
    #
    # Snapshotted under the lock, for the same reason the resend frames are built
    # under it: the callback must see the view THIS change produced, not whatever
    # a later one leaves behind while it is queued.
    def emit_shape_rows(shape, deferred)
      handler = shape[:on_rows]
      return if handler.nil?

      # A Hash iterates in insertion order and keeps a re-upserted key where it was, which is the
      # view's order; a parallel key array would make every delete a linear scan.
      rows = shape[:rows].values
      deferred << -> { handler.call(rows) }
    end

    # A shape part's row ops with every value decoded, or a WireFormatError for
    # the first op that is not an object or whose value does not decode.
    def decode_row_ops(operations)
      operations.map do |operation|
        raise WireFormatError, "wire-codec: malformed row op in a poke" unless operation.is_a?(Hash)
        next operation if operation["op"] == "delete" || operation["value"].nil?

        operation.merge("value" => Lunora.decode_wire(operation["value"]))
      end
    end

    # Apply one already-decoded row op.
    def apply_row_op(shape, operation)
      key = operation["key"]

      if operation["op"] == "delete"
        shape[:rows].delete(key)
        return
      end

      # A value-less upsert is membership-only; it must not blank an existing row.
      return if operation["value"].nil?

      shape[:rows][key] = operation["value"]
    end

    # Held frames are never committed, so any teardown of the socket they arrived
    # on just forgets them. Runs with the lock held.
    def discard_held_runs
      @subscriptions.each_value { |entry| entry[:run] = nil }
    end

    # Retire the previous identity's session; see +identity=+. Runs with the
    # lock held, so the shape callbacks are queued onto +deferred+.
    def evict_identity_session(deferred)
      # A replay of the previous identity that fails resumes from nothing: its query is rebuilt cold.
      @paced_resends.each_value { |paced| paced[1] = false }
      @subscriptions.each_value do |entry|
        entry[:cursor] = nil
        entry[:epoch] = nil
        entry[:poisoned] = false
        entry[:run] = nil
        # A cached base belongs to the previous identity; a row change must not merge into it.
        entry[:state].server_base = nil
        entry[:holds_value] = false
        # And what the subscriber displays is that identity's rows, so it is blanked until the new
        # identity's snapshot arrives. Its pending layers go too: a constant override built from its rows
        # would otherwise fold onto the blank and keep displaying them. A handle whose layer is gone
        # settles as a no-op.
        entry[:state].layers.clear
        Optimistic.notify(entry[:state], nil, deferred)
      end

      @shapes.each_value do |shape|
        shape[:rows].clear
        shape[:checkpoint] = nil
        shape[:checkpoint_sig] = nil
        shape[:epoch] = nil
        emit_shape_rows(shape, deferred)
      end
    end

    # Run callbacks queued while the lock was held, each guarded: one consumer
    # callback that raises must not stop the others (another shape's rows, a
    # subscription's error) from being delivered, nor end the socket read loop
    # +handle_frame+ is called from.
    def run_callbacks(deferred)
      deferred.each do |callback|
        callback.call
      rescue StandardError
        nil
      end
    end

    def rpc(function_path, args, shard_key, mutation_id)
      rpc_full(function_path, args, shard_key, mutation_id).first
    end

    # One round-trip, returning [result, commit_cursor].
    #
    # The cursor is what gates an optimistic overlay's removal, so it has to
    # survive the call rather than be discarded by +parse_rpc_response+.
    # +client_id+ overrides this session's, so a replayed write namespaces
    # server-side under the id that ISSUED it.
    def rpc_full(function_path, args, shard_key, mutation_id, client_id = nil)
      status, body = post_rpc(function_path, args, shard_key, mutation_id, client_id)
      [Lunora.parse_rpc_response(body, status), Lunora.parse_commit_cursor(body)]
    end

    # The bare round-trip, returning the poster's [status, body] unread. +token+
    # is the bearer to send: the one held now, unless a replay passes the token
    # its identity gate judged the pass against.
    def post_rpc(function_path, args, shard_key, mutation_id, client_id = nil, token = @auth_token)
      raise ApiError.new("INTERNAL", "no http_post configured") if @http_post.nil?

      headers = { "content-type" => "application/json" }
      headers["authorization"] = "Bearer #{token}" if token

      if mutation_id
        headers["x-lunora-mutation-id"] = mutation_id
        # Rides WITH the idempotency key, never alone. An anonymous caller has no
        # server-minted user id, so the shard namespaces its de-duplication rows
        # by this client id instead; without one every anonymous client shares a
        # single key space and a colliding mutation id suppresses another
        # client's write.
        headers["x-lunora-client-id"] = client_id || @client_id
      end

      @http_post.call(join_url(RPC_PATH), headers, JSON.generate(Lunora.build_rpc_body(function_path, args, shard_key)))
    end

    # The socket URL: the origin with its scheme swapped, plus the shard and,
    # when given, the admin +ticket+ as +?token=+. The session credential is
    # never a URL parameter: it goes in +build_connect_frame+'s +token:+.
    #
    # An empty shard key is omitted, for the reason +build_rpc_body+ gives: to
    # the runtime it names its own shard, to this client it is the default one.
    def ws_url(shard_key = nil, ticket = nil)
      endpoint = join_url(WS_PATH).sub(%r{\Ahttps://}, "wss://").sub(%r{\Ahttp://}, "ws://")
      params = []
      shard_key = Lunora.normalize_shard_key(shard_key)
      params << "shard=#{URI.encode_www_form_component(shard_key)}" unless shard_key.nil?
      params << "token=#{URI.encode_www_form_component(ticket)}" unless ticket.nil?
      return endpoint if params.empty?

      "#{endpoint}#{endpoint.include?("?") ? "&" : "?"}#{params.join("&")}"
    end

    def join_url(path) = "#{@url.sub(%r{/\z}, "")}#{path}"

    # --- Offline-capable writes ------------------------------------------

    # Drop the queued writes whose precondition no longer holds.
    #
    # The predicates are the CONSUMER's, so they are evaluated with the lock
    # RELEASED; only the drain that acts on their verdicts runs under it.
    def drain_conflicted(queue)
      pending = @mutex.synchronize { queue.items }
      failed = pending.select { |item| !item.precondition.nil? && !item.precondition.call }
      return [] if failed.empty?

      @mutex.synchronize { queue.drain_conflict(failed.map(&:id)) }
    end

    # Partition already-drained writes by the identity gate: the sendable ones
    # are returned, the ones stamped under another identity are rejected, and
    # the ones whose owner cannot be told (nobody signed in) are appended to
    # +held+ and reported requeued — neither sent nor dropped.
    #
    # Gated against ONE identity snapshot: a flush is a single authenticated
    # burst, so every write in it necessarily runs under one identity.
    def gate_identity(queue, drained, current_identity, report, held)
      drained.select do |item|
        verdict = Lunora.replay_identity_verdict(item.identity, current_identity)
        next true if verdict == :match

        if verdict == :unknown
          held << item
          report.requeued << item.id
        else
          settle_terminal(queue, item, OfflineError.new(OFFLINE_IDENTITY_CHANGED,
                                                        "offline mutation skipped: auth identity changed before replay"), report)
        end
        false
      end
    end

    # Put every drained write that did not settle back at the front in its
    # original order. Needed only when a write was held: the replay re-queues
    # its own leftovers ahead of it, and a held write must keep its place in line.
    def restore_order(queue, drained, report)
      settled = (report.committed + report.rejected).to_h { |id| [id, true] }
      back = drained.reject { |item| settled.key?(item.id) }
      wanted = back.to_h { |item| [item.id, true] }

      @mutex.synchronize do
        queue.drain { |item| wanted.key?(item.id) }
        queue.requeue(back)
      end
    end

    # Who a write queued now belongs to; call with the lock held: the identity,
    # which is nil when signed out — the reference's +identityFingerprint+. A
    # token is never the identity: it is refused without one.
    def identity_fingerprint = @identity

    # Partition already-gated writes into the encodable ones (returned) and
    # settle the rest terminally. Encoding is cheap and the flush is the slow
    # reconnect path, so it is checked BEFORE the replay loop rather than being
    # discovered as an uncoded — and so transient-looking — mid-flush raise.
    def encodable(queue, gated, report)
      gated.select do |item|
        failure = encoding_failure(item)
        next true if failure.nil?

        settle_terminal(queue, item, failure, report)
        false
      end
    end

    # The coded error a write's args settle with, or nil when they encode.
    def encoding_failure(item)
      Lunora.encode_wire(item.args.nil? ? {} : item.args)
      nil
    rescue WireFormatError => e
      OfflineError.new(OFFLINE_WRITE_UNENCODABLE, "offline mutation dropped: its args cannot be wire-encoded (#{e.message})")
    end

    # A lone write rides the single-call path, which is the proven one. Two or
    # more coalesce into batch round trips — the flaky-reconnect win, where N
    # queued writes cost a handful of hops instead of N.
    def replay(queue, sendable, report, token)
      return replay_sequential(queue, sendable, report, token) if sendable.length <= 1

      to_requeue = []
      chunks = chunk_batches(sendable)

      chunks.each_with_index do |chunk, chunk_index|
        # Chunks replay sequentially, which is what preserves FIFO across a
        # flush longer than one batch.
        requeue, stop = replay_batched(queue, chunk, report, token)
        to_requeue.concat(requeue)

        next unless stop

        # A whole-chunk transport failure. Leave every write not yet sent
        # queued, in order, rather than sending on into a connection that just
        # failed.
        chunks[(chunk_index + 1)..].each { |later| to_requeue.concat(later) }
        break
      end

      unless to_requeue.empty?
        @mutex.synchronize { queue.requeue(to_requeue) }
        report.requeued.concat(to_requeue.map(&:id))
      end

      report
    end

    # A batch entry's contribution to the request body, in bytes.
    #
    # The args dominate and are the only part that can be large; the constant
    # covers the entry's fixed keys and the comma joining it to the next one.
    # Encoding twice (here and in +batch_calls+) is deliberate — the flush is the
    # slow path, and carrying the encoded form through the chunker would put a
    # second representation of every queued write in memory.
    def entry_bytes(item)
      JSON.generate(Lunora.encode_wire(item.args.nil? ? {} : item.args)).bytesize +
        item.function_path.to_s.bytesize + item.id.to_s.bytesize + 160
    end

    # Split a flush into batch bodies the worker will accept.
    #
    # By BYTES as well as by count: the worker reads a batch body under a 1 MiB
    # budget and answers 413 PAYLOAD_TOO_LARGE past it, so 500 writes carrying
    # bytes or long text are one request the server refuses whole. A single write
    # over the budget still forms its own chunk — splitting cannot help it, and
    # +replay_batched+ settles it on the answer.
    def chunk_batches(items)
      chunks = []
      current = []
      size = 0

      items.each do |item|
        cost = entry_bytes(item)

        if !current.empty? && (current.length >= MAX_BATCH_ENTRIES || size + cost > MAX_BATCH_BYTES)
          chunks << current
          current = []
          size = 0
        end

        current << item
        size += cost
      end

      chunks << current unless current.empty?

      chunks
    end

    # Replay writes one at a time. FIFO is preserved by the loop itself.
    def replay_sequential(queue, sendable, report, token)
      sendable.each_with_index do |item, index|
        body = nil

        begin
          status, body = post_rpc(item.function_path, item.args, item.shard_key, item.id, item.client_id, token)
          value = Lunora.parse_rpc_response(body, status)
        rescue StandardError => e
          # The server committed it; only the result is unreadable, and a replay
          # can only return the same result. Settled committed, carrying the
          # error, rather than retried forever at the head of the queue.
          if e.is_a?(ResultDecodeError)
            settle_commit(queue, item, nil, Lunora.parse_commit_cursor(body), report, e)
            next
          end

          unless transient?(e)
            settle_terminal(queue, item, e, report)
            next
          end

          note_retry_after(report, e)

          # Nothing after this write may go out ahead of it: replaying out of
          # order is how a durable queue corrupts the data it was protecting.
          pending = sendable[index..]
          @mutex.synchronize { queue.requeue(pending) }
          report.requeued.concat(pending.map(&:id))
          return report
        end

        settle_commit(queue, item, value, Lunora.parse_commit_cursor(body), report)
      end

      report
    end

    # Replay one chunk over +POST /_lunora/rpc-batch+.
    #
    # The worker forwards the entries to their shard, which dispatches each
    # through its ordinary single-call path — so per-entry +mutationId+
    # idempotency and in-order application are inherited from the proven route
    # rather than re-implemented here.
    #
    # Returns +[requeue, stop]+: the writes to put back, and whether the caller
    # should STOP because the whole chunk failed at the transport level.
    # Re-queuing is the caller's, once and in order, so a write cannot land twice
    # in the queue.
    def replay_batched(queue, items, report, token)
      status, body =
        begin
          rpc_batch(batch_calls(items), token)
        rescue StandardError
          # Transport failure — nothing committed, so retry everything.
          nil
        end

      return [items, true] if body.nil?

      results = body["results"]
      return [settle_batch_slots(queue, items, results, report), false] if results.is_a?(Array)

      # No per-slot results. A coded envelope is a verdict on the WHOLE batch — a
      # bad request, an authorization denial — and therefore terminal for every
      # entry; anything else is transport, and transient. The two exceptions are
      # below: a body the worker refused for SIZE, and a code that says "not now"
      # rather than "no".
      envelope = body["error"]
      # A 413 is a verdict on the request's SIZE whatever its body: an edge in
      # front of the worker refuses an oversized body with its own HTML page
      # long before the worker's coded PAYLOAD_TOO_LARGE could be written. Read
      # as envelope-less transport, the chunk was re-queued whole and the next
      # flush sent the identical body into the identical refusal, forever.
      too_large = status == 413 || (envelope.is_a?(Hash) && envelope["code"] == PAYLOAD_TOO_LARGE)
      return [items, true] unless envelope.is_a?(Hash) || too_large

      error = envelope.is_a?(Hash) ? batch_error(envelope, "batch rejected") : ApiError.new(PAYLOAD_TOO_LARGE, "HTTP 413 without an error envelope")

      # The body was too big, not wrong — every entry in it would have committed
      # alone. Halve and retry; the estimate the chunker used cannot see the
      # framing the worker actually measured, and only the answer can. A single
      # write still refused falls through and settles with the verdict.
      if too_large && items.length > 1
        middle = items.length / 2
        left, stop = replay_batched(queue, items[0...middle], report, token)
        return [left + items[middle..], true] if stop

        right, stop = replay_batched(queue, items[middle..], report, token)
        return [left + right, stop]
      end

      # A shard blip or a rate limit is not a verdict on the batch's contents.
      # Requeue it whole and stop the flush, exactly as the single-call path does
      # for the same codes.
      if transient?(error)
        note_retry_after(report, error)
        return [items, true]
      end

      items.each { |item| settle_terminal(queue, item, error, report) }

      [[], false]
    end

    # One batch entry per write, in input order.
    def batch_calls(items)
      items.each_with_index.map do |item, index|
        call = {
          "args" => Lunora.encode_wire(item.args || {}),
          "functionPath" => item.function_path,
          # The slot this entry's result comes back in.
          "id" => index,
          # The same stable key the single-call replay sends, beside the id that
          # namespaces its de-duplication row for an anonymous caller. Per ENTRY,
          # not on the outer request: a batch is one hop, but its entries are
          # dispatched as independent single calls.
          "mutationId" => item.id,
          "clientId" => item.client_id || @client_id
        }
        shard_key = item.shard_key
        call["shardKey"] = shard_key if shard_key && !shard_key.empty?
        call
      end
    end

    # POST one chunk. No +x-lunora-mutation-id+ on the request: a batch is ONE
    # transport hop carrying independent calls, so each entry carries its own key
    # in the body, and a single outer header would de-duplicate the whole chunk
    # against one write. Returns [status, body], a body that is not a JSON object
    # read as +{}+. +token+ as for +post_rpc+, always the pass's snapshot.
    def rpc_batch(calls, token)
      raise ApiError.new("INTERNAL", "no http_post configured") if @http_post.nil?

      headers = { "content-type" => "application/json" }
      headers["authorization"] = "Bearer #{token}" if token

      status, body = @http_post.call(join_url(RPC_BATCH_PATH), headers, JSON.generate({ "calls" => calls }))
      [status, body.is_a?(Hash) ? body : {}]
    end

    # Demux a batch reply back onto the writes it replayed, in input order,
    # classifying each slot exactly as +replay_sequential+ classifies a whole
    # response. Returns the writes the caller must re-queue.
    def settle_batch_slots(queue, items, results, report)
      by_slot = {}
      results.each do |entry|
        next unless entry.is_a?(Hash) && entry["id"].is_a?(Integer) && entry["body"].is_a?(Hash)

        by_slot[entry["id"]] = entry["body"]
      end

      requeue = []

      items.each_with_index do |item, index|
        slot = by_slot[index]

        # The server never returned this slot. It may or may not have committed,
        # so retry it — the +mutationId+ makes that safe.
        if slot.nil?
          requeue << item
          next
        end

        # An +error+ key holding a string, a nil, an array or a number is no
        # envelope (protocol/README.md 4.2), and a slot carries no HTTP status of
        # its own to classify it by — so nothing readable came back about this
        # entry, which is exactly the position of a slot the server never
        # returned. 4.3 retries that one. Falling through to the commit branch
        # below settled a durable write COMMITTED with a nil result and
        # un-persisted it.
        if slot.key?("error") && !slot["error"].is_a?(Hash)
          requeue << item
          next
        end

        envelope = slot["error"]

        if envelope.is_a?(Hash)
          error = batch_error(envelope, "request failed")

          # A transient shard failure or a rate limit is the batch's counterpart
          # of a raw error on the single-call path: the server never reached a
          # verdict on this entry, so the write goes back on the queue rather
          # than being reported as failed. Classified through the SAME predicate
          # the whole-batch and single-call paths use — a second code set here is
          # how a slot came to be terminal for a code the other two retried.
          if transient?(error)
            note_retry_after(report, error)
            requeue << item
            next
          end

          settle_terminal(queue, item, error, report)
          next
        end

        commit_slot(queue, item, slot, report)
      end

      requeue
    end

    # Settle a slot the server answered with success. Its result is decoded in
    # its own guard, BEFORE the record goes: a slot whose result does not decode
    # is still committed, and a decode error escaping here abandoned every later
    # slot after already deleting this one's durable record.
    def commit_slot(queue, item, slot, report)
      value = nil
      error = nil

      begin
        value = Lunora.decode_result(slot["result"])
      rescue ApiError => e
        error = e
      end

      settle_commit(queue, item, value, Lunora.parse_commit_cursor(slot), report, error)
    end

    # Rebuild an ApiError from a slot's or a batch's error envelope, defaulting
    # the way +parse_rpc_response+ does.
    def batch_error(envelope, fallback)
      ApiError.new(
        envelope["code"].is_a?(String) ? envelope["code"] : "INTERNAL",
        envelope["message"].is_a?(String) ? envelope["message"] : fallback,
        Lunora.decode_error_data(envelope["data"]),
        **Lunora.error_detail(envelope)
      )
    end

    # Forget a write's durable record under the lock, then settle it outside one.
    def settle_terminal(queue, item, error, report)
      @mutex.synchronize { queue.unpersist(item.id) }
      settle_rejected(item, error)
      report.rejected << item.id
    end

    # The committed counterpart: the outcome is already decided (the result
    # decoded, or +error+ says it could not be), then the record goes, then the
    # write settles.
    def settle_commit(queue, item, value, commit_cursor, report, error = nil)
      @mutex.synchronize { queue.unpersist(item.id) }
      settle_committed(item, value, commit_cursor, error)
      report.committed << item.id
    end

    # Whether a failed replay may be retried rather than dropped.
    #
    # A raw error from the injected poster is the network, not the server: no
    # verdict was reached, so the write is still good.
    def transient?(error)
      if error.is_a?(ApiError)
        return error.transient || TRANSIENT_ERROR_CODES.include?(error.code) ||
               RATE_LIMIT_ERROR_CODES.include?(error.code) || AUTH_REPLAY_ERROR_CODES.include?(error.code)
      end

      true
    end

    # How long a rate-limited replay asks to wait, if the envelope said.
    #
    # nil when the server named no delay — the caller then decides its own
    # backoff rather than hammering, which is what +FlushReport#retry_after_ms+
    # reports.
    def retry_after_ms(error)
      return nil unless error.is_a?(ApiError) && RATE_LIMIT_ERROR_CODES.include?(error.code)

      delay = error.data.is_a?(Hash) ? error.data["retryAfterMs"] : nil
      return nil unless delay.is_a?(Integer) && delay.positive?

      [delay, MAX_RETRY_AFTER_MS].min
    end

    # Record a rate limit's delay, and hold the next flush off until it passes.
    def note_retry_after(report, error)
      delay = retry_after_ms(error)
      return if delay.nil?

      report.retry_after_ms = delay
      @mutex.synchronize do
        @flush_not_before = [@flush_not_before, Lunora.monotonic_now + (delay / 1000.0)].max
      end
    end

    # Run both optimistic APIs' CONSUMER code and return the layers to install.
    #
    # Runs with the lock RELEASED, and takes it only for the short registry reads
    # the store performs: a transform or an +optimistic_update+ that touches the
    # client it was handed must not deadlock on a non-reentrant Mutex.
    def plan_optimistic(options)
      planned = []

      unless options.optimistic.nil?
        states = @mutex.synchronize { find_states(options.function_path, options.args, options.shard_key) }
        planned.concat(Optimistic.plan_all(states, options.optimistic))
      end

      return planned if options.optimistic_update.nil?

      store = Optimistic::LocalStore.new(
        ->(path, query_args) { @mutex.synchronize { find_states(path, query_args, options.shard_key) } },
        ->(path) { @mutex.synchronize { matching_queries(path, options.shard_key) } }
      )

      begin
        options.optimistic_update.call(store, options.args)
        planned.concat(store.planned)
      rescue StandardError
        # A raising update installs NOTHING — its writes were only planned — so
        # the cache is left exactly as it was found and the write itself proceeds.
        nil
      end

      planned
    end

    # The live subscriptions registered under exactly this (path, args, shard).
    #
    # A linear scan, unlike @lunora/client's keyed registry, and deliberately:
    # this client does not de-duplicate subscriptions, so several can share one
    # triple and all of them must receive the overlay. The scan is over a handful
    # of entries on the write path, never the frame path.
    def find_states(function_path, args, shard_key)
      args_key = Lunora.stable_wire_key(args.nil? ? {} : args)
      matches = @subscriptions.each_value.select do |entry|
        entry[:function_path] == function_path && entry[:args_key] == args_key &&
          Lunora.same_shard?(entry[:shard_key], shard_key)
      end

      matches.map { |entry| entry[:state] }
    end

    def matching_queries(function_path, shard_key)
      matches = @subscriptions.each_value.select do |entry|
        entry[:function_path] == function_path && Lunora.same_shard?(entry[:shard_key], shard_key)
      end

      matches.map { |entry| [entry[:args], entry[:state].last_value] }
    end

    # The durable form of a write, built under the lock so its identity stamp and
    # the enqueue that follows cannot straddle a sign-in.
    def queued_write(options, confirms, rollbacks)
      QueuedMutation.new(
        args: options.args,
        client_id: @client_id,
        confirms: confirms,
        function_path: options.function_path,
        id: options.mutation_id,
        # Bound at enqueue time, so the write can only ever replay as whoever
        # made it.
        identity: identity_fingerprint,
        live_awaiter: true,
        on_settled: options.on_settled,
        precondition: options.precondition,
        rollbacks: rollbacks,
        shard_key: options.shard_key
      )
    end

    # Confirm the overlay BEFORE the caller is told, so the gapless drop is
    # already in place when the confirming frame lands.
    #
    # +error+ is set only for a write that committed with a result that does not
    # decode (WIRE_DECODE_FAILED): committed, no value.
    def settle_committed(item, value, commit_cursor, error = nil)
      settle_layers(item.confirms || [], [], commit_cursor)
      emit_settled(MutationSettled.new(error: error, had_awaiter: item.awaited?, mutation_id: item.id, status: :committed,
                                       value: value),
                   item.on_settled)
    end

    def settle_rejected(item, error)
      settle_layers([], item.rollbacks || [], nil)
      emit_settled(MutationSettled.new(error: error, had_awaiter: item.awaited?, mutation_id: item.id, status: :rejected),
                   item.on_settled)
    end

    # Settle every write the queue let go of without sending it.
    #
    # Runs with the lock RELEASED: a rejection rolls optimistic layers back, which
    # re-acquires it, and Ruby's Mutex is not reentrant. Every discard path funnels
    # through here, so an eviction can never drop a durable write in silence —
    # which matters most for a hydrated record, whose original caller did not
    # survive the restart and which therefore has no per-entry handler at all.
    def report_discarded(discarded)
      discarded.each { |item| settle_rejected(item.entry, item.error) }
    end

    # Run a write's confirms or rollbacks under the lock and deliver the
    # resulting notifications outside it.
    def settle_layers(confirms, rollbacks, commit_cursor)
      deferred = []

      @mutex.synchronize do
        Optimistic.confirm_all(confirms, commit_cursor, deferred)
        Optimistic.rollback_all(rollbacks, deferred)
      end

      deferred.each(&:call)
    end

    def emit_settled(event, on_settled)
      listeners = @mutex.synchronize { @settled_listeners.dup }
      listeners.unshift(on_settled) unless on_settled.nil?

      listeners.each do |listener|
        listener.call(event)
      rescue StandardError
        # A write's terminal verdict is the only report a restored write ever
        # produces, so one bad observer must not stop the rest being told.
        nil
      end
    end
  end
end
