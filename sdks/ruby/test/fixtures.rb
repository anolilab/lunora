# frozen_string_literal: true

# Locates and loads the shared protocol fixtures (protocol/fixtures/*.json), plus
# the test doubles more than one suite uses.
#
# Separate so a suite that only needs the loader does not require the whole
# wire-conformance run.

require "json"

require_relative "../lib/lunora"

# A persistence adapter that records every call.
#
# It JSON round-trips every record, which an adapter holding the objects by
# reference does not — and that is the whole point: a file, a SQLite text column
# or a preferences store all serialise, so a record carrying the codec's native
# Wire* wrappers either raises here or is written as something that does not read
# back. Holding references made this suite blind to both.
class MemoryStore
  attr_reader :records, :appended, :removed, :cleared

  def initialize(records = [])
    @records = records.map { |record| serialise(record) }
    @appended = []
    @removed = []
    @cleared = 0
  end

  def append(record)
    serialised = serialise(record)
    @appended << serialised
    @records << serialised
  end

  def load = @records.map { |record| serialise(record) }

  def remove(mutation_id)
    @removed << mutation_id
    @records.reject! { |record| record["id"] == mutation_id }
  end

  def clear
    @cleared += 1
    @records = []
  end

  private

  def serialise(record) = JSON.parse(JSON.generate(record))
end

module FixtureLoader
  def fixtures_dir
    @fixtures_dir ||= begin
      directory = File.expand_path(__dir__)
      found = nil
      8.times do
        candidate = File.join(directory, "protocol", "fixtures")
        if File.directory?(candidate)
          found = candidate
          break
        end
        parent = File.dirname(directory)
        break if parent == directory

        directory = parent
      end
      found || raise("could not locate protocol/fixtures")
    end
  end

  def fixture(name)
    JSON.parse(File.read(File.join(fixtures_dir, name)))
  end

  # One golden scenario from the shared offline/optimistic fixture.
  def scenario(section, name)
    fixture("offline-optimistic.json").fetch(section).fetch(name)
  end

  # Re-serialise so two structures compare as text with a canonical key order,
  # independent of the order the fixture file happens to use.
  def canonical(value)
    Lunora.stable_stringify(value)
  end

  # The advice an error carries beside its code: each given field equals, and
  # +noDetail+ asserts data, hint, why and docsUrl all absent.
  def assert_error_detail(error, expect)
    if expect["noDetail"]
      assert_nil error.data
      assert_nil error.hint
      assert_nil error.why
      assert_nil error.docs_url
    end

    assert_equal expect["hint"], error.hint if expect.key?("hint")
    assert_equal expect["why"], error.why if expect.key?("why")
    assert_equal expect["docsUrl"], error.docs_url if expect.key?("docsUrl")
    assert_equal canonical(expect["dataWire"]), canonical(Lunora.encode_wire(error.data)) if expect.key?("dataWire")
  end

  # Renders a value the way client.rb puts it on the socket, with JSON.generate.
  # Separate from +canonical+, which is free to normalise: +stable_stringify+
  # spells every number the ECMAScript way, so 1.0 and 1 compare EQUAL through
  # it — the divergence a round-trip case exists to catch. Dart's dates went out
  # as 1700000000000.0 for exactly that reason, on a green suite.
  def wire_text(value)
    JSON.generate(value)
  end
end
