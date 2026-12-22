# frozen_string_literal: true

require "minitest/autorun"
require "lunora"

# A closed room refuses sends and writes no whisper frame, even while another listener keeps the topic
# joined: only the room's own close can be what refuses it.
class TestClosedRoomRefusesSends < Minitest::Test
  def test_a_closed_room_reports_its_send_as_not_sent
    client = Lunora::Client.new("https://app.example")
    sent = []
    client.attach_socket(->(frame) { sent << frame })

    room = client.connect_room("general") { |data| data }
    client.whisper_subscribe("room:general") { |data| data }

    assert room.send(1)

    room.close
    room.close
    sent.clear

    refute room.send(2)
    assert_empty(sent.select { |frame| frame["type"] == "whisper" })
  end
end
