# frozen_string_literal: true

# Locates and loads the shared protocol fixtures (protocol/fixtures/*.json).
#
# Extracted from test_conformance.rb so a suite that only needs the loader — the
# optimistic and offline-queue cases — does not drag the whole wire-conformance
# run in behind a require.

require "json"

require_relative "../lib/lunora"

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

  # One golden scenario from the shared offline/optimistic fixture. Both write
  # suites read through this rather than each defining its own +scenario+, which
  # is how the two drifted into taking a different section apiece.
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
