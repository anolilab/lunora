# frozen_string_literal: true

require "json"
require "minitest/autorun"
require "lunora"

# An identity switch drops the previous identity's pending optimistic layers with its rows.
class TestIdentitySwitchDropsLayers < Minitest::Test
  def test_a_constant_layer_built_from_the_old_rows_is_not_displayed_after_a_switch
    client = Lunora::Client.new("https://app.example", offline_queue: Lunora::OfflineQueue.new(queue_before_first_connect: true))
    seen = []
    client.identity = "u1"
    client.attach_socket(->(_frame) {})
    client.subscribe("f:q", {}, ->(value) { seen << value }, nil)
    client.handle_frame(JSON.generate("id" => "sub_1", "type" => "data", "data" => [{ "_id" => "x" }], "cursor" => 3, "epoch" => "e"))
    client.detach_socket(1006, "")

    # A transform that ignores the current value and carries rows read under the first identity.
    outcome = client.submit("f:q", {}, optimistic: ->(_current) { [{ "_id" => "x" }, { "_id" => "opt" }] })

    assert_equal :queued, outcome.status
    assert_equal [{ "_id" => "x" }, { "_id" => "opt" }], seen.last

    client.identity = "u2"

    assert_nil seen.last
  end
end
