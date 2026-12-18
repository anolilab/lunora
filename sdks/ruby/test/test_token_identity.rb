# frozen_string_literal: true

# A token names the identity it belongs to: a token set without one is refused, and a write
# belongs to the identity it was made under. Every write goes through +submit+ — the
# path that stamps it — and every flush is the caller's own, so nothing here depends on a
# socket.

require "json"
require "minitest/autorun"

require_relative "../lib/lunora"
require_relative "fixtures"
require_relative "manifest"

class TestTokenIdentity < Minitest::Test
  include FixtureLoader

  def token_case = scenario("offlineQueue", "tokenWithoutSubject")

  # A client that records each request's authorization header and answers
  # success in whichever shape the request arrived in.
  def recording_client(identity: nil, auth_token: nil, queue: nil, &on_post)
    posts = []
    client = nil
    client = Lunora::Client.new(
      "https://app.example",
      identity: identity,
      auth_token: auth_token,
      offline_queue: queue || Lunora::OfflineQueue.new(queue_before_first_connect: true),
      http_post: lambda { |_url, headers, body|
        calls = JSON.parse(body)["calls"]
        posts << (calls ? [headers["authorization"], calls.length] : headers["authorization"])
        on_post&.call(client, calls)
        next [200, { "result" => nil }] unless calls

        [200, { "results" => calls.map { |call| { "id" => call["id"], "body" => { "commitCursor" => 1, "result" => nil } } } }]
      }
    )
    settled = []
    client.on_mutation_settled(->(event) { settled << event })

    [client, posts, settled]
  end

  # Queue one write under +queue_as+ and flush it under +replay_as+, each an
  # [identity, token] pair; returns the authorization headers sent.
  def flush_after(queue_as, replay_as)
    client, posts, = recording_client(identity: queue_as[0], auth_token: queue_as[1])
    client.submit("messages:send", {})
    client.identity, client.auth_token = replay_as
    client.flush_offline_queue

    posts
  end

  def test_a_token_without_an_identity_is_refused
    ConformanceManifest.covers("offline_token_without_identity_is_refused")
    refused = token_case["refusedToken"]
    switch = token_case["accountSwitch"]

    assert_raises(ArgumentError) { Lunora::Client.new("https://app.example", auth_token: refused) }

    client = Lunora::Client.new("https://app.example")
    assert_raises(ArgumentError) { client.auth_token = refused }
    assert_nil client.auth_token

    client.identity = switch["queuedUnder"]
    client.auth_token = refused
    assert_raises(ArgumentError) { client.identity = nil }
    assert_equal switch["queuedUnder"], client.identity
  end

  def test_an_account_switch_rejects_the_previous_users_write
    switch = token_case["accountSwitch"]
    queued = [switch["queuedUnder"], switch["queuedToken"]]

    assert_equal [], flush_after(queued, [switch["flushedUnder"], switch["flushedToken"]]), "the previous user's write is never sent"
    assert_equal [switch["queuedToken"]].map { |token| "Bearer #{token}" }, flush_after(queued, queued), "replayed under its own user"
  end

  # A stamp this build does not know equals no identity, so it is held while nobody
  # is signed in and a mismatch once someone else is.
  def test_a_stamp_this_build_does_not_know_matches_no_identity
    unknown = { "tokenDigest" => "7:lbbjyc:1ujs3qs" }

    assert_equal :mismatch, Lunora.replay_identity_verdict(unknown, "user-1")
    assert_equal :unknown, Lunora.replay_identity_verdict(unknown, nil)
    assert_equal :match, Lunora.replay_identity_verdict("user-1", "user-1")
  end

  def test_a_write_queued_under_a_token_is_held_once_the_identity_is_cleared
    store = MemoryStoreForTokens.new
    client, posts, settled = recording_client(identity: "user-1", auth_token: "token-a",
                                              queue: Lunora::OfflineQueue.new(persistence: store, queue_before_first_connect: true))
    client.submit("messages:send", {})
    client.auth_token = nil
    client.identity = nil

    report = client.flush_offline_queue

    assert_equal [[], [], []], [posts, settled, report.rejected]
    assert_equal 1, client.pending_mutation_count
    assert_equal ["user-1"], store.load.map { |record| record["identity"] }, "the held write stays stored under its own user"

    client.identity = "user-1"
    client.auth_token = "token-a"
    client.flush_offline_queue

    assert_equal ["Bearer token-a"], posts
  end

  def test_a_record_stamped_by_an_earlier_build_is_not_sent_under_a_token
    posts = []
    client = Lunora::Client.new(
      "https://app.example",
      identity: "user-1",
      auth_token: "token-b",
      http_post: lambda { |_url, headers, _body|
        posts << headers
        [200, { "result" => nil }]
      }
    )
    client.offline_queue.enqueue(Lunora::QueuedMutation.new(id: "m1", function_path: "messages:send", args: {}, identity: nil))

    report = client.flush_offline_queue

    assert_equal [[], ["m1"]], [posts, report.rejected]
  end
end

class MemoryStoreForTokens
  def initialize
    @records = {}
  end

  def append(record) = @records[record["id"]] = record

  def remove(id) = @records.delete(id)

  def load = @records.values
end
