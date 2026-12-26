# frozen_string_literal: true

# The WebSocket session: the connect frame every socket opens with, the close
# codes that expire a session credential, and whisper topics. Each case drives
# the client's own socket calls and checks the frames against the goldens in
# protocol/fixtures/ws-frames.json.

require "json"
require "minitest/autorun"
require "uri"

require_relative "../lib/lunora"
require_relative "fixtures"
require_relative "manifest"

class TestSocketSession < Minitest::Test
  include FixtureLoader

  # Bounds every wait on another thread, so a regression fails the test instead of hanging the suite.
  WAIT = 5

  def ws_fixture = @ws_fixture ||= fixture("ws-frames.json")

  def test_a_detach_made_during_the_connect_write_stays_in_force
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    installed = []
    client.attach_socket(lambda do |frame|
      installed << frame
      client.detach_socket if frame["type"] == "connect"
    end)

    refute client.online?, "a detach made by the connect sender must not be undone by the attach"
    refute client.whisper("room:general", "hi"), "nothing is sent on a socket that was detached"
    assert_equal(%w[connect], installed.map { |frame| frame["type"] })
  end

  def test_a_close_made_during_the_connect_write_leaves_the_client_closed
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    client.attach_socket(lambda do |frame|
      client.close if frame["type"] == "connect"
    end)

    refute client.online?, "a close made by the connect sender must not be undone by the attach"
    refute client.whisper("room:general", "hi"), "a closed client sends nothing"
  end

  def test_connect_frame_first_and_carries_session_token
    ConformanceManifest.covers("connect_frame_first_and_carries_session_token")
    golden = ws_fixture["clientFrames"]

    client = Lunora::Client.new("https://app.example", identity: "user-1", auth_token: "rpc-bearer-1", client_id: "client-test")
    client.session_token = "session-token"
    client.subscribe("messages:list", { "channel" => "general" }, ->(_value) {})

    sent = []
    client.attach_socket(->(frame) { sent << frame })
    client.resend_subscriptions

    types = sent.map { |frame| frame["type"] }
    assert_equal %w[connect subscribe], types
    assert_equal ["pageDelta"], sent.first["caps"]
    assert_equal canonical(golden["connect-with-token"]), canonical(sent.first.except("caps"))
    refute_includes JSON.generate(sent), "rpc-bearer-1", "the RPC bearer never rides a socket frame"

    anonymous = []
    Lunora::Client.new("https://app.example", client_id: "client-test").attach_socket(->(frame) { anonymous << frame })
    assert_equal canonical(golden["connect"]), canonical(anonymous.first.except("caps"))
    refute anonymous.first.key?("token"), "no session credential, so no token key"

    assert_equal canonical(golden["connect-with-token"]),
                 canonical(Lunora.build_connect_frame("client-test", token: "session-token"))
    assert_equal canonical(golden["connect-with-token-and-context"]),
                 canonical(Lunora.build_connect_frame("client-test", { "roomId" => "general" }, token: "session-token"))
  end

  def test_ws_url_carries_only_the_admin_ticket
    ConformanceManifest.covers("ws_url_carries_only_the_admin_ticket")

    client = Lunora::Client.new("https://app.example", identity: "user-1", auth_token: "rpc-bearer-1")
    client.session_token = "session-token"

    assert_equal "wss://app.example/_lunora/ws", client.send(:ws_url), "no ticket, no token parameter"

    url = client.send(:ws_url, nil, "tkt-1")
    assert_equal [%w[token tkt-1]], URI.decode_www_form(URI.parse(url).query)
    refute_includes url, "session-token"
    refute_includes url, "rpc-bearer-1"
  end

  def test_attach_socket_carries_connection_context
    ConformanceManifest.covers("attach_socket_carries_connection_context")
    golden = ws_fixture["clientFrames"]

    with_context = []
    Lunora::Client.new("https://app.example", client_id: "client-test")
                  .attach_socket(->(frame) { with_context << frame }, { "roomId" => "general" })
    assert_equal ["pageDelta"], with_context.first["caps"]
    assert_equal canonical(golden["connect-with-context"]), canonical(with_context.first.except("caps"))

    without_context = []
    Lunora::Client.new("https://app.example", client_id: "client-test").attach_socket(->(frame) { without_context << frame })
    refute without_context.first.key?("context"), "no context given, so none is sent"
  end

  def test_close_codes_drive_token_expiry
    ConformanceManifest.covers("close_codes_drive_token_expiry")
    cases = ws_fixture["closeSequences"]["cases"]
    driven = []

    cases.each do |data|
      driven << data["name"]
      notifications = 0
      errors = []
      credential = 0

      client = Lunora::Client.new("https://app.example", client_id: "client-test")
      client.on_token_expired(-> { notifications += 1 })
      client.subscribe("messages:list", {}, ->(_value) {}, ->(error) { errors << error })

      data["steps"].each do |step|
        if step.key?("attach")
          client.attach_socket(->(_frame) {})
        elsif step.key?("close")
          client.detach_socket(step["close"]["code"], step["close"]["reason"])
          refute client.online?, "#{data["name"]}: every close leaves the client offline"
        elsif step.key?("frame")
          client.handle_frame(JSON.generate(step["frame"]))
        elsif step.key?("credentialChange")
          credential += 1
          client.session_token = "credential-#{credential}"
        end
      end

      assert_equal data["tokenExpiredNotifications"], notifications, data["name"]
      assert_equal data["subscriptionErrors"], errors.length, data["name"] if data.key?("subscriptionErrors")
    end

    assert_equal cases.length, driven.length
    assert_includes driven, "superseded_socket_refusal_is_not_notified"
  end

  def test_whisper_frames_join_send_and_deliver
    ConformanceManifest.covers("whisper_frames_join_send_and_deliver")
    golden = ws_fixture["clientFrames"]
    whisper = ws_fixture["whisperFrames"]

    assert_equal canonical(golden["whisper-subscribe"]), canonical(Lunora.build_whisper_subscribe_frame("room:general"))
    assert_equal canonical(golden["whisper-unsubscribe"]), canonical(Lunora.build_whisper_unsubscribe_frame("room:general"))
    assert_equal canonical(golden["whisper-send"]), canonical(Lunora.build_whisper_frame("room:general", { "text" => "hi" }))

    whisper["serverFrames"].each do |entry|
      client = Lunora::Client.new("https://app.example")
      delivered = []
      client.whisper_subscribe("room:general") { |value| delivered << { "topic" => "room:general", "value" => value } }

      client.handle_frame(JSON.generate(entry["frame"]))

      assert_equal canonical(entry["delivered"]), canonical(delivered), entry["name"]
    end

    sent = []
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { sent << frame })
    sent.clear
    assert client.whisper("room:general", { "text" => "hi" }), "attached, so the relay goes out"
    assert_equal canonical(golden["whisper-send"]), canonical(sent.first)
  end

  def test_whisper_topics_rejoin_after_reconnect
    ConformanceManifest.covers("whisper_topics_rejoin_after_reconnect")
    rejoin = ws_fixture["whisperFrames"]["rejoinOnReconnect"]

    client = Lunora::Client.new("https://app.example")
    heard = []
    client.connect_room("general") { |message| heard << message }

    first = []
    client.attach_socket(->(frame) { first << frame })
    client.detach_socket
    second = []
    client.attach_socket(->(frame) { second << frame })

    [first, second].each do |frames|
      types = frames.map { |frame| frame["type"] }
      topics = frames.drop(1).map { |frame| frame["topic"] }

      assert_equal "connect", types.first, "connect is the first frame of every open"
      assert_equal %w[whisper_subscribe], types.drop(1)
      assert_equal rejoin, topics
    end
  end

  def test_a_topic_refusal_reaches_only_that_topics_on_error
    client = Lunora::Client.new("https://app.example")
    cursor_errors = []
    typing_errors = []
    client.whisper_subscribe("cursors", on_error: ->(error) { cursor_errors << error }) { |_value| nil }
    client.whisper_subscribe("typing", on_error: ->(error) { typing_errors << error }) { |_value| nil }

    client.handle_frame(JSON.generate({
                                        "code" => "NOT_IMPLEMENTED",
                                        "error" => { "code" => "NOT_IMPLEMENTED", "docsUrl" => "https://lunora.sh/docs/errors#not_implemented",
                                                     "message" => "unsupported" },
                                        "topic" => "cursors",
                                        "type" => "error"
                                      }))

    assert_equal [Lunora::SubscriptionError.new("NOT_IMPLEMENTED", "unsupported", nil, nil, nil, "https://lunora.sh/docs/errors#not_implemented")],
                 cursor_errors
    assert_empty typing_errors
  end

  def test_a_topic_refusal_reaches_a_later_listener_until_the_topic_is_left
    client = Lunora::Client.new("https://app.example")
    first_errors = []
    second_errors = []
    rejoined_errors = []
    leave_first = client.whisper_subscribe("cursors", on_error: ->(error) { first_errors << error.code }) { |_value| nil }

    client.handle_frame(JSON.generate({ "code" => "NOT_IMPLEMENTED", "error" => { "code" => "NOT_IMPLEMENTED", "message" => "unsupported" },
                                        "topic" => "cursors", "type" => "error" }))
    # A second listener sends no join of its own, so it hears the verdict the topic already got.
    leave_second = client.whisper_subscribe("cursors", on_error: ->(error) { second_errors << error.code }) { |_value| nil }

    assert_equal %w[NOT_IMPLEMENTED], first_errors
    assert_equal %w[NOT_IMPLEMENTED], second_errors

    leave_first.call
    leave_second.call
    # The topic is joined afresh, so neither its first listener nor a later one hears the old verdict.
    2.times { client.whisper_subscribe("cursors", on_error: ->(error) { rejoined_errors << error.code }) { |_value| nil } }
    assert_empty rejoined_errors
  end

  # The stored refusal is copied for each late listener; a wire `undefined` in its data (a
  # sentinel with a singleton method) must survive the copy by identity, not raise out of the read loop.
  def test_a_topic_refusal_with_undefined_data_reaches_a_later_listener_intact
    client = Lunora::Client.new("https://app.example")
    client.whisper_subscribe("cursors") { |_value| nil }

    client.handle_frame(JSON.generate({ "type" => "error", "topic" => "cursors",
                                        "error" => { "code" => "NOT_IMPLEMENTED", "message" => "unsupported",
                                                     "data" => { "gone" => ["$lunora.wire$", "undefined"], "tags" => %w[a] } } }))
    heard = []
    client.whisper_subscribe("cursors", on_error: ->(error) { heard << error }) { |_value| nil }

    assert_equal 1, heard.length
    assert_same Lunora::UNDEFINED, heard.first.data["gone"]
  end

  def test_a_join_that_raises_takes_its_listener_with_it
    client = Lunora::Client.new("https://app.example")
    failed_errors = []
    joined_errors = []
    failures = [IOError.new("socket closed")]
    client.attach_socket(->(frame) { raise failures.pop if frame["type"] == "whisper_subscribe" && !failures.empty? })

    assert_raises(IOError) { client.whisper_subscribe("cursors", on_error: ->(error) { failed_errors << error.code }) { |_value| nil } }
    client.whisper_subscribe("cursors", on_error: ->(error) { joined_errors << error.code }) { |_value| nil }

    client.handle_frame(JSON.generate({ "code" => "NOT_IMPLEMENTED", "error" => { "code" => "NOT_IMPLEMENTED", "message" => "unsupported" },
                                        "topic" => "cursors", "type" => "error" }))

    assert_empty failed_errors
    assert_equal %w[NOT_IMPLEMENTED], joined_errors
  end

  def test_a_join_that_raises_after_reaching_the_socket_is_left
    client = Lunora::Client.new("https://app.example")
    written = []
    client.attach_socket(lambda do |frame|
      written << frame
      raise IOError, "write timed out" if frame["type"] == "whisper_subscribe"
    end)

    assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }

    assert_equal Lunora.build_whisper_unsubscribe_frame("cursors"), written.last
  end

  def test_a_refusal_skips_a_listener_an_earlier_callback_closed
    client = Lunora::Client.new("https://app.example")
    heard = []
    leaves = []
    client.whisper_subscribe("cursors", on_error: ->(_error) { leaves.first.call }) { |_value| nil }
    leaves << client.whisper_subscribe("cursors", on_error: ->(error) { heard << error.code }) { |_value| nil }

    client.handle_frame(JSON.generate({ "code" => "NOT_IMPLEMENTED", "error" => { "code" => "NOT_IMPLEMENTED", "message" => "unsupported" },
                                        "topic" => "cursors", "type" => "error" }))

    assert_empty heard
  end

  def test_only_not_implemented_is_a_topic_verdict
    client = Lunora::Client.new("https://app.example")
    cursor_errors = []
    typing_errors = []
    late_errors = []
    client.whisper_subscribe("cursors", on_error: ->(error) { cursor_errors << error.code }) { |_value| nil }
    client.whisper_subscribe("typing", on_error: ->(error) { typing_errors << error.code }) { |_value| nil }

    client.handle_frame(JSON.generate({ "error" => { "code" => "INTERNAL", "message" => "boom" }, "topic" => "cursors", "type" => "error" }))
    client.whisper_subscribe("cursors", on_error: ->(error) { late_errors << error.code }) { |_value| nil }
    client.handle_frame(JSON.generate({ "error" => { "code" => "TOO_MANY_WHISPER_TOPICS", "message" => "cap reached" },
                                        "topic" => "cursors", "type" => "error" }))
    client.whisper_subscribe("cursors", on_error: ->(error) { late_errors << error.code }) { |_value| nil }

    assert_equal %w[TOO_MANY_WHISPER_TOPICS], cursor_errors
    assert_equal %w[TOO_MANY_WHISPER_TOPICS], typing_errors
    assert_equal %w[TOO_MANY_WHISPER_TOPICS], late_errors
  end

  def test_an_on_error_that_edits_its_refusal_changes_no_other_listeners
    client = Lunora::Client.new("https://app.example")
    heard = []
    editing = lambda do |error|
      error.message << " (edited)"
      error.code = "EDITED"
    end
    hearing = ->(error) { heard << [error.code, error.message] }
    client.whisper_subscribe("cursors", on_error: editing) { |_value| nil }
    client.whisper_subscribe("cursors", on_error: hearing) { |_value| nil }

    client.handle_frame(JSON.generate({ "code" => "NOT_IMPLEMENTED", "error" => { "code" => "NOT_IMPLEMENTED", "message" => "unsupported" },
                                        "topic" => "cursors", "type" => "error" }))
    client.whisper_subscribe("cursors", on_error: editing) { |_value| nil }
    client.whisper_subscribe("cursors", on_error: hearing) { |_value| nil }

    assert_equal [%w[NOT_IMPLEMENTED unsupported], %w[NOT_IMPLEMENTED unsupported]], heard
  end

  def test_a_failed_join_leaves_the_topic_a_replacement_socket_rejoined
    client = Lunora::Client.new("https://app.example")
    replacement = []
    client.attach_socket(lambda do |frame|
      next unless frame["type"] == "whisper_subscribe"

      client.attach_socket(->(sent) { replacement << sent })
      raise IOError, "socket closed"
    end)

    assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }

    assert_equal(%w[connect whisper_subscribe whisper_unsubscribe], replacement.map { |frame| frame["type"] })
    assert_equal Lunora.build_whisper_unsubscribe_frame("cursors"), replacement.last
  end

  def test_a_refusal_read_from_a_replaced_socket_reaches_nobody
    %w[NOT_IMPLEMENTED TOO_MANY_WHISPER_TOPICS].each do |code|
      client = Lunora::Client.new("https://app.example")
      heard = []
      client.whisper_subscribe("cursors", on_error: ->(error) { heard << error.code }) { |_value| nil }
      old_socket = client.attach_socket(->(_frame) {})
      client.attach_socket(->(_frame) {})

      old_socket.call(JSON.generate({ "error" => { "code" => code, "message" => "refused" }, "topic" => "cursors", "type" => "error" }))
      client.whisper_subscribe("cursors", on_error: ->(error) { heard << error.code }) { |_value| nil }

      assert_empty heard, "a replaced socket's #{code} must reach no listener"
    end
  end

  def test_a_failed_join_rejoins_a_topic_joined_again_before_its_leave_was_sent
    client = Lunora::Client.new("https://app.example")
    replacement = []
    replacing = lambda do |frame|
      # Another listener joins after the failed join rolled back and before its leave is sent.
      if frame["type"] == "whisper_unsubscribe" && replacement.none? { |sent| sent["type"] == "whisper_unsubscribe" }
        client.whisper_subscribe("cursors") { |_value| nil }
      end
      replacement << frame
    end
    client.attach_socket(lambda do |frame|
      next unless frame["type"] == "whisper_subscribe"

      client.attach_socket(replacing)
      raise IOError, "socket closed"
    end)

    assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }

    # The new listener's join waits for the leave being sent, so it is sent after it.
    assert_equal(%w[connect whisper_subscribe whisper_unsubscribe whisper_subscribe], replacement.map { |frame| frame["type"] })
    assert_equal Lunora.build_whisper_subscribe_frame("cursors"), replacement.last
  end

  def test_a_listener_joining_while_the_compensating_leave_is_sent_ends_the_topic_joined
    client = Lunora::Client.new("https://app.example")
    replacement = []
    replacing = lambda do |frame|
      replacement << frame
      # The leave is on the wire when the listener joins, so its join must follow it.
      client.whisper_subscribe("cursors") { |_value| nil } if frame["type"] == "whisper_unsubscribe" && replacement.size == 3
    end
    client.attach_socket(lambda do |frame|
      next unless frame["type"] == "whisper_subscribe"

      client.attach_socket(replacing)
      raise IOError, "socket closed"
    end)

    assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }

    assert_equal(%w[connect whisper_subscribe whisper_unsubscribe whisper_subscribe], replacement.map { |frame| frame["type"] })
    assert_equal Lunora.build_whisper_subscribe_frame("cursors"), replacement.last
  end

  def test_a_listener_closed_inside_the_corrective_join_ends_the_topic_left
    client = Lunora::Client.new("https://app.example")
    written = []
    leaves = []
    client.attach_socket(lambda do |frame|
      if frame["type"] == "whisper_subscribe" && written.size == 1
        # A second listener joins while the first join is sent, and that join fails.
        leaves << client.whisper_subscribe("cursors") { |_value| nil }
        written << frame
        raise IOError, "socket closed"
      end
      # It leaves while the join made on its behalf is sent, before that join lands.
      leaves.pop.call if frame["type"] == "whisper_subscribe" && !leaves.empty?
      written << frame
    end)

    assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }

    assert_equal Lunora.build_whisper_unsubscribe_frame("cursors"), written.last
    assert_equal(%w[connect whisper_subscribe whisper_subscribe whisper_unsubscribe], written.map { |frame| frame["type"] })
  end

  def test_a_failed_leave_after_a_failed_join_raises_the_join_error
    client = Lunora::Client.new("https://app.example")
    replacing = lambda do |frame|
      raise ArgumentError, "leave failed" if frame["type"] == "whisper_unsubscribe"
    end
    join_line = nil
    client.attach_socket(lambda do |frame|
      next unless frame["type"] == "whisper_subscribe"

      client.attach_socket(replacing)
      join_line = __LINE__ + 1
      raise IOError, "join failed"
    end)

    error = assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }

    assert_equal "join failed", error.message
    assert_includes error.backtrace.first, ":#{join_line}:"
  end

  # A client whose "cursors" join raised after it was sent, and whose corrective leave raised.
  def owing_client(written, leave_failures: 1, on_write: nil)
    client = Lunora::Client.new("https://app.example")
    failures = { "whisper_subscribe" => 1, "whisper_unsubscribe" => leave_failures }
    client.attach_socket(lambda do |frame|
      written << frame
      if failures.fetch(frame["type"], 0).positive?
        failures[frame["type"]] -= 1
        raise IOError, "#{frame["type"]} failed"
      end
      on_write&.call(client, frame)
    end)
    error = assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }
    assert_equal "whisper_subscribe failed", error.message, "the caller hears its join's error"
    assert_equal(%w[connect whisper_subscribe whisper_unsubscribe], written.map { |frame| frame["type"] })
    written.clear
    client
  end

  def test_an_owed_leave_is_sent_before_the_next_frame_on_the_socket
    written = []
    client = owing_client(written, leave_failures: 2)

    # The owed leave raises again: it stays owed, and the frame is sent anyway.
    assert client.whisper("typing", "first")
    assert client.whisper("typing", "second")
    client.whisper("typing", "third")

    leave = Lunora.build_whisper_unsubscribe_frame("cursors")
    assert_equal [leave, Lunora.build_whisper_frame("typing", "first"), leave, Lunora.build_whisper_frame("typing", "second"),
                  Lunora.build_whisper_frame("typing", "third")], written
  end

  def test_a_join_supersedes_an_owed_leave
    written = []
    client = owing_client(written)

    client.whisper_subscribe("cursors") { |_value| nil }
    client.whisper("typing", "hi")

    assert_equal [Lunora.build_whisper_subscribe_frame("cursors"), Lunora.build_whisper_frame("typing", "hi")], written
  end

  def test_a_join_made_while_an_owed_leave_is_sent_follows_it
    client = Lunora::Client.new("https://app.example")
    written = []
    failures = { "whisper_subscribe" => 1, "whisper_unsubscribe" => 1 }
    client.attach_socket(lambda do |frame|
      written << frame
      if failures.fetch(frame["type"], 0).positive?
        failures[frame["type"]] -= 1
        raise IOError, "#{frame["type"]} failed"
      end
      client.whisper_subscribe("cursors") { |_value| nil } if frame["type"] == "whisper_unsubscribe"
    end)
    assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }
    written.clear

    client.whisper("typing", "hi")

    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors"), Lunora.build_whisper_subscribe_frame("cursors"),
                  Lunora.build_whisper_frame("typing", "hi")], written
  end

  def test_a_new_socket_drops_the_owed_leaves
    written = []
    client = owing_client(written)
    replacement = []

    client.attach_socket(->(frame) { replacement << frame })
    client.whisper("typing", "hi")

    assert_equal(%w[connect whisper], replacement.map { |frame| frame["type"] })
    assert_empty written
  end

  def test_each_frame_sends_one_owed_leave_and_every_owed_leave_gets_its_turn
    client = Lunora::Client.new("https://app.example")
    written = []
    client.attach_socket(lambda do |frame|
      written << frame
      # Every join, and every leave of the three topics, keeps raising.
      raise IOError, "#{frame["type"]} failed" if %w[whisper_subscribe whisper_unsubscribe].include?(frame["type"])
    end)
    %w[a b c].each { |topic| assert_raises(IOError) { client.whisper_subscribe(topic) { |_value| nil } } }
    written.clear

    %w[one two three].each { |word| client.whisper("typing", word) }

    assert_equal(%w[whisper_unsubscribe whisper] * 3, written.map { |frame| frame["type"] }, "one owed leave per frame")
    assert_equal(%w[a b c], written.each_slice(2).map { |leave, _| leave["topic"] }.sort, "a leave that raises goes to the back")
  end

  def test_a_frame_whose_owed_leave_replaced_the_socket_is_not_sent_on_the_retired_one
    written = []
    replacement = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      owner.attach_socket(->(sent) { replacement << sent }) if frame["type"] == "whisper_unsubscribe"
    end)

    refute client.whisper("typing", "hi"), "the frame was not sent"

    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors")], written
    assert_equal(%w[connect], replacement.map { |frame| frame["type"] })
  end

  def test_a_frame_sent_from_inside_an_owed_leave_follows_it
    written = []
    events = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      events << [:sent, frame["type"]]
      # The shard caps a socket's topics: the leave may hold the slot this join needs.
      owner.whisper_subscribe("room:b") { |_value| nil } if frame["type"] == "whisper_unsubscribe"
      events << [:returned, frame["type"]]
    end)
    events.clear

    client.whisper("typing", "hi")

    assert_equal [[:sent, "whisper_unsubscribe"], [:returned, "whisper_unsubscribe"], [:sent, "whisper"], [:returned, "whisper"],
                  [:sent, "whisper_subscribe"], [:returned, "whisper_subscribe"]], events
  end

  def test_a_room_closed_behind_its_queued_join_is_left_after_it
    written = []
    rooms = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        rooms << owner.whisper_subscribe("room:b") { |_value| nil }
      elsif frame["type"] == "whisper" && !rooms.empty?
        rooms.pop.call
      end
    end)

    client.whisper("typing", "hi")

    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors"), Lunora.build_whisper_frame("typing", "hi"),
                  Lunora.build_whisper_subscribe_frame("room:b"), Lunora.build_whisper_unsubscribe_frame("room:b")], written,
                 "the leave follows the join it undoes"
  end

  def test_a_queued_join_that_raises_counts_as_failed_and_the_next_listener_sends_it_again
    client = Lunora::Client.new("https://app.example")
    written = []
    failures = { "whisper_subscribe" => 1, "whisper_unsubscribe" => 1, "room:b" => 1 }
    client.attach_socket(lambda do |frame|
      written << frame
      key = frame == Lunora.build_whisper_subscribe_frame("room:b") ? "room:b" : frame["type"]
      if failures.fetch(key, 0).positive?
        failures[key] -= 1
        raise IOError, "#{key} failed"
      end
      client.whisper_subscribe("room:b") { |_value| nil } if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
    end)
    assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }
    client.whisper("typing", "hi")

    refute client.whisper("room:b", "x"), "the room is not joined"
    written.clear
    client.whisper_subscribe("room:b") { |_value| nil }
    assert_equal [Lunora.build_whisper_subscribe_frame("room:b")], written, "the next listener sends the join again"
    assert client.whisper("room:b", "x")
  end

  def test_a_queued_leave_that_raises_for_a_closed_room_is_owed
    written = []
    rooms = []
    raised = false
    client = owing_client(written, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        rooms << owner.whisper_subscribe("room:b") { |_value| nil }
      elsif frame["type"] == "whisper" && !rooms.empty?
        rooms.pop.call
      elsif frame == Lunora.build_whisper_unsubscribe_frame("room:b") && !raised
        raised = true
        raise IOError, "leave failed"
      end
    end)
    client.whisper("typing", "hi")
    written.clear

    client.whisper("typing", "again")

    assert_equal [Lunora.build_whisper_unsubscribe_frame("room:b"), Lunora.build_whisper_frame("typing", "again")], written
  end

  def test_a_queued_query_subscribe_that_raises_is_due_for_retry
    written = []
    raised = false
    client = owing_client(written, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        owner.subscribe("messages:list", {}, ->(_value) {})
      elsif frame["type"] == "subscribe" && !raised
        raised = true
        raise IOError, "subscribe failed"
      end
    end)
    client.whisper("typing", "hi")
    written.clear

    assert_equal 1, client.retry_due_subscriptions
    assert_equal(%w[subscribe], written.map { |frame| frame["type"] }, "the query is subscribed again")
  end

  def test_queued_frames_stop_at_a_socket_the_frame_before_them_retired
    %w[whisper whisper_subscribe].each do |retiring|
      written = []
      replacement = []
      client = owing_client(written, on_write: lambda do |owner, frame|
        if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
          owner.whisper_subscribe("room:b") { |_value| nil }
          owner.whisper("typing", "queued")
        elsif frame["type"] == retiring && replacement.empty?
          owner.attach_socket(->(sent) { replacement << sent })
        end
      end)

      client.whisper("typing", "hi")

      kept = retiring == "whisper" ? 2 : written.index(Lunora.build_whisper_subscribe_frame("room:b")) + 1
      assert_equal kept, written.size, "nothing after the frame retiring it (#{retiring}) reaches the old socket"
      refute_includes written, Lunora.build_whisper_frame("typing", "queued")
      assert_includes replacement, Lunora.build_whisper_subscribe_frame("room:b"), "the new socket joins the room itself"
    end
  end

  def test_a_join_another_thread_makes_during_an_owed_leave_queues_behind_it
    written = []
    events = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      events << [:sent, frame["type"]]
      # The leave's sender waits for a worker's call into the client, which must not wait for the
      # leave in turn.
      Thread.new { owner.whisper_subscribe("room:b") { |_value| nil } }.join if frame["type"] == "whisper_unsubscribe"
      events << [:returned, frame["type"]]
    end)
    events.clear

    client.whisper("typing", "hi")

    assert_equal [[:sent, "whisper_unsubscribe"], [:returned, "whisper_unsubscribe"], [:sent, "whisper"], [:returned, "whisper"],
                  [:sent, "whisper_subscribe"], [:returned, "whisper_subscribe"]], events
  end

  def test_a_whisper_sent_during_an_owed_leave_is_reported_unsent
    written = []
    results = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      results << owner.whisper("typing", "inside") if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
    end)

    client.whisper("typing", "hi")

    assert_equal [false], results
    refute_includes written, Lunora.build_whisper_frame("typing", "inside")
  end

  def test_a_queued_leave_that_raises_is_sent_again_before_the_next_queued_join
    written = []
    rooms = {}
    raised = false
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        # At the shard's cap, room:x's leave frees the slot room:y's join needs.
        rooms.delete("x").call
        owner.whisper_subscribe("room:y") { |_value| nil }
      elsif frame == Lunora.build_whisper_unsubscribe_frame("room:x") && !raised
        raised = true
        raise IOError, "leave failed"
      end
    end)
    rooms["x"] = client.whisper_subscribe("room:x") { |_value| nil }
    written.clear

    client.whisper("typing", "hi")

    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors"), Lunora.build_whisper_frame("typing", "hi"),
                  Lunora.build_whisper_unsubscribe_frame("room:x"), Lunora.build_whisper_unsubscribe_frame("room:x"),
                  Lunora.build_whisper_subscribe_frame("room:y")], written
  end

  def test_a_shape_closed_behind_its_queued_subscribe_is_not_subscribed
    written = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      owner.subscribe_shape("messages", {}, ->(_rows) {}).call if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
    end)

    client.whisper("typing", "hi")

    refute_includes written.map { |frame| frame["type"] }, "shape_subscribe"
  end

  def test_a_queued_resend_keeps_its_query_frozen_until_it_goes_out_and_after_it_raises
    entry = fixture("ws-frames.json")["pageDeltaPoisonCases"].first
    freeze = entry["steps"][0]["frame"]
    later = entry["steps"][1]["frame"]
    written = []
    seen = []
    armed = false
    raised = false
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      if armed && frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        owner.resend_subscriptions
        # The re-subscribe is still queued: the dropped change is still unapplied.
        owner.handle_frame(JSON.generate(later))
      elsif armed && frame["type"] == "subscribe" && !raised
        raised = true
        raise IOError, "subscribe failed"
      end
    end)
    client.subscribe("messages:list", {}, ->(value) { seen << value }, ->(_error) {})
    client.handle_frame(JSON.generate(entry["seedFrame"]))
    client.handle_frame(JSON.generate(freeze))
    armed = true
    seen.clear

    client.whisper("typing", "hi")
    client.handle_frame(JSON.generate(later))

    assert_empty seen, "the cursor stays frozen while the re-subscribe waits and after it raised"
  end

  def test_a_queued_resend_that_raises_is_sent_again_at_the_retry_deadline
    written = []
    armed = false
    raised = false
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      if armed && frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        owner.resend_subscriptions
      elsif armed && frame["type"] == "subscribe" && !raised
        raised = true
        raise IOError, "subscribe failed"
      end
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    armed = true
    client.whisper("typing", "hi")

    deadline = client.next_subscription_retry_at
    refute_nil deadline, "the failed re-subscribe reports when to try again"
    written.clear
    client.retry_due_subscriptions(deadline)

    assert_equal(%w[subscribe], written.map { |frame| frame["type"] })
  end

  def test_a_subscribe_made_as_the_drain_finds_its_queue_empty_is_sent
    written = []
    hook = nil
    client = owing_client(written, on_write: lambda do |owner, frame|
      next unless frame["type"] == "whisper"

      # The next release of the client lock is the drain's look at its queue.
      hook = lambda do
        hook = nil
        Thread.new { owner.subscribe("messages:list", {}, ->(_value) {}) }.join
      end
    end)
    inner = client.instance_variable_get(:@mutex)
    hooked = Object.new
    hooked.define_singleton_method(:synchronize) do |&block|
      inner.synchronize(&block)
    ensure
      callback = hook
      callback&.call
    end
    client.instance_variable_set(:@mutex, hooked)
    written.clear

    client.whisper("typing", "hi")

    assert_includes written.map { |frame| frame["type"] }, "subscribe", "the subscribe reached the socket"
  end

  def refuse(client, topic)
    client.handle_frame(JSON.generate({ "code" => "NOT_IMPLEMENTED", "error" => { "code" => "NOT_IMPLEMENTED", "message" => "unsupported" },
                                        "topic" => topic, "type" => "error" }))
  end

  def test_refusal_callbacks_closing_each_others_rooms_on_two_threads_both_finish
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(_frame) {})
    a_in = Queue.new
    b_in = Queue.new
    leaves = {}
    leaves["a"] = client.whisper_subscribe("room:a", on_error: lambda { |_error|
      a_in << true
      b_in.pop
      leaves["b"].call
    }) { |_value| nil }
    leaves["b"] = client.whisper_subscribe("room:b", on_error: lambda { |_error|
      b_in << true
      a_in.pop
      leaves["a"].call
    }) { |_value| nil }

    %w[room:a room:b].map { |topic| Thread.new { refuse(client, topic) } }.each(&:join)

    assert_empty client.instance_variable_get(:@whispers), "both rooms closed and both deliveries returned"
  end

  def test_a_refusal_callback_waiting_on_another_refusal_of_its_client_finishes
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(_frame) {})
    heard = []
    client.whisper_subscribe("room:a", on_error: lambda { |_error|
      heard << "a"
      Thread.new { refuse(client, "room:b") }.join
    }) { |_value| nil }
    client.whisper_subscribe("room:b", on_error: ->(_error) { heard << "b" }) { |_value| nil }

    refuse(client, "room:a")

    assert_equal %w[a b], heard
  end

  def test_a_refusal_callback_waiting_on_a_refusal_of_the_same_listener_finishes
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(_frame) {})
    heard = []
    cap = JSON.generate({ "error" => { "code" => "TOO_MANY_WHISPER_TOPICS", "message" => "cap" }, "type" => "error" })
    client.whisper_subscribe("room:a", on_error: lambda { |error|
      heard << error.code
      Thread.new { client.handle_frame(cap) }.join if heard.size == 1
    }) { |_value| nil }

    refuse(client, "room:a")

    assert_equal %w[NOT_IMPLEMENTED TOO_MANY_WHISPER_TOPICS], heard
  end

  def test_a_refusal_never_reaches_a_listener_after_its_socket_was_replaced
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(_frame) {})
    heard = []
    client.whisper_subscribe("room:a", on_error: ->(_error) { client.attach_socket(->(_frame) {}) }) { |_value| nil }
    client.whisper_subscribe("room:a", on_error: ->(error) { heard << error }) { |_value| nil }

    refuse(client, "room:a")

    assert_empty heard, "the second listener has joined again on the replacement"
  end

  def test_a_resend_sent_behind_an_owed_leave_keeps_its_cursor_when_it_raises
    entry = fixture("ws-frames.json")["pageDeltaPoisonCases"].first
    written = []
    settled = []
    armed = false
    raised = false
    client = owing_client(written, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors") && !settled.empty?
        # The re-subscribe waits behind this leave: the old stream's settled must not move its cursor.
        owner.handle_frame(JSON.generate(settled.pop))
      elsif armed && frame["type"] == "subscribe" && !raised
        raised = true
        raise IOError, "subscribe failed"
      end
    end)
    client.subscribe("messages:list", {}, ->(_value) {}, ->(_error) {})
    client.handle_frame(JSON.generate(entry["seedFrame"]))
    client.handle_frame(JSON.generate(entry["steps"][0]["frame"]))
    id = written.find { |frame| frame["type"] == "subscribe" }["id"]
    settled << { "cursor" => 10_000, "id" => id, "type" => "settled" }
    armed = true
    client.instance_variable_get(:@owed_whisper_leaves) << "cursors"
    written.clear

    assert_raises(IOError) { client.resend_subscriptions }
    client.resend_subscriptions

    replays = written.select { |frame| frame["type"] == "subscribe" }
    assert_equal replays[0], replays[1], "the next replay resumes from the same cursor"
  end

  def test_a_replay_that_raises_after_an_old_stream_frame_was_dropped_keeps_its_query_frozen
    written = []
    armed = false
    raised = false
    id = nil
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      next unless armed

      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        # Dropped: the replay waits behind this leave.
        owner.handle_frame(JSON.generate({ "cursor" => 7, "delta" => ["older"], "id" => id, "type" => "delta" }))
      elsif frame["type"] == "subscribe" && !raised
        raised = true
        # Answered by the old stream before the write fails: it must not move the cursor either.
        owner.handle_frame(JSON.generate({ "cursor" => 9, "id" => id, "type" => "settled" }))
        raise IOError, "subscribe failed"
      end
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    id = written.find { |frame| frame["type"] == "subscribe" }["id"]
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    written.clear
    armed = true

    assert_raises(IOError) { client.resend_subscriptions }
    armed = false
    client.handle_frame(JSON.generate({ "cursor" => 10, "id" => id, "type" => "settled" }))
    client.resend_subscriptions

    replays = written.select { |frame| frame["type"] == "subscribe" }
    refute replays[1]["query"].key?("sinceSeq"), "the next replay asks for a snapshot, not a resume past the dropped change"
  end

  # A mutation's confirmation is checked against the cursor: rewound under the delta, it would keep the
  # overlay on a base that already holds the write.
  def test_a_replay_that_raises_after_an_old_stream_delta_applied_keeps_that_delta_with_its_cursor
    written = []
    armed = false
    raised = false
    id = nil
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      next unless armed

      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        # Dropped: the replay waits behind this leave.
        owner.handle_frame(JSON.generate({ "cursor" => 7, "delta" => ["older"], "id" => id, "type" => "delta" }))
      elsif frame["type"] == "subscribe" && !raised
        raised = true
        # Applied by the old stream before the write fails.
        owner.handle_frame(JSON.generate({ "cursor" => 9, "delta" => ["newer"], "id" => id, "type" => "delta" }))
        raise IOError, "subscribe failed"
      end
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    id, entry = client.instance_variable_get(:@subscriptions).first
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    written.clear
    armed = true

    assert_raises(IOError) { client.resend_subscriptions }
    armed = false
    assert_equal [["newer"], 9], [entry[:state].server_base, entry[:cursor]], "the applied delta keeps its cursor"
    client.resend_subscriptions

    replays = written.select { |frame| frame["type"] == "subscribe" }
    refute replays[1]["query"].key?("sinceSeq"), "the next replay asks for a snapshot"
  end

  def test_a_held_replay_that_raises_after_an_identity_change_does_not_resume_the_old_identity
    written = []
    armed = false
    id = nil
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      next unless armed

      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        owner.identity = "bob"
        # The old stream, dropped while the replay waits behind this leave.
        owner.handle_frame(JSON.generate({ "cursor" => 7, "delta" => ["older"], "epoch" => "e1", "id" => id, "type" => "delta" }))
      elsif frame["type"] == "subscribe"
        armed = false
        raise IOError, "subscribe failed"
      end
    end)
    client.identity = "alice"
    client.subscribe("messages:list", {}, ->(_value) {})
    id = written.find { |frame| frame["type"] == "subscribe" }["id"]
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "epoch" => "e1", "id" => id, "type" => "data" }))
    written.clear
    armed = true

    assert_raises(IOError) { client.resend_subscriptions }
    client.resend_subscriptions

    replay = written.select { |frame| frame["type"] == "subscribe" }.last
    refute replay["query"].key?("sinceSeq"), "the new identity's replay resumes from nothing"
    refute replay["query"].key?("sinceEpoch")
  end

  # The snapshot already holds the change the frozen query lacked: no rollback under it.
  def test_a_replay_that_raises_after_a_snapshot_reached_it_keeps_that_snapshot
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(lambda do |frame|
      next unless frame["type"] == "subscribe" && frame["query"].key?("sinceSeq")

      client.handle_frame(JSON.generate({ "cursor" => 20, "data" => ["new"], "id" => frame["id"], "type" => "data" }))
      raise IOError, "subscribe failed"
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    id, entry = client.instance_variable_get(:@subscriptions).first
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    entry[:poisoned] = true

    assert_raises(IOError) { client.resend_subscriptions }

    assert_equal 20, entry[:cursor], "the snapshot's cursor stands"
    refute entry[:poisoned], "and its snapshot is not frozen again"
  end

  def test_a_replay_that_raises_after_an_identity_change_resumes_from_nothing
    client = Lunora::Client.new("https://app.example")
    client.identity = "alice"
    client.attach_socket(lambda do |frame|
      next unless frame["type"] == "subscribe" && frame["query"].key?("sinceSeq")

      client.identity = "bob"
      raise IOError, "subscribe failed"
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    id, entry = client.instance_variable_get(:@subscriptions).first
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    entry[:poisoned] = true

    assert_raises(IOError) { client.resend_subscriptions }

    assert_nil entry[:cursor], "the previous identity's position is not restored"
    refute entry[:poisoned], "nor its freeze"
  end

  def test_a_queued_replay_that_raises_after_an_old_stream_frame_was_dropped_keeps_its_query_frozen
    written = []
    armed = false
    raised = false
    id = nil
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      next unless armed

      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        owner.resend_subscriptions
        # Dropped: the replay is queued behind this leave.
        owner.handle_frame(JSON.generate({ "cursor" => 7, "delta" => ["older"], "id" => id, "type" => "delta" }))
      elsif frame["type"] == "subscribe" && !raised
        raised = true
        # Answered by the old stream before the write fails: it must not move the cursor either.
        owner.handle_frame(JSON.generate({ "cursor" => 9, "id" => id, "type" => "settled" }))
        raise IOError, "subscribe failed"
      end
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    id = written.find { |frame| frame["type"] == "subscribe" }["id"]
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    armed = true

    client.whisper("typing", "hi")
    armed = false
    client.handle_frame(JSON.generate({ "cursor" => 10, "id" => id, "type" => "settled" }))
    deadline = client.next_subscription_retry_at
    written.clear
    client.retry_due_subscriptions(deadline)

    replay = written.find { |frame| frame["type"] == "subscribe" }
    refute replay["query"].key?("sinceSeq"), "the next replay asks for a snapshot, not a resume past the dropped change"
  end

  # Nothing else pumps the line on a socket that stays open: the failed replay's own deadline sends it.
  def test_a_replay_that_raises_after_its_cleanup_dropped_a_frame_is_sent_at_the_retry_deadline
    written = []
    id = nil
    raised = false
    gone = Lunora.build_unsubscribe_frame("gone")
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(lambda do |frame|
      written << frame
      if frame == gone
        # Dropped: the replay waits behind this unsubscribe.
        client.handle_frame(JSON.generate({ "cursor" => 7, "delta" => ["older"], "id" => id, "type" => "delta" }))
      elsif frame["type"] == "subscribe" && frame["query"].key?("sinceSeq") && !raised
        raised = true
        raise IOError, "subscribe failed"
      end
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    id = client.instance_variable_get(:@subscriptions).keys.first
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = gone

    assert_raises(IOError) { client.resend_subscriptions }
    deadline = client.next_subscription_retry_at
    refute_nil deadline, "the failed replay has a retry deadline of its own"
    written.clear
    client.retry_due_subscriptions(deadline)

    assert_equal([5], written.select { |frame| frame["type"] == "subscribe" }.map { |frame| frame["query"]["sinceSeq"] },
                 "the replay goes out at its deadline, from before the dropped change")
  end

  def test_old_stream_frames_leave_a_replay_held_behind_an_owed_leave_alone
    written = []
    seen = []
    armed = false
    id = nil
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      next unless armed

      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        # The replay waits behind this leave: none of the old stream's frames may move its base or cursor.
        [{ "cursor" => 7, "data" => ["old"], "type" => "data" }, { "cursor" => 8, "delta" => ["older"], "type" => "delta" },
         { "cursor" => 9, "type" => "resume" }, { "cursor" => 10, "type" => "settled" }].each do |old|
          owner.handle_frame(JSON.generate(old.merge("id" => id)))
        end
      elsif frame["type"] == "subscribe"
        # Answered before its write returns, so the hold is already lifted.
        owner.handle_frame(JSON.generate({ "cursor" => 20, "data" => ["new"], "id" => id, "type" => "data" }))
      end
    end)
    client.subscribe("messages:list", {}, ->(value) { seen << value })
    id = written.find { |frame| frame["type"] == "subscribe" }["id"]
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    seen.clear
    written.clear
    armed = true

    client.resend_subscriptions

    assert_equal [["new"]], seen, "only the replay's own answer is delivered"
    replay = written.find { |frame| frame["type"] == "subscribe" }
    assert_equal 5, replay["query"]["sinceSeq"], "the replay resumes from the cursor it was built with"
    assert_equal 20, client.instance_variable_get(:@subscriptions)[id][:cursor], "the replay's answer moved the cursor"
  end

  def test_a_frame_for_a_resend_queued_behind_an_owed_leave_keeps_its_slot
    written = []
    held = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      next unless frame == Lunora.build_whisper_unsubscribe_frame("cursors")

      owner.resend_subscriptions
      id = owner.instance_variable_get(:@subscriptions).keys.first
      owner.handle_frame(JSON.generate({ "id" => id, "type" => "ack" }))
      held << owner.instance_variable_get(:@resubscribe_slots).key?(id)
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    client.whisper("typing", "hi")

    assert_equal [true], held, "the old stream's frame does not answer a replay never sent"
  end

  def test_a_queued_unsubscribe_that_raises_is_sent_before_the_next_frame
    written = []
    closes = []
    raised = false
    # The second leave raises during subscribe, so the leave is still owed when the whisper goes out.
    client = owing_client(written, leave_failures: 2, on_write: lambda do |_owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors") && !closes.empty?
        closes.pop.call
      elsif frame["type"] == "unsubscribe" && !raised
        raised = true
        raise IOError, "unsubscribe failed"
      end
    end)
    closes << client.subscribe("messages:list", {}, ->(_value) {})
    client.whisper("typing", "hi")
    written.clear

    client.whisper("typing", "again")

    assert_equal(%w[unsubscribe whisper], written.map { |frame| frame["type"] })
  end

  def test_an_owed_unsubscribe_whose_send_replaces_the_socket_keeps_the_frame_off_it
    written = []
    closes = []
    raised = false
    replace = false
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors") && !closes.empty?
        closes.pop.call
      elsif frame["type"] == "unsubscribe" && !raised
        raised = true
        raise IOError, "unsubscribe failed"
      elsif frame["type"] == "unsubscribe" && replace
        replace = false
        owner.attach_socket(->(_frame) {})
      end
    end)
    closes << client.subscribe("messages:list", {}, ->(_value) {})
    client.whisper("typing", "hi")
    replace = true
    written.clear

    refute client.whisper("typing", "again"), "the whisper was not sent"
    assert_equal(%w[unsubscribe], written.map { |frame| frame["type"] })
  end

  def test_a_drain_sends_an_owed_unsubscribe_before_a_queued_subscribe
    written = []
    closes = []
    raised = false
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors") && !closes.empty?
        closes.pop.call
        owner.subscribe("messages:other", {}, ->(_value) {})
      elsif frame["type"] == "unsubscribe" && !raised
        raised = true
        raise IOError, "unsubscribe failed"
      end
    end)
    closes << client.subscribe("messages:list", {}, ->(_value) {})
    written.clear

    client.whisper("typing", "hi")

    assert_equal(%w[whisper_unsubscribe whisper unsubscribe unsubscribe subscribe], written.map { |frame| frame["type"] })
  end

  def test_a_resend_queued_behind_an_owed_leave_stays_frozen_while_an_owed_unsubscribe_goes_ahead_of_it
    written = []
    frozen = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        owner.resend_subscriptions
      elsif frame == Lunora.build_unsubscribe_frame("gone:2")
        id = owner.instance_variable_get(:@subscriptions).keys.first
        frozen << owner.instance_variable_get(:@unsent_replays).include?(id)
      end
    end)
    owed = client.instance_variable_get(:@owed_unsubscribes)
    %w[gone:1 gone:2].each { |gone| owed[gone] = Lunora.build_unsubscribe_frame(gone) }
    client.subscribe("messages:list", {}, ->(_value) {})

    assert_equal [true], frozen, "the old stream's frames cannot move the cursor of a replay not yet sent"
  end

  def test_a_resend_sent_behind_an_owed_unsubscribe_stays_frozen_until_it_goes_out
    frozen = []
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(lambda do |frame|
      next unless frame == Lunora.build_unsubscribe_frame("gone")

      id = client.instance_variable_get(:@subscriptions).keys.first
      frozen << client.instance_variable_get(:@unsent_replays).include?(id)
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    client.resend_subscriptions

    assert_equal [true], frozen
    assert_empty client.instance_variable_get(:@unsent_replays), "the freeze lifts once the replay is sent"
  end

  # A Thread#raise that lands as the idle flush claims the socket's drain, before its cleanup is
  # installed, must not leave the socket draining with nobody to release it.
  def test_an_interrupt_as_the_owed_flush_claims_the_drain_leaves_later_writes_unqueued
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { written << frame })
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    deadline = client.next_subscription_retry_at
    armed = true
    client.instance_variable_get(:@attachment).define_singleton_method(:draining=) do |owner|
      super(owner)
      next unless owner && armed

      armed = false
      # Delivered as from another thread: at once unless interrupts are deferred.
      Thread.current.raise(interrupted)
    end
    written.clear

    assert_raises(interrupted) { client.retry_due_subscriptions(deadline) }
    client.subscribe("messages:list", {}, ->(_value) {})

    assert_equal(%w[unsubscribe subscribe], written.map { |frame| frame["type"] }, "the next write reaches the transport")
  end

  def test_a_replay_behind_an_interrupted_owed_unsubscribe_is_sent_and_answered_at_the_next_retry
    written = []
    seen = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    interrupt = true
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(lambda do |frame|
      if interrupt && frame == Lunora.build_unsubscribe_frame("gone")
        interrupt = false
        raise interrupted
      end
      written << frame
    end)
    client.subscribe("messages:list", {}, ->(value) { seen << value })
    id = client.instance_variable_get(:@subscriptions).keys.first
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    seen.clear
    written.clear

    assert_raises(interrupted) { client.resend_subscriptions }
    # The idle flush pays the owed unsubscribe first, so the replay is sent with no debt ahead.
    client.next_subscription_retry_at
    client.retry_due_subscriptions(Lunora.monotonic_now + 3600)

    assert_equal Lunora.build_unsubscribe_frame("gone"), written.first
    replays = written.select { |frame| frame["type"] == "subscribe" }
    assert_equal 1, replays.size, "the replay goes out once the owed unsubscribe is paid"
    assert_equal 5, replays.first["query"]["sinceSeq"], "it resumes from the cursor it was built with"
    client.handle_frame(JSON.generate({ "cursor" => 20, "data" => ["new"], "id" => id, "type" => "data" }))
    assert_equal [["new"]], seen, "the replay's answer is applied"
  end

  # Raises +exception+ on the calling thread as from another one, the next time +method+ returns while
  # +armed+ answers true: at once unless interrupts are deferred there.
  def interrupt_after(client, method, exception, armed)
    client.define_singleton_method(method) do |*args, **opts|
      result = super(*args, **opts)
      Thread.current.raise(exception) if armed.call(result)
      result
    end
  end

  # An interrupt pending as the pump claims a replay lands only once the handler that restores it is
  # installed: the replay goes out at a later retry, and its answer is applied.
  def test_an_interrupt_as_the_pump_claims_a_replay_restores_it
    written = []
    seen = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { written << frame })
    client.subscribe("messages:list", {}, ->(value) { seen << value })
    id = client.instance_variable_get(:@subscriptions).keys.first
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    armed = true
    interrupt_after(client, :claim_paced_resubscribe, interrupted, lambda { |item|
      next false unless item && armed

      armed = false
      true
    })
    written.clear
    seen.clear

    assert_raises(interrupted) { client.resend_subscriptions }
    client.retry_due_subscriptions(Lunora.monotonic_now + 3600)

    assert_equal [5], written.select { |frame| frame["type"] == "subscribe" }.map { |frame| frame["query"]["sinceSeq"] },
                 "the claimed replay goes out"
    client.handle_frame(JSON.generate({ "cursor" => 20, "data" => ["new"], "id" => id, "type" => "data" }))
    assert_equal [["new"]], seen, "and its answer is applied"
  end

  # A Thread#raise pending as a write takes an owed unsubscribe lands only once the handler that owes it
  # again is installed.
  def test_an_interrupt_as_a_write_takes_an_owed_unsubscribe_leaves_it_owed
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { written << frame })
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    armed = true
    # Arrives once the unsubscribe is taken, before the write that carries it starts.
    client.define_singleton_method(:send_claimed_write) do |*args|
      if armed
        armed = false
        Thread.current.raise(interrupted)
      end
      super(*args)
    end
    written.clear

    assert_raises(interrupted) { client.whisper("typing", "hi") }
    client.retry_due_subscriptions(client.next_subscription_retry_at)

    assert_equal [Lunora.build_unsubscribe_frame("gone")], written.last(1), "the next retry sends it"
  end

  def test_an_interrupt_as_the_owed_flush_takes_an_unsubscribe_leaves_it_owed
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { written << frame })
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    deadline = client.next_subscription_retry_at
    armed = true
    interrupt_after(client, :drop_paid_owed_deadline, interrupted, lambda { |_|
      next false unless armed

      armed = false
      true
    })
    written.clear

    assert_raises(interrupted) { client.retry_due_subscriptions(deadline) }
    client.retry_due_subscriptions(client.next_subscription_retry_at)

    assert_equal [Lunora.build_unsubscribe_frame("gone")], written.last(1), "the next retry sends it"
  end

  def test_an_interrupt_as_the_owed_flush_takes_a_leave_leaves_it_owed
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    client = owing_client(written)
    deadline = client.next_subscription_retry_at
    armed = true
    interrupt_after(client, :drop_paid_owed_deadline, interrupted, lambda { |_|
      next false unless armed

      armed = false
      true
    })

    assert_raises(interrupted) { client.retry_due_subscriptions(deadline) }
    written.clear
    client.retry_due_subscriptions(client.next_subscription_retry_at)

    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors")], written, "the next retry sends it"
  end

  # An interrupt as an owed leave's retry claims the topic's writer must not keep the topic busy: the
  # leave goes out at the next retry, and a later listener's join is sent.
  def test_an_interrupt_as_an_owed_leave_claims_its_topic_leaves_the_topic_writable
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    client = owing_client(written)
    deadline = client.next_subscription_retry_at
    armed = true
    interrupt_after(client, :claim_whisper_membership, interrupted, lambda { |claimed|
      next false unless claimed && armed

      armed = false
      true
    })

    assert_raises(interrupted) { client.retry_due_subscriptions(deadline) }
    written.clear
    client.retry_due_subscriptions(client.next_subscription_retry_at)
    client.whisper_subscribe("cursors") { |_value| nil }

    assert_equal(%w[whisper_unsubscribe whisper_subscribe], written.map { |frame| frame["type"] })
  end

  def test_an_interrupt_as_a_join_claims_its_topic_leaves_the_topic_writable
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { written << frame })
    armed = true
    interrupt_after(client, :claim_whisper_membership, interrupted, lambda { |claimed|
      next false unless claimed && armed

      armed = false
      true
    })

    assert_raises(interrupted) { client.whisper_subscribe("cursors") { |_value| nil } }

    refute client.instance_variable_get(:@whisper_memberships)["cursors"]&.writing, "the topic has no writer left"
  end

  # An interrupt as a drain takes a queued replay off the queue, before it is recorded in flight, must not
  # lose it: the replay is restored and goes out at a later retry, and its answer is applied.
  def test_an_interrupt_as_a_drain_takes_a_queued_replay_restores_it
    written = []
    seen = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    resend = false
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(lambda do |frame|
      written << frame
      next unless resend && frame == Lunora.build_unsubscribe_frame("gone")

      resend = false
      # Queued behind the idle flush's drain.
      client.resend_subscriptions
    end)
    client.subscribe("messages:list", {}, ->(value) { seen << value })
    id = client.instance_variable_get(:@subscriptions).keys.first
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    deadline = client.next_subscription_retry_at
    armed = true
    interrupt_after(client, :next_queued, interrupted, lambda { |taken|
      next false unless taken && taken[0]["type"] == "subscribe" && armed

      armed = false
      true
    })
    seen.clear
    written.clear
    resend = true

    assert_raises(interrupted) { client.retry_due_subscriptions(deadline) }
    client.retry_due_subscriptions(Lunora.monotonic_now + 3600)

    replays = written.select { |frame| frame["type"] == "subscribe" }
    assert_equal 1, replays.size, "the restored replay goes out"
    assert_equal 5, replays.first["query"]["sinceSeq"]
    client.handle_frame(JSON.generate({ "cursor" => 20, "data" => ["new"], "id" => id, "type" => "data" }))
    assert_equal [["new"]], seen, "the replay's answer is applied"
  end

  # An interrupt landing after another drain has queued a replay leaves the replay to that drain: its
  # query stays frozen until it goes out, and it goes out once.
  def test_an_interrupt_after_a_replay_is_queued_leaves_it_to_the_drain
    written = []
    seen = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    resend = false
    armed = false
    id = nil
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(lambda do |frame|
      written << frame
      next unless resend && frame == Lunora.build_unsubscribe_frame("gone")

      resend = false
      armed = true
      assert_raises(interrupted) { client.resend_subscriptions }
      # The old stream, handled before the drain sends the replay.
      client.handle_frame(JSON.generate({ "cursor" => 9, "data" => ["old"], "id" => id, "type" => "data" }))
    end)
    client.subscribe("messages:list", {}, ->(value) { seen << value })
    id = client.instance_variable_get(:@subscriptions).keys.first
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    deadline = client.next_subscription_retry_at
    interrupt_after(client, :hold_freeze, interrupted, lambda { |_|
      next false unless armed

      armed = false
      true
    })
    seen.clear
    written.clear
    resend = true

    client.retry_due_subscriptions(deadline)
    client.retry_due_subscriptions(Lunora.monotonic_now + 3600)

    replays = written.select { |frame| frame["type"] == "subscribe" }
    assert_equal 1, replays.size, "the queued replay goes out once"
    assert_equal 5, replays.first["query"]["sinceSeq"]
    assert_empty seen, "the old stream's frame does not move the held query"
  end

  def test_an_owed_unsubscribe_goes_out_at_its_retry_deadline_on_an_idle_socket
    written = []
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { written << frame })
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = Lunora.build_unsubscribe_frame("gone")
    written.clear

    deadline = client.next_subscription_retry_at
    refute_nil deadline, "an owed frame has a deadline"
    client.retry_due_subscriptions(deadline - 0.001)
    assert_empty written, "not before it"
    client.retry_due_subscriptions(deadline)

    assert_equal [Lunora.build_unsubscribe_frame("gone")], written
    assert_nil client.next_subscription_retry_at, "nothing is owed any more"
  end

  def test_an_owed_leave_that_raises_at_its_retry_deadline_is_tried_again_at_the_next
    written = []
    client = owing_client(written, leave_failures: 2)

    first = client.next_subscription_retry_at
    client.retry_due_subscriptions(first)
    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors")], written, "the leave was tried"
    second = client.next_subscription_retry_at
    refute_nil second, "it raised, so it is owed again"
    assert_operator second, :>, first
    client.retry_due_subscriptions(second)

    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors")] * 2, written
    assert_nil client.next_subscription_retry_at
  end

  def test_an_owed_flush_due_during_a_drain_keeps_its_deadline
    written = []
    due = nil
    client = owing_client(written, leave_failures: 2, on_write: lambda do |owner, frame|
      next unless frame["type"] == "whisper" && due.nil?

      # The leave ahead of this frame raised again, so it is owed, and its deadline comes due mid-drain.
      due = owner.next_subscription_retry_at
      owner.retry_due_subscriptions(due)
    end)
    client.whisper("typing", "hi")
    written.clear

    client.retry_due_subscriptions(due)

    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors")], written, "the owed leave goes out at that deadline"
  end

  def test_a_join_made_during_an_interrupted_owed_leave_is_sent
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    interrupt = true
    client = owing_client(written, on_write: lambda do |owner, frame|
      next unless interrupt && frame["type"] == "whisper_unsubscribe"

      interrupt = false
      # Defers its join to the leave's writer, which the interrupt then unwinds.
      owner.whisper_subscribe("cursors") { |_value| nil }
      raise interrupted
    end)

    assert_raises(interrupted) { client.retry_due_subscriptions(client.next_subscription_retry_at) }
    client.retry_due_subscriptions(client.next_subscription_retry_at || (Lunora.monotonic_now + 3600))

    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors"), Lunora.build_whisper_subscribe_frame("cursors")], written
    assert client.whisper("cursors", "hi"), "the room takes whispers again"
  end

  # A retry call that finds a drain under way leaves the owed deadline alone: when the drain pays the
  # old debt and owes a new frame meanwhile, the new one waits an ack window of its own.
  def test_debt_owed_while_a_retry_call_skips_a_drain_waits_its_own_window
    client = Lunora::Client.new("https://app.example")
    gone = Lunora.build_unsubscribe_frame("gone")
    leave = Lunora.build_whisper_unsubscribe_frame("cursors")
    entered = Queue.new
    go = Queue.new
    client.attach_socket(lambda do |frame|
      if frame == gone
        entered << true
        go.pop(timeout: WAIT)
      end
      raise IOError, "leave failed" if frame == leave
    end)
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = gone
    client.instance_variable_get(:@owed_whisper_leaves) << "cursors"
    due = Lunora.monotonic_now
    client.instance_variable_set(:@owed_flush_at, due)
    mutex = ReleaseHookedMutex.new
    client.instance_variable_set(:@mutex, mutex)
    # Drains the owed leave behind the owed unsubscribe, blocked in the transport on the latter.
    drainer = Thread.new { client.whisper("typing", "hi") }
    assert entered.pop(timeout: WAIT), "the drain is blocked writing the owed unsubscribe"
    caller = Thread.current
    releases = 0
    mutex.after_release = lambda do
      next unless Thread.current.equal?(caller) && (releases += 1) == 2

      # Past the retry call's look at the drain: the drain pays the old debt, and its leave raises, so
      # the leave is owed anew.
      go << true
      drainer.join(WAIT)
    end

    begin
      client.retry_due_subscriptions(due)
    ensure
      mutex.after_release = nil
      go << true
      assert drainer.join(WAIT), "the drain ends"
    end

    assert_operator client.next_subscription_retry_at, :>, due, "the new debt does not inherit the deadline that came due"
  end

  def test_a_join_interrupted_after_an_owed_leave_went_out_is_sent_at_the_next_deadline
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    interrupt = true
    client = owing_client(written, on_write: lambda do |owner, frame|
      # Defers its join to the leave's writer, which sends it once the leave is out.
      owner.whisper_subscribe("cursors") { |_value| nil } if frame["type"] == "whisper_unsubscribe"
      next unless interrupt && frame["type"] == "whisper_subscribe"

      interrupt = false
      raise interrupted
    end)

    assert_raises(interrupted) { client.retry_due_subscriptions(client.next_subscription_retry_at) }
    client.retry_due_subscriptions(client.next_subscription_retry_at || (Lunora.monotonic_now + 3600))

    join = Lunora.build_whisper_subscribe_frame("cursors")
    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors"), join, join], written
    assert client.whisper("cursors", "hi"), "the room takes whispers again"
  end

  def test_an_owed_leave_interrupted_at_its_retry_deadline_is_sent_at_the_next
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    interrupt = true
    client = owing_client(written, on_write: lambda do |_owner, frame|
      next unless interrupt && frame["type"] == "whisper_unsubscribe"

      interrupt = false
      raise interrupted
    end)

    assert_raises(interrupted) { client.retry_due_subscriptions(client.next_subscription_retry_at) }
    second = client.next_subscription_retry_at
    refute_nil second, "the interrupted leave is still owed"
    client.retry_due_subscriptions(second)

    assert_equal [Lunora.build_whisper_unsubscribe_frame("cursors")] * 2, written
    assert_nil client.next_subscription_retry_at
  end

  def test_an_owed_frame_paid_by_a_later_frame_takes_its_deadline_with_it
    written = []
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { written << frame })
    owed = client.instance_variable_get(:@owed_unsubscribes)
    owed["gone:1"] = Lunora.build_unsubscribe_frame("gone:1")
    armed = client.next_subscription_retry_at
    client.whisper("typing", "hi")
    owed["gone:2"] = Lunora.build_unsubscribe_frame("gone:2")
    written.clear

    client.retry_due_subscriptions(armed)

    assert_empty written, "a frame owed after the last one was paid waits a whole ack window"
  end

  def test_a_replacement_socket_gets_its_own_owed_frame_deadline
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(_frame) {})
    owed = client.instance_variable_get(:@owed_unsubscribes)
    owed["gone:1"] = Lunora.build_unsubscribe_frame("gone:1")
    first = client.next_subscription_retry_at
    client.attach_socket(->(_frame) {})
    owed["gone:2"] = Lunora.build_unsubscribe_frame("gone:2")

    assert_operator client.next_subscription_retry_at, :>, first, "a full ack window from now, not the old socket's deadline"
  end

  def test_a_detached_or_closed_client_lets_go_of_its_socket_sender
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(_frame) {})
    client.detach_socket
    assert_nil client.instance_variable_get(:@attachment), "detach"
    client.attach_socket(->(_frame) {})
    client.close
    assert_nil client.instance_variable_get(:@attachment), "close"
  end

  def test_a_resend_queued_behind_an_owed_leave_keeps_its_slot_past_its_ack_deadline
    written = []
    held = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      next unless frame == Lunora.build_whisper_unsubscribe_frame("cursors")

      owner.resend_subscriptions
      owner.retry_due_subscriptions(Lunora.monotonic_now + 3600)
      held << owner.instance_variable_get(:@resubscribe_slots).key?(owner.instance_variable_get(:@subscriptions).keys.first)
    end)
    client.subscribe("messages:list", {}, ->(_value) {})

    assert_equal [true], held, "a replay not yet sent has no answer to wait for"
  end

  def test_a_queued_shape_subscribe_that_raises_reaches_its_error_callback
    written = []
    errors = []
    client = owing_client(written, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        owner.subscribe_shape("messages", {}, ->(_rows) {}, ->(error) { errors << error })
      elsif frame["type"] == "shape_subscribe"
        raise IOError, "shape_subscribe failed"
      end
    end)
    client.whisper("typing", "hi")

    assert_equal 1, errors.size, "the shape hears its subscribe was not sent"
  end

  def test_a_queued_subscribe_interrupted_outside_standard_error_is_due_for_retry
    written = []
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Thread#raise of a non-StandardError
    client = owing_client(written, on_write: lambda do |owner, frame|
      if frame == Lunora.build_whisper_unsubscribe_frame("cursors")
        owner.subscribe("messages:list", {}, ->(_value) {})
      elsif frame["type"] == "subscribe"
        raise interrupted
      end
    end)

    assert_raises(interrupted) { client.whisper("typing", "hi") }
    refute_nil client.next_subscription_retry_at, "the interrupted subscribe is retried"
  end

  def test_a_refusal_never_reaches_a_listener_after_another_thread_closed_it
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(_frame) {})
    inner = client.instance_variable_get(:@mutex)
    hook = nil
    hooked = Object.new
    hooked.define_singleton_method(:synchronize) do |&block|
      inner.synchronize(&block)
    ensure
      callback = hook
      callback&.call
    end
    client.instance_variable_set(:@mutex, hooked)
    start = Queue.new
    moved = Queue.new
    closed = false
    heard_after_close = []
    leave_second = nil
    closer = Thread.new do
      start.pop
      leave_second.call
      closed = true
      moved << true
    end
    client.whisper_subscribe("cursors", on_error: lambda { |_error|
      # The next release of the client lock is the second listener's check that it is still open.
      hook = lambda do
        hook = nil
        start << true
        # Until the unsubscribe has returned, or is waiting for the delivery under way.
        moved.pop
      end
    }) { |_value| nil }
    leave_second = client.whisper_subscribe("cursors", on_error: ->(_error) { heard_after_close << closed }) { |_value| nil }
    client.instance_variable_set(:@whisper_leave_awaiting_refusal, -> { moved << true })

    client.handle_frame(JSON.generate({ "code" => "NOT_IMPLEMENTED", "error" => { "code" => "NOT_IMPLEMENTED", "message" => "unsupported" },
                                        "topic" => "cursors", "type" => "error" }))
    closer.join

    refute_includes heard_after_close, true, "the callback started after the unsubscribe returned"
  end

  def test_a_replacement_socket_sends_its_own_owed_leave_while_the_old_one_sends
    written = []
    replacement = []
    failures = { "whisper_subscribe" => 1, "whisper_unsubscribe" => 1 }
    replacement_sender = lambda do |frame|
      replacement << frame
      if failures.fetch(frame["type"], 0).positive?
        failures[frame["type"]] -= 1
        raise IOError, "#{frame["type"]} failed"
      end
    end
    client = owing_client(written, on_write: lambda do |owner, frame|
      next unless frame["type"] == "whisper_unsubscribe"

      owner.attach_socket(replacement_sender)
      assert_raises(IOError) { owner.whisper_subscribe("other") { |_value| nil } }
      replacement.clear
      owner.whisper("typing", "new")
    end)

    client.whisper("typing", "old")

    assert_equal [Lunora.build_whisper_unsubscribe_frame("other"), Lunora.build_whisper_frame("typing", "new")], replacement
  end

  def test_a_failed_join_is_retried_for_a_listener_that_joined_while_it_was_sent
    client = Lunora::Client.new("https://app.example")
    written = []
    leave_second = nil
    client.attach_socket(lambda do |frame|
      written << frame
      next unless frame["type"] == "whisper_subscribe" && written.size == 2

      leave_second = client.whisper_subscribe("cursors") { |_value| nil }
      raise IOError, "socket closed"
    end)

    assert_raises(IOError) { client.whisper_subscribe("cursors") { |_value| nil } }

    assert_equal(%w[connect whisper_subscribe whisper_subscribe], written.map { |frame| frame["type"] })
    leave_second.call

    assert_equal Lunora.build_whisper_unsubscribe_frame("cursors"), written.last
  end

  # A client lock that calls +after_release+ each time it is released, the lock free.
  class ReleaseHookedMutex
    attr_accessor :after_release

    def initialize
      @inner = Mutex.new
    end

    def synchronize(&)
      result = @inner.synchronize(&)
      after_release&.call
      result
    end
  end

  # A call that found nothing owed yet, paused before it takes the due retries while another thread
  # starts writing what is owed, leaves them to that write: the newer hint it hears wins.
  def test_a_retry_call_overtaken_by_an_owed_flush_leaves_the_due_retry_to_it
    retry_frames = fixture("ws-frames.json")["subscriptionRetry"]
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    sent = []
    gone = Lunora.build_unsubscribe_frame("gone")
    paused = Queue.new
    resume = Queue.new
    first = nil
    client.attach_socket(lambda do |frame|
      sent << frame
      next unless frame == gone

      resume << true
      first.join(WAIT)
      hint = retry_frames["hintFrame"].merge("error" => retry_frames["hintFrame"]["error"].merge("retryAfterMs" => 3_600_000))
      client.handle_frame(JSON.generate(hint))
    end)
    client.subscribe("messages:list", { "channel" => "general" }, ->(_value) {})
    # Due for both calls; what is owed is due only for the second. Read off the real clock: the hint
    # is clamped to a minute from it, and a runner booted moments ago reads a small monotonic clock.
    now = Lunora.monotonic_now
    client.instance_variable_get(:@retries).deadlines["sub_1"] = 0.0
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = gone
    client.instance_variable_set(:@owed_flush_at, now + 1)
    sent.clear
    mutex = ReleaseHookedMutex.new
    client.instance_variable_set(:@mutex, mutex)
    hold = true
    mutex.after_release = lambda do
      # The first release is its look at the owed deadline, before it takes the due retries.
      next unless hold && Thread.current.thread_variable_get(:overtaken)

      hold = false
      paused << true
      resume.pop(timeout: WAIT)
    end
    first = Thread.new do
      Thread.current.thread_variable_set(:overtaken, true)
      client.retry_due_subscriptions(now)
    end
    begin
      assert paused.pop(timeout: WAIT), "the first call pauses before it takes the due retries"
      assert_equal 0, client.retry_due_subscriptions(now + 2)
    ensure
      # Released whether or not the second call sent the owed unsubscribe that releases it.
      resume << true
      assert first.join(WAIT), "the overtaken call returns"
    end
    assert_equal 0, first.value, "the overtaken call sends nothing"
    assert_empty sent.select { |frame| frame["type"] == "subscribe" }, "the newer hint defers the retry"
  end

  # A Thread#raise pending as the due retries are taken lands once the handler that puts them back is
  # installed, before any of them is written.
  def test_an_interrupt_as_the_due_retries_are_taken_leaves_them_due
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    written = []
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { written << frame })
    client.subscribe("messages:list", {}, ->(_value) {})
    id = client.instance_variable_get(:@subscriptions).keys.first
    client.instance_variable_get(:@retries).deadlines[id] = 0.0
    armed = true
    interrupt_after(client, :take_due_retries, interrupted, lambda do |_batch|
      fire = armed
      armed = false
      fire
    end)
    written.clear

    assert_raises(interrupted) { client.retry_due_subscriptions(Lunora.monotonic_now) }
    assert_empty written, "the interrupt lands before any retry is written"
    refute_nil client.next_subscription_retry_at, "the retry is still due"
    client.retry_due_subscriptions(Lunora.monotonic_now)

    assert_equal [Lunora.build_subscribe_frame(id, "messages:list", {})], written
  end

  def test_a_replacement_socket_retries_while_the_old_one_is_stuck_writing_what_it_owed
    retry_frames = fixture("ws-frames.json")["subscriptionRetry"]
    client = Lunora::Client.new("https://app.example", client_id: "client-test")
    gone = Lunora.build_unsubscribe_frame("gone")
    entered = Queue.new
    release = Queue.new
    client.attach_socket(lambda do |frame|
      next unless frame == gone

      entered << true
      release.pop(timeout: WAIT)
    end)
    client.subscribe("messages:list", { "channel" => "general" }, ->(_value) {})
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = gone
    client.instance_variable_set(:@owed_flush_at, 100.0)
    stuck = Thread.new { client.retry_due_subscriptions(200.0) }
    sent = []
    begin
      assert entered.pop(timeout: WAIT), "the old socket's flush is stuck sending"
      client.attach_socket(->(frame) { sent << frame })
      client.handle_frame(JSON.generate(retry_frames["seedFrame"]))
      client.handle_frame(JSON.generate(retry_frames["hintFrame"]))
      sent.clear
      client.retry_due_subscriptions(Lunora.monotonic_now + 3600)
    ensure
      release << true
      assert stuck.join(WAIT), "the old socket's flush returns once released"
    end

    assert_equal [retry_frames["retryFrame"]], sent.select { |frame| frame["type"] == "subscribe" },
                 "the old socket's stuck write holds up nothing"
  end

  def test_an_owed_unsubscribe_whose_flush_thread_is_killed_stays_owed
    client = Lunora::Client.new("https://app.example")
    gone = Lunora.build_unsubscribe_frame("gone")
    written = []
    entered = Queue.new
    blocking = true
    client.attach_socket(lambda do |frame|
      if frame == gone && blocking
        blocking = false
        entered << true
        # Blocked in the transport until the thread is killed.
        Queue.new.pop
      end
      written << frame
    end)
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = gone
    client.instance_variable_set(:@owed_flush_at, 100.0)
    written.clear
    flusher = Thread.new { client.retry_due_subscriptions(200.0) }
    begin
      assert entered.pop(timeout: WAIT), "the flush is blocked sending the owed unsubscribe"
    ensure
      flusher.kill.join(WAIT)
    end
    client.next_subscription_retry_at

    client.retry_due_subscriptions(Lunora.monotonic_now + 3600)

    assert_equal [gone], written, "the next call writes the unsubscribe the killed thread never wrote"
  end

  def test_due_retries_whose_worker_is_killed_mid_batch_stay_due
    client = Lunora::Client.new("https://app.example")
    written = []
    entered = Queue.new
    blocking = false
    client.attach_socket(lambda do |frame|
      if blocking && frame["type"] == "subscribe"
        blocking = false
        entered << true
        # Blocked in the transport, before the first retry is delivered, until the thread is killed.
        Queue.new.pop
      end
      written << frame
    end)
    client.subscribe("messages:list", { "channel" => "a" }, ->(_value) {})
    client.subscribe("messages:list", { "channel" => "b" }, ->(_value) {})
    ids = client.instance_variable_get(:@subscriptions).keys
    ids.each { |id| client.instance_variable_get(:@retries).deadlines[id] = 0.0 }
    blocking = true
    written.clear
    worker = Thread.new { client.retry_due_subscriptions(1.0) }
    begin
      assert entered.pop(timeout: WAIT), "the worker is blocked sending the first retry"
    ensure
      worker.kill.join(WAIT)
    end

    client.retry_due_subscriptions(Lunora.monotonic_now + 3600)

    assert_equal ids.sort, written.select { |frame| frame["type"] == "subscribe" }.map { |frame| frame["id"] }.sort,
                 "the next call sends both retries the killed thread never delivered"
  end

  # A Thread#raise reaching a retry's writer once another writer's drain has queued the frame leaves
  # the retry to that drain: put back as well, the next call would send a second cold subscribe.
  def test_an_interrupt_once_a_retry_is_queued_behind_a_drain_leaves_it_to_the_drain
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    written = []
    armed = false
    owing = false
    client = owing_client(written, on_write: lambda do |owner, frame|
      next unless owing && frame == Lunora.build_whisper_unsubscribe_frame("cursors")

      owing = false
      # The leave holds the drain, so the due retry's write queues behind it.
      armed = true
      assert_raises(interrupted) { owner.retry_due_subscriptions(Lunora.monotonic_now) }
    end)
    client.subscribe("messages:list", {}, ->(_value) {})
    id = client.instance_variable_get(:@subscriptions).keys.first
    client.instance_variable_get(:@retries).deadlines[id] = 0.0
    client.instance_variable_get(:@owed_whisper_leaves) << "cursors"
    owing = true
    interrupt_after(client, :hold_freeze, interrupted, lambda do |_result|
      fire = armed
      armed = false
      fire
    end)
    written.clear

    assert client.whisper("typing", "hi")
    refute armed, "the interrupt arrived once the retry was queued"
    client.retry_due_subscriptions(Lunora.monotonic_now + 3600)

    assert_equal 1, written.count { |frame| frame["type"] == "subscribe" }, "the drain sends the one cold subscribe"
  end

  # A Thread#raise arriving as a retry's write returns does not put that retry back: the next call
  # would send a second cold subscribe.
  def test_an_interrupt_once_a_retry_is_written_does_not_send_it_again
    interrupted = Class.new(Exception) # rubocop:disable Lint/InheritException -- stands in for Interrupt or a Thread#raise
    written = []
    client = Lunora::Client.new("https://app.example")
    client.attach_socket(->(frame) { written << frame })
    client.subscribe("messages:list", {}, ->(_value) {})
    id = client.instance_variable_get(:@subscriptions).keys.first
    client.instance_variable_get(:@retries).deadlines[id] = 0.0
    written.clear
    path, = Lunora::Client.instance_method(:retry_due_subscriptions).source_location
    source = File.readlines(path)
    start = source.index { |text| text.include?("def retry_due_subscriptions") }
    # The line that counts the write once the sender has returned.
    counted = start + source.drop(start).index { |text| text.strip == "sent += 1" } + 1
    armed = true
    trace = TracePoint.new(:line) do |point|
      next unless armed && point.path == path && point.lineno == counted

      armed = false
      Thread.current.raise(interrupted)
    end

    assert_raises(interrupted) { trace.enable { client.retry_due_subscriptions(Lunora.monotonic_now) } }
    refute armed, "the interrupt arrived as the write returned"
    assert_nil client.next_subscription_retry_at, "the retry that went out is not due again"
    client.retry_due_subscriptions(Lunora.monotonic_now + 3600)

    assert_equal 1, written.count { |frame| frame["type"] == "subscribe" }, "one cold subscribe"
  end

  # A retry call skips the flush while another thread drains, so the deadline must not read as due.
  def test_an_expired_owed_deadline_is_not_due_while_a_drain_holds_the_flush
    client = Lunora::Client.new("https://app.example")
    leave = Lunora.build_whisper_unsubscribe_frame("cursors")
    entered = Queue.new
    release = Queue.new
    blocking = true
    client.attach_socket(lambda do |frame|
      next unless frame == leave && blocking

      blocking = false
      entered << true
      release.pop(timeout: WAIT)
    end)
    client.instance_variable_get(:@owed_whisper_leaves) << "cursors" << "other"
    client.instance_variable_set(:@owed_flush_at, Lunora.monotonic_now - 1)
    drainer = Thread.new { client.whisper("typing", "hi") }
    begin
      assert entered.pop(timeout: WAIT), "the drain sends the owed leave"
      now = Lunora.monotonic_now
      due = client.next_subscription_retry_at
    ensure
      release << true
      assert drainer.join(WAIT), "the drain ends"
    end

    assert_operator due, :>, now, "the timer polls instead of spinning on the expired deadline"
  end

  def test_a_paced_replay_whose_writer_is_killed_behind_an_owed_unsubscribe_goes_out_later
    client = Lunora::Client.new("https://app.example")
    gone = Lunora.build_unsubscribe_frame("gone")
    written = []
    seen = []
    entered = Queue.new
    blocking = false
    client.attach_socket(lambda do |frame|
      if frame == gone && blocking
        blocking = false
        entered << true
        # Blocked in the transport, ahead of the replay, until the thread is killed.
        Queue.new.pop
      end
      written << frame
    end)
    client.subscribe("messages:list", {}, ->(value) { seen << value })
    id = client.instance_variable_get(:@subscriptions).keys.first
    client.handle_frame(JSON.generate({ "cursor" => 5, "data" => ["seed"], "id" => id, "type" => "data" }))
    client.instance_variable_get(:@owed_unsubscribes)["gone"] = gone
    blocking = true
    written.clear
    writer = Thread.new { client.resend_subscriptions }
    begin
      assert entered.pop(timeout: WAIT), "the writer is blocked sending the owed unsubscribe"
    ensure
      writer.kill.join(WAIT)
    end
    seen.clear
    client.next_subscription_retry_at

    client.retry_due_subscriptions(Lunora.monotonic_now + 3600)

    assert_equal [5], written.select { |frame| frame["type"] == "subscribe" }.map { |frame| frame["query"]["sinceSeq"] },
                 "the replay the killed thread never wrote goes out"
    client.handle_frame(JSON.generate({ "cursor" => 20, "data" => ["new"], "id" => id, "type" => "data" }))
    assert_equal [["new"]], seen, "and its answer is applied"
  end

  def test_a_join_made_as_the_writer_finishes_is_sent
    client = Lunora::Client.new("https://app.example")
    written = []
    client.attach_socket(->(frame) { written << frame })
    leave = client.whisper_subscribe("cursors") { |_value| nil }
    mutex = ReleaseHookedMutex.new
    client.instance_variable_set(:@mutex, mutex)
    writer = Thread.current
    releases = 0
    joined = false
    mutex.after_release = lambda do
      # The writer's second release after its leave returns follows its check that nothing is
      # left to send. A join made from then on must find no writer and send itself.
      next unless Thread.current == writer && written.last["type"] == "whisper_unsubscribe"

      releases += 1
      next unless releases == 2

      Thread.new do
        client.whisper_subscribe("cursors") { |_value| nil }
        joined = true
      end.join(5)
    end

    leave.call

    assert joined, "the join must not block"
    assert_equal Lunora.build_whisper_subscribe_frame("cursors"), written.last
  end

  def test_a_subscribe_after_a_failed_deferred_join_sends_the_join_again
    client = Lunora::Client.new("https://app.example")
    written = []
    failing = true
    client.attach_socket(lambda do |frame|
      written << frame
      if frame["type"] == "whisper_unsubscribe"
        # Waits for the leave in flight, so its join is sent after this returns.
        client.whisper_subscribe("cursors") { |_value| nil }
      elsif frame["type"] == "whisper_subscribe" && written.size == 4 && failing
        failing = false
        raise IOError, "socket closed"
      end
    end)
    client.whisper_subscribe("cursors") { |_value| nil }.call

    assert_equal(%w[connect whisper_subscribe whisper_unsubscribe whisper_subscribe], written.map { |frame| frame["type"] })

    client.whisper_subscribe("cursors") { |_value| nil }

    assert_equal(%w[whisper_subscribe], written.drop(4).map { |frame| frame["type"] })
  end

  def test_a_retried_join_does_not_replay_the_failed_attempts_refusal
    client = Lunora::Client.new("https://app.example")
    written = []
    refusal = JSON.generate({ "error" => { "code" => "NOT_IMPLEMENTED", "message" => "unsupported" }, "topic" => "cursors", "type" => "error" })
    waiting_errors = []
    retry_errors = []
    later_errors = []
    handle = nil
    handle = client.attach_socket(lambda do |frame|
      written << frame
      if frame["type"] == "whisper_unsubscribe"
        client.whisper_subscribe("cursors", on_error: ->(error) { waiting_errors << error.code }) { |_value| nil }
      elsif frame["type"] == "whisper_subscribe" && written.size == 4
        # The deferred join is refused, then its send fails.
        handle.call(refusal)
        raise IOError, "socket closed"
      end
    end)
    client.whisper_subscribe("cursors") { |_value| nil }.call

    assert_equal %w[NOT_IMPLEMENTED], waiting_errors

    client.whisper_subscribe("cursors", on_error: ->(error) { retry_errors << error.code }) { |_value| nil }
    client.whisper_subscribe("cursors", on_error: ->(error) { later_errors << error.code }) { |_value| nil }

    assert_equal(%w[whisper_subscribe], written.drop(4).map { |frame| frame["type"] }, "the retry sends the join")
    assert_empty retry_errors, "the retry hears its own join's verdict, not the failed one's"
    assert_empty later_errors, "the retried join forgot the failed one's refusal"
  end

  def test_a_failed_leave_leaves_the_topic_to_be_joined_again
    client = Lunora::Client.new("https://app.example")
    written = []
    client.attach_socket(lambda do |frame|
      written << frame
      raise IOError, "socket closed" if frame["type"] == "whisper_unsubscribe"
    end)
    leave = client.whisper_subscribe("cursors") { |_value| nil }

    assert_raises(IOError) { leave.call }
    assert_empty client.instance_variable_get(:@whisper_memberships), "a topic with no listeners keeps no state"

    client.whisper_subscribe("cursors") { |_value| nil }

    assert_equal({ "topic" => "cursors", "type" => "whisper_subscribe" }, written.last, "the reopened topic is joined")
  end

  def test_a_room_send_does_not_overtake_a_join_waiting_for_a_leave
    client = Lunora::Client.new("https://app.example")
    written = []
    rooms = []
    sent = []
    client.attach_socket(lambda do |frame|
      written << frame
      next unless frame["type"] == "whisper_unsubscribe"

      rooms << client.connect_room("lobby") { |_message| nil }
      sent << rooms.last.send("hi")
    end)
    client.connect_room("lobby") { |_message| nil }.close

    assert_equal [false], sent
    assert_equal(%w[connect whisper_subscribe whisper_unsubscribe whisper_subscribe], written.map { |frame| frame["type"] })
    assert rooms.first.send("hi")
    assert_equal "whisper", written.last["type"]
  end

  def test_the_topic_cap_refusal_reaches_every_topic_until_it_is_left
    client = Lunora::Client.new("https://app.example")
    cursor_errors = []
    typing_errors = []
    room_errors = []
    client.whisper_subscribe("cursors", on_error: ->(error) { cursor_errors << error }) { |_value| nil }
    leave_typing = client.whisper_subscribe("typing", on_error: ->(error) { typing_errors << error }) { |_value| nil }
    client.connect_room("general", on_error: ->(error) { room_errors << error }) { |_message| nil }
    leave_typing.call

    client.handle_frame(JSON.generate({ "code" => "TOO_MANY_WHISPER_TOPICS",
                                        "error" => { "code" => "TOO_MANY_WHISPER_TOPICS", "message" => "cap reached" }, "type" => "error" }))
    # An id-less error that is not a whisper verdict reaches no whisper callback.
    client.handle_frame(JSON.generate({ "error" => { "code" => "INTERNAL", "message" => "boom" }, "type" => "error" }))

    assert_equal %w[TOO_MANY_WHISPER_TOPICS], cursor_errors.map(&:code)
    assert_equal %w[TOO_MANY_WHISPER_TOPICS], room_errors.map(&:code)
    assert_empty typing_errors
  end

  def test_a_raising_on_error_does_not_stop_the_cap_refusal_or_the_next_frame
    client = Lunora::Client.new("https://app.example")
    heard = []
    client.whisper_subscribe("cursors", on_error: ->(_error) { raise "application on_error failed" }) { |_value| nil }
    client.whisper_subscribe("typing", on_error: ->(error) { heard << error.code }) { |value| heard << value }

    client.handle_frame(JSON.generate({ "code" => "TOO_MANY_WHISPER_TOPICS",
                                        "error" => { "code" => "TOO_MANY_WHISPER_TOPICS", "message" => "cap reached" }, "type" => "error" }))
    client.handle_frame(JSON.generate({ "data" => "hi", "topic" => "typing", "type" => "whisper" }))

    assert_equal %w[TOO_MANY_WHISPER_TOPICS hi], heard
  end

  def test_a_room_sends_while_attached_and_leaves_once
    client = Lunora::Client.new("https://app.example")
    heard = []
    room = client.connect_room("general") { |message| heard << message }
    refute room.send({ "text" => "early" }), "no socket attached, so nothing is queued"

    sent = []
    client.attach_socket(->(frame) { sent << frame })
    assert room.send({ "text" => "hi" })
    room.close
    room.close

    types = sent.map { |frame| frame["type"] }
    assert_equal %w[connect whisper_subscribe whisper whisper_unsubscribe], types
  end

  def test_a_malformed_whisper_is_ignored_and_a_raising_listener_is_contained
    client = Lunora::Client.new("https://app.example")
    notified = 0
    client.on_token_expired(-> { raise "listener failed" })
    client.on_token_expired(-> { notified += 1 })
    client.attach_socket(->(_frame) {})

    client.handle_frame(JSON.generate({ "type" => "error", "error" => { "code" => "TOKEN_EXPIRED" } }))
    assert_equal 1, notified, "a raising listener does not stop the next one"

    client.detach_socket(4001, "")
    assert_equal 2, notified
    refute client.online?

    heard = []
    client.whisper_subscribe("room:general") { |value| heard << value }
    assert_equal "whisper", client.handle_frame(JSON.generate({ "type" => "whisper", "topic" => "room:general",
                                                                "data" => ["$lunora.wire$", "bigint", "not-a-number"] }))
    assert_empty heard
  end
end
