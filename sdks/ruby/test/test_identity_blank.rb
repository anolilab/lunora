# frozen_string_literal: true

require "json"
require "minitest/autorun"
require "lunora"

# An identity switch blanks what a query's subscriber displays: the previous identity's rows must not
# stay on screen until the new identity's snapshot arrives.
class TestIdentitySwitchBlanksQueries < Minitest::Test
  def test_switch_publishes_a_blank_value_but_first_sign_in_and_same_identity_do_not
    client = Lunora::Client.new("https://app.example")
    seen = []
    client.attach_socket(->(_frame) {})
    client.subscribe("f:q", {}, ->(value) { seen << value }, nil)
    client.handle_frame(JSON.generate("id" => "sub_1", "type" => "data", "data" => { "n" => 1 }, "cursor" => 3, "epoch" => "e"))

    client.identity = "u1" # first sign-in: nobody to retire
    client.identity = "u1" # same identity: nothing changes
    assert_equal [{ "n" => 1 }], seen

    client.identity = "u2"
    assert_equal [{ "n" => 1 }, nil], seen
  end
end
