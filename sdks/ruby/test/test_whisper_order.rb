# frozen_string_literal: true

require "minitest/autorun"
require "lunora"

# A reconnect rejoins whisper topics in registration order, as the reference does; a topic left and
# joined again is a new registration and goes to the end.
class TestWhisperRejoinOrder < Minitest::Test
  def test_topics_rejoin_in_registration_order
    client = Lunora::Client.new("https://app.example")
    sent = []
    send = ->(frame) { sent << frame }
    rejoined = lambda do
      sent.clear
      client.detach_socket(1006, "")
      client.attach_socket(send)
      sent.select { |frame| frame["type"] == "whisper_subscribe" }.map { |frame| frame["topic"] }
    end

    client.attach_socket(send)
    leave_z = client.whisper_subscribe("z") { |data| data }
    client.whisper_subscribe("room:a") { |data| data }
    client.whisper_subscribe("m") { |data| data }

    assert_equal %w[z room:a m], rejoined.call

    leave_z.call
    client.whisper_subscribe("z") { |data| data }

    assert_equal %w[room:a m z], rejoined.call
  end
end
