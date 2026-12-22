# frozen_string_literal: true

require "json"
require "minitest/autorun"
require "lunora"

# A shape view keeps insertion order across deletes: survivors stay put, and a key deleted then
# set again in one poke moves to the end.
class TestShapeViewOrder < Minitest::Test
  def setup
    @client = Lunora::Client.new("https://app.example")
    @last = nil
    @client.attach_socket(->(_frame) {})
    @client.subscribe_shape("s", nil, ->(rows) { @last = rows })
  end

  def test_order_across_deletes_in_one_poke
    poke("p1", 1, %w[a b c d].map { |key| upsert(key) })
    assert_equal %w[a b c d], ids

    poke("p2", 2, [remove("b"), remove("zzz"), remove("d")])
    assert_equal %w[a c], ids

    poke("p3", 3, [remove("a"), upsert("c"), upsert("a"), upsert("e")])
    assert_equal %w[c a e], ids
  end

  # A row whose value is `false` is still a row: deleting it must remove it, and setting it again
  # must deliver it once.
  def test_false_valued_row_is_deleted_and_reinserted_once
    poke("p1", 1, [upsert("a", false), upsert("b", 1)])
    assert_equal [false, 1], @last

    poke("p2", 2, [remove("a")])
    assert_equal [1], @last

    poke("p3", 3, [upsert("a", 2)])
    assert_equal [1, 2], @last
  end

  private

  def poke(id, checkpoint, operations)
    @client.handle_frame(JSON.generate("type" => "pokeStart", "pokeId" => id))
    @client.handle_frame(JSON.generate("type" => "pokePart", "pokeId" => id, "shapeId" => "shape_1",
                                       "rowsPatch" => operations))
    @client.handle_frame(JSON.generate("type" => "pokeEnd", "pokeId" => id, "checkpoint" => checkpoint))
  end

  def upsert(key, value = { "_id" => key })
    { "op" => "upsert", "key" => key, "value" => value }
  end

  def remove(key)
    { "op" => "delete", "key" => key }
  end

  def ids
    @last.map { |row| row["_id"] }
  end
end
