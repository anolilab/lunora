# frozen_string_literal: true

# The live-query retry hint: a query subscription's error carrying retryAfterMs
# schedules one cold re-subscribe at that delay, pulled by retry_due_subscriptions.
# Each case feeds frames through handle_frame and checks the goldens in
# protocol/fixtures/ws-frames.json (subscriptionRetry).

require "json"
require "minitest/autorun"

require_relative "../lib/lunora"
require_relative "fixtures"
require_relative "manifest"

class TestSubscriptionRetry < Minitest::Test
  include FixtureLoader

  def retry_fixture
    @retry_fixture ||= fixture("ws-frames.json")["subscriptionRetry"]
  end

  # A client with one open socket and one query subscription, sub_1, that has
  # received its seed. The sent list is cleared so only later frames show up in it.
  # The third element is sub_1's unsubscribe handle.
  def subscribed_client(on_error = nil)
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    sent = []
    client.attach_socket(->(frame) { sent << frame })
    unsubscribe = client.subscribe("messages:list", { "channel" => "general" }, ->(_value) {}, on_error)
    client.handle_frame(JSON.generate(retry_fixture["seedFrame"]))
    sent.clear
    [client, sent, unsubscribe]
  end

  # The same client with the hint already applied, so a pending retry exists.
  def pending_client
    client, sent = subscribed_client
    client.handle_frame(JSON.generate(retry_fixture["hintFrame"]))
    refute_nil client.next_subscription_retry_at, "the hint must schedule a retry before a case can cancel it"
    [client, sent]
  end

  def test_a_retry_an_owed_leaves_sender_cancels_is_not_sent
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    sent = []
    failures = { "whisper_subscribe" => 1, "whisper_unsubscribe" => 1 }
    unsubscribe = nil
    client.attach_socket(lambda do |frame|
      sent << frame
      if failures.fetch(frame["type"], 0).positive?
        failures[frame["type"]] -= 1
        raise IOError, "#{frame["type"]} failed"
      end
      unsubscribe.call if frame["type"] == "whisper_unsubscribe"
    end)
    unsubscribe = client.subscribe("messages:list", { "channel" => "general" }, ->(_value) {})
    client.handle_frame(JSON.generate(retry_fixture["seedFrame"]))
    client.handle_frame(JSON.generate(retry_fixture["hintFrame"]))
    deadline = client.next_subscription_retry_at
    # The join and its leave raise, so the leave is owed to the next frame: the retry.
    assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }
    sent.clear

    client.retry_due_subscriptions(deadline)

    assert_equal(%w[whisper_unsubscribe unsubscribe], sent.map { |frame| frame["type"] }, "no subscribe follows the unsubscribe")
  end

  def test_a_cold_retry_is_sent_once_at_the_hint
    ConformanceManifest.covers("subscription_retry_hint_resubscribes_once")
    client, sent = subscribed_client

    t0 = Lunora.monotonic_now
    client.handle_frame(JSON.generate(retry_fixture["hintFrame"]))
    t1 = Lunora.monotonic_now

    deadline = client.next_subscription_retry_at
    refute_nil deadline
    assert_operator deadline, :>=, t0 + 5
    assert_operator deadline, :<=, t1 + 5

    assert_equal 0, client.retry_due_subscriptions(deadline - 0.001), "nothing is due before the hint"
    assert_empty sent

    assert_equal 1, client.retry_due_subscriptions(deadline), "exactly one frame is due at the hint"
    assert_equal 1, sent.size
    assert_equal canonical(retry_fixture["retryFrame"]), canonical(sent.first),
                 "the retry is cold, even though the seed set a resume cursor"

    assert_equal 0, client.retry_due_subscriptions(deadline + 60), "a sent retry is not sent again"
    assert_nil client.next_subscription_retry_at
  end

  def test_the_error_callback_still_fires_once
    errors = []
    client, = subscribed_client(->(error) { errors << error })

    client.handle_frame(JSON.generate(retry_fixture["hintFrame"]))

    assert_equal 1, errors.size
    assert_equal "SUBSCRIPTION_REFRESH_FAILED", errors.first.code
  end

  def test_a_later_hint_replaces_the_pending_retry
    client, sent = subscribed_client

    t0 = Lunora.monotonic_now
    client.handle_frame(JSON.generate(retry_fixture["hintFrame"]))
    client.handle_frame(JSON.generate(retry_fixture["laterHintFrame"]))

    deadline = client.next_subscription_retry_at
    assert_operator deadline, :>=, t0 + 8, "the later hint's delay replaces the earlier one"

    assert_equal 0, client.retry_due_subscriptions(t0 + 5.5), "the replaced deadline is not due"
    assert_empty sent
    assert_equal 1, client.retry_due_subscriptions(deadline)
  end

  def test_every_cancel_frame_cancels_the_pending_retry
    retry_fixture["cancelFrames"].each do |entry|
      client, = pending_client

      client.handle_frame(JSON.generate(entry["frame"]))

      assert_nil client.next_subscription_retry_at, "#{entry["name"]} must cancel the pending retry"
    end
  end

  def test_no_retry_frame_schedules_anything
    retry_fixture["noRetryFrames"].each do |entry|
      client, sent = subscribed_client

      client.handle_frame(JSON.generate(entry["frame"]))

      assert_nil client.next_subscription_retry_at, "#{entry["name"]} must not schedule a retry"
      assert_equal 0, client.retry_due_subscriptions(Lunora.monotonic_now + 3600), "#{entry["name"]} sends nothing"
      assert_empty sent
    end
  end

  def test_an_unsubscribe_cancels_the_pending_retry
    client, _sent, unsubscribe = subscribed_client
    client.handle_frame(JSON.generate(retry_fixture["hintFrame"]))
    refute_nil client.next_subscription_retry_at

    unsubscribe.call

    assert_nil client.next_subscription_retry_at
  end

  def test_a_detach_cancels_the_pending_retry
    client, = pending_client

    client.detach_socket

    assert_nil client.next_subscription_retry_at
  end

  def test_an_attach_cancels_the_pending_retry
    client, = pending_client

    client.attach_socket(->(_frame) {})

    assert_nil client.next_subscription_retry_at
  end

  def test_a_hint_after_detach_or_close_schedules_nothing
    detached, = subscribed_client
    detached.detach_socket
    detached.handle_frame(JSON.generate(retry_fixture["hintFrame"]))

    assert_nil detached.next_subscription_retry_at, "a hint arriving after detach must not arm a retry"

    closed, = subscribed_client
    closed.close
    closed.handle_frame(JSON.generate(retry_fixture["hintFrame"]))

    assert_nil closed.next_subscription_retry_at, "a hint arriving after close must not arm a retry"
  end

  def test_close_cancels_the_pending_retry
    client, = pending_client

    client.close

    assert_nil client.next_subscription_retry_at
  end

  def limited
    @limited ||= fixture("ws-frames.json")["rateLimitRetry"]
  end

  # An attached client holding sub_1 (:query) or shape_1 (:shape), with the frames it sent cleared
  # and the errors its callback heard collected. A resumed shape has applied the shape poke sequence.
  def limited_client(kind, resume: false)
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    sent = []
    errors = []
    client.attach_socket(->(frame) { sent << frame })
    if kind == :query
      client.subscribe("messages:list", { "channel" => "general" }, ->(_value) {}, ->(error) { errors << error })
    else
      client.subscribe_shape("roomMessages", { "room" => "general" }, ->(_rows) {}, ->(error) { errors << error })
      fixture("ws-frames.json")["shape"]["pokeSequence"].each { |frame| client.handle_frame(JSON.generate(frame)) } if resume
    end
    sent.clear
    [client, sent, errors]
  end

  def refusal(kind) = limited[kind == :query ? "queryRefusalFrame" : "shapeRefusalFrame"]

  def retry_frame(kind, resume: false)
    return limited["queryRetryFrame"] if kind == :query

    limited[resume ? "shapeResumeRetryFrame" : "shapeColdRetryFrame"]
  end

  def test_a_refused_subscribe_is_re_sent_once_at_the_hint
    ConformanceManifest.covers("subscribe_refused_for_rate_is_retried_at_the_hint")
    [[:query, false], [:shape, false], [:shape, true]].each do |kind, resume|
      client, sent, errors = limited_client(kind, resume: resume)

      t0 = Lunora.monotonic_now
      client.handle_frame(JSON.generate(refusal(kind)))
      t1 = Lunora.monotonic_now
      due = client.next_subscription_retry_at

      assert_equal ["TOO_MANY_FRAMES"], errors.map(&:code), "the refusal still reaches the subscriber"
      refute_nil due, "#{kind}: the refusal must schedule a retry"
      assert_operator due, :>=, t0 + (limited["retryAfterMs"] / 1000.0)
      assert_operator due, :<=, t1 + (limited["retryAfterMs"] / 1000.0)
      assert_equal 0, client.retry_due_subscriptions(due - 0.001)
      assert_empty sent, "nothing is sent before the hint has elapsed"
      assert_equal 1, client.retry_due_subscriptions(due)
      assert_equal [retry_frame(kind, resume: resume)], sent
      assert_equal 0, client.retry_due_subscriptions(due + 60), "the retry fires once"
      assert_nil client.next_subscription_retry_at
    end
  end

  # A refresh failure that carries the app's own limiter's code is a refresh-failure hint, not the
  # shard's frame-budget refusal: every one is reported and its retry is never ended by the bound.
  def test_an_app_level_rate_limit_is_not_counted_as_a_frame_refusal
    ConformanceManifest.covers("subscribe_refused_for_rate_is_retried_at_the_hint")
    attempts = limited["maxAttempts"] + 2
    %i[query shape].each do |kind|
      client, sent, errors = limited_client(kind)
      frame = limited[kind == :query ? "queryAppRefusalFrame" : "shapeAppRefusalFrame"]

      attempts.times do
        client.handle_frame(JSON.generate(frame))
        due = client.next_subscription_retry_at

        refute_nil due, "#{kind}: the app's own limiter's hint is never ended by the bound"
        assert_equal 1, client.retry_due_subscriptions(due)
      end

      assert_equal [retry_frame(kind)] * attempts, sent
      assert_equal ["TOO_MANY_REQUESTS"] * attempts, errors.map(&:code)
    end
  end

  def test_an_app_level_rate_limit_without_a_hint_is_reported_once
    ConformanceManifest.covers("subscribe_refused_for_rate_is_retried_at_the_hint")
    %i[query shape].each do |kind|
      client, sent, errors = limited_client(kind)
      client.handle_frame(JSON.generate(limited[kind == :query ? "queryAppSeedRefusalFrame" : "shapeAppSeedRefusalFrame"]))

      assert_nil client.next_subscription_retry_at, "#{kind}: a hint-less refusal schedules nothing"
      assert_equal 0, client.retry_due_subscriptions(Lunora.monotonic_now + 3600)
      assert_empty sent
      assert_equal ["TOO_MANY_REQUESTS"], errors.map(&:code)
    end
  end

  def test_the_retries_are_bounded_and_the_last_refusal_stays_reported
    ConformanceManifest.covers("subscribe_refused_for_rate_is_retried_at_the_hint")
    attempts = limited["maxAttempts"]
    %i[query shape].each do |kind|
      client, sent, errors = limited_client(kind)

      attempts.times do
        client.handle_frame(JSON.generate(refusal(kind)))
        due = client.next_subscription_retry_at

        refute_nil due, "#{kind}: a refusal within the bound must schedule a retry"
        assert_equal 1, client.retry_due_subscriptions(due)
      end
      assert_equal [retry_frame(kind)] * attempts, sent

      client.handle_frame(JSON.generate(refusal(kind)))

      assert_nil client.next_subscription_retry_at, "#{kind}: past the bound nothing is scheduled"
      assert_equal 0, client.retry_due_subscriptions(Lunora.monotonic_now + 3600)
      assert_equal attempts, sent.size
      assert_equal attempts + 1, errors.size, "every refusal was reported"
    end
  end

  def test_a_refresh_failure_hint_is_never_bounded
    ConformanceManifest.covers("subscribe_refused_for_rate_is_retried_at_the_hint")
    client, = limited_client(:query)

    (limited["maxAttempts"] + 2).times do
      client.handle_frame(JSON.generate(retry_fixture["hintFrame"]))

      refute_nil client.next_subscription_retry_at, "only a rate-limit refusal is counted"
    end
  end

  def test_an_answer_restarts_the_refusal_count
    ConformanceManifest.covers("subscribe_refused_for_rate_is_retried_at_the_hint")
    attempts = limited["maxAttempts"]
    limited["resetFrames"].each do |reset|
      kind = reset["kind"].to_sym
      client, sent, = limited_client(kind)
      # +delta+, +resume+ and +settled+ only apply to a subscription that holds a base.
      client.handle_frame(JSON.generate(limited["querySeedFrame"])) if kind == :query

      attempts.times do
        client.handle_frame(JSON.generate(refusal(kind)))
        client.retry_due_subscriptions(client.next_subscription_retry_at)
      end
      client.handle_frame(JSON.generate(reset["frame"]))
      sent.clear

      attempts.times do
        client.handle_frame(JSON.generate(refusal(kind)))
        due = client.next_subscription_retry_at

        refute_nil due, "#{kind}: the count must start over after #{reset["name"]}"
        client.retry_due_subscriptions(due)
      end
      assert_equal attempts, sent.size
    end
  end

  def test_a_socket_change_restarts_the_refusal_count
    ConformanceManifest.covers("subscribe_refused_for_rate_is_retried_at_the_hint")
    %i[query shape].product(%i[detach attach]).each do |kind, change|
      client, = limited_client(kind)

      limited["maxAttempts"].times do
        client.handle_frame(JSON.generate(refusal(kind)))
        client.retry_due_subscriptions(client.next_subscription_retry_at)
      end
      client.handle_frame(JSON.generate(refusal(kind)))
      assert_nil client.next_subscription_retry_at, "#{kind}/#{change}: the bound is spent"

      client.detach_socket if change == :detach
      client.attach_socket(->(_frame) {})
      client.handle_frame(JSON.generate(refusal(kind)))

      refute_nil client.next_subscription_retry_at, "#{kind}/#{change}: a new socket owes its retries afresh"
    end
  end

  def test_unsubscribing_or_detaching_cancels_a_pending_shape_retry
    ConformanceManifest.covers("subscribe_refused_for_rate_is_retried_at_the_hint")
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    sent = []
    client.attach_socket(->(frame) { sent << frame })
    unsubscribe = client.subscribe_shape("roomMessages", { "room" => "general" }, ->(_rows) {}, ->(_error) {})
    client.handle_frame(JSON.generate(limited["shapeRefusalFrame"]))
    sent.clear

    unsubscribe.call

    assert_nil client.next_subscription_retry_at
    assert_equal 0, client.retry_due_subscriptions(Lunora.monotonic_now + 3600)
    assert_equal [{ "id" => "shape_1", "type" => "shape_unsubscribe" }], sent

    client.subscribe_shape("roomMessages", { "room" => "general" }, ->(_rows) {}, ->(_error) {})
    client.handle_frame(JSON.generate(limited["shapeRefusalFrame"].merge("id" => "shape_2")))
    client.detach_socket

    assert_nil client.next_subscription_retry_at
  end

  def test_an_hour_long_hint_is_clamped_to_sixty_seconds
    client, = subscribed_client
    hour = retry_fixture["hintFrame"].merge("error" => retry_fixture["hintFrame"]["error"].merge("retryAfterMs" => 3_600_000))

    t1 = Lunora.monotonic_now
    client.handle_frame(JSON.generate(hour))
    t2 = Lunora.monotonic_now

    deadline = client.next_subscription_retry_at
    refute_nil deadline
    assert_operator deadline, :<=, t2 + 60, "the clamp caps the delay at MAX_RETRY_AFTER_MS"
    assert_operator deadline, :>=, t1 + 60
  end

  # Two query subscriptions, sub_1 and sub_2, each holding a pending retry, writing
  # through +sender+. Returns the client and a time by which both are due.
  def two_hinted_client(sender)
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    client.attach_socket(sender)
    %w[a b].each { |channel| client.subscribe("messages:list", { "channel" => channel }, ->(_value) {}) }
    %w[sub_1 sub_2].each do |id|
      hint = { "id" => id, "type" => "error",
               "error" => { "code" => "SUBSCRIPTION_REFRESH_FAILED", "message" => "refresh failed", "retryAfterMs" => 5000 } }
      client.handle_frame(JSON.generate(hint))
    end
    [client, Lunora.monotonic_now + 10]
  end

  def test_a_failed_write_keeps_the_unsent_retries_due
    failing = false
    subscribes = 0
    client, later = two_hinted_client(lambda do |frame|
      next unless frame["type"] == "subscribe"

      if failing
        failing = false
        raise IOError, "socket write failed"
      end
      subscribes += 1
    end)

    subscribes = 0
    failing = true
    assert_raises(IOError) { client.retry_due_subscriptions(later) }

    assert_equal 2, client.retry_due_subscriptions(later), "both retries stay due after a failed write"
    assert_equal 2, subscribes
  end

  class Cancelled < Exception; end # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise

  # Owed ahead of the first retry written, or flushed on its own once its deadline has passed too.
  def test_a_cancelled_owed_unsubscribe_keeps_the_due_retries_due
    [0, Lunora::RESUBSCRIBE_ACK_TIMEOUT].each do |past_flush|
      cancel = false
      subscribes = 0
      client, later = two_hinted_client(lambda do |frame|
        if cancel && frame["type"] == "unsubscribe"
          cancel = false
          raise Cancelled
        end
        subscribes += 1 if frame["type"] == "subscribe"
      end)
      client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
      client.next_subscription_retry_at
      later += past_flush
      subscribes = 0

      cancel = true
      assert_raises(Cancelled) { client.retry_due_subscriptions(later) }

      assert_equal 2, client.retry_due_subscriptions(later), "both retries stay due (#{past_flush})"
      assert_equal 2, subscribes
    end
  end

  # A cancellation cut the flush short: the debts it did not reach keep the deadline that came due.
  def test_an_interrupted_owed_flush_leaves_what_it_did_not_reach_due
    first = Lunora.build_unsubscribe_frame("first")
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    client.attach_socket(->(frame) { raise Cancelled if frame == first })
    owed = client.instance_variable_get(:@owed_unsubscribes)
    owed["first"] = first
    owed["second"] = Lunora.build_unsubscribe_frame("second")
    client.instance_variable_set(:@owed_flush_at, 100.0)

    assert_raises(Cancelled) { client.retry_due_subscriptions(200.0) }

    assert_equal %w[second first], owed.keys, "both are still owed"
    assert_in_delta 100.0, client.next_subscription_retry_at, 0, "still due, not a fresh ack window away"
  end

  # A reply handled while the owed unsubscribe goes out at its deadline decides the retries it names.
  def test_a_reply_during_the_owed_flush_decides_the_due_retries
    client = nil
    subscribes = 0
    client, later = two_hinted_client(lambda do |frame|
      subscribes += 1 if frame["type"] == "subscribe"
      next unless frame == Lunora.build_unsubscribe_frame("gone")

      # A terminal error for sub_1 and a later hint for sub_2.
      client.handle_frame(JSON.generate({ "id" => "sub_1", "type" => "error",
                                          "error" => { "code" => "FORBIDDEN", "message" => "no longer allowed" } }))
      client.handle_frame(JSON.generate({ "id" => "sub_2", "type" => "error",
                                          "error" => { "code" => "SUBSCRIPTION_REFRESH_FAILED", "message" => "refresh failed",
                                                       "retryAfterMs" => 3_600_000 } }))
    end)
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    client.next_subscription_retry_at
    subscribes = 0

    assert_equal 0, client.retry_due_subscriptions(later + Lunora::RESUBSCRIBE_ACK_TIMEOUT)
    assert_equal 0, subscribes, "neither retry goes out"
    assert_operator client.next_subscription_retry_at, :>, later + Lunora::RESUBSCRIBE_ACK_TIMEOUT, "sub_2 waits for its new hint"
  end

  # A retry call made while another writes what is owed (here from its sender) leaves the due retries to
  # it: the replies that write hears decide them.
  def test_a_retry_call_during_the_owed_flush_leaves_the_due_retries_to_it
    client = nil
    later = nil
    inner = nil
    subscribes = 0
    client, later = two_hinted_client(lambda do |frame|
      subscribes += 1 if frame["type"] == "subscribe"
      next unless frame == Lunora.build_unsubscribe_frame("gone")

      inner = client.retry_due_subscriptions(later + Lunora::RESUBSCRIBE_ACK_TIMEOUT)
      client.handle_frame(JSON.generate({ "id" => "sub_1", "type" => "error",
                                          "error" => { "code" => "FORBIDDEN", "message" => "no longer allowed" } }))
      client.handle_frame(JSON.generate({ "id" => "sub_2", "type" => "error",
                                          "error" => { "code" => "SUBSCRIPTION_REFRESH_FAILED", "message" => "refresh failed",
                                                       "retryAfterMs" => 3_600_000 } }))
    end)
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    client.next_subscription_retry_at
    subscribes = 0

    assert_equal 0, client.retry_due_subscriptions(later + Lunora::RESUBSCRIBE_ACK_TIMEOUT)
    assert_equal 0, inner, "the overlapping call sends nothing"
    assert_equal 0, subscribes, "neither retry goes out"
  end

  def test_a_detach_mid_batch_stops_the_retries
    client = nil
    armed = false
    subscribes = 0
    client, later = two_hinted_client(lambda do |frame|
      next unless armed && frame["type"] == "subscribe"

      subscribes += 1
      client.detach_socket
    end)

    armed = true

    assert_equal 1, client.retry_due_subscriptions(later)
    assert_equal 1, subscribes, "a detached socket takes no more retries"
  end

  def test_an_undecodable_delta_keeps_the_retry
    client, = pending_client
    client.handle_frame(JSON.generate({ "cursor" => 13, "delta" => [Lunora::TAG, "bigint", "not-a-number"], "id" => "sub_1",
                                        "type" => "delta" }))

    refute_nil client.next_subscription_retry_at, "a delta that was not applied answers nothing"
  end

  def test_a_settled_that_cuts_off_a_run_keeps_the_retry
    client, = subscribed_client
    client.handle_frame('{"cursor":13,"data":[{"_id":"m1"}],"epoch":"e1","id":"sub_1","type":"data"}')
    client.handle_frame(JSON.generate(retry_fixture["hintFrame"]))
    client.handle_frame('{"delta":{"key":"m2","op":"insert","row":{"_id":"m2"},"table":"messages"},"id":"sub_1","more":true,"type":"delta"}')

    # The settled freezes the subscription, so the retry's snapshot is the only thing that recovers it.
    client.handle_frame('{"cursor":14,"epoch":"e1","id":"sub_1","type":"settled"}')
    refute_nil client.next_subscription_retry_at, "a settled that freezes the subscription must keep the retry"

    client.handle_frame('{"cursor":14,"epoch":"e1","id":"sub_1","type":"resume"}')
    refute_nil client.next_subscription_retry_at, "a resume a frozen subscription ignores must keep the retry"
  end
end
