# frozen_string_literal: true

# Replays protocol/fixtures/frame-replay.json through this port and compares with
# the reference: each case drives one fresh client through its steps and checks
# every callback, in order, and every subscription frame sent. The fixture's
# $comment defines the step vocabulary.

require "json"
require "minitest/autorun"

require_relative "../lib/lunora"
require_relative "fixtures"
require_relative "manifest"

class TestFrameReplay < Minitest::Test
  include FixtureLoader

  def replay_fixture
    @replay_fixture ||= fixture("frame-replay.json")
  end

  # The three frames a generatedPoke step stands for.
  def expand_generated_poke(poke)
    rows_patch = poke["ops"].flat_map do |ops|
      (ops["from"]..ops["to"]).step(ops.fetch("step", 1)).map do |index|
        key = "m#{index}"
        next { "key" => key, "op" => "delete", "table" => "messages" } if ops["op"] == "delete"

        value = { "_id" => key, "n" => index }
        value["text"] = ops["text"] if ops.key?("text")
        { "key" => key, "op" => ops["op"], "table" => "messages", "value" => value }
      end
    end
    start = { "type" => "pokeStart", "pokeId" => poke["pokeId"] }
    part = { "type" => "pokePart", "pokeId" => poke["pokeId"], "shapeId" => poke["shapeId"], "rowsPatch" => rows_patch }
    finish = { "type" => "pokeEnd", "pokeId" => poke["pokeId"] }
    if poke.key?("epoch")
      start["epoch"] = poke["epoch"]
      finish["epoch"] = poke["epoch"]
    end
    part["reset"] = true if poke["reset"] == true
    finish["checkpoint"] = poke["checkpoint"] if poke.key?("checkpoint")
    [start, part, finish]
  end

  # One case's run: a fresh client, its handles by id, and what it observably did.
  class Run
    def initialize(test_case, types, expander)
      @test_case = test_case
      @types = types
      @expander = expander
      @sent = []
      @events = []
      @handles = {}
      @sender = ->(frame) { @sent << frame }
      @client = Lunora::Client.new("https://app.example", client_id: "client-test")
      @client.attach_socket(@sender)
    end

    def call
      @test_case["steps"].each { |step| apply(step) }
      @client.close
      { "events" => @events, "sent" => subscription_frames }
    end

    private

    def subscription_frames = @sent.select { |frame| @types.include?(frame["type"]) }

    def last_sent_id(type) = subscription_frames.select { |frame| frame["type"] == type }.last["id"]

    def rows_of(rows)
      @test_case["compareRowsBy"] == "_id" ? rows.map { |row| row["_id"] } : Lunora.encode_wire(rows)
    end

    # Registers a listener pair, then learns the minted id from the frame the subscribe sent.
    def register(type)
      holder = {}
      on_error = ->(error) { @events << { "error" => error.code, "id" => holder[:id] } }
      handle = yield(holder, on_error)
      holder[:id] = last_sent_id(type)
      @handles[holder[:id]] = handle
    end

    def apply(step)
      if step.key?("subscribe")
        spec = step["subscribe"]
        register("subscribe") do |holder, on_error|
          on_data = ->(value) { @events << { "id" => holder[:id], "value" => Lunora.encode_wire(value) } }
          @client.subscribe(spec["functionPath"], spec["args"], on_data, on_error)
        end
      elsif step.key?("subscribeShape")
        spec = step["subscribeShape"]
        register("shape_subscribe") do |holder, on_error|
          on_rows = ->(rows) { @events << { "id" => holder[:id], "rows" => rows_of(rows) } }
          @client.subscribe_shape(spec["name"], spec["args"], on_rows, on_error)
        end
      else
        apply_signal(step)
      end
    end

    def apply_signal(step)
      if step.key?("unsubscribe") then @handles.fetch(step["unsubscribe"]).call
      elsif step.key?("unsubscribeShape") then @handles.fetch(step["unsubscribeShape"]).call
      elsif step.key?("frame") then @client.handle_frame(JSON.generate(step["frame"]))
      elsif step.key?("generatedPoke")
        @expander.call(step["generatedPoke"]).each { |frame| @client.handle_frame(JSON.generate(frame)) }
      elsif step.key?("elapse") then @client.retry_due_subscriptions(Lunora.monotonic_now + (step["elapse"] / 1000.0))
      elsif step["reconnect"] == true
        @client.detach_socket
        @client.attach_socket(@sender)
        @client.resend_subscriptions
      else
        raise ArgumentError, "unknown step #{step.inspect}"
      end
    end
  end

  # Drive +test_case+ through one client and return what it observably did.
  def replay(test_case)
    Run.new(test_case, replay_fixture["subscriptionFrameTypes"], method(:expand_generated_poke)).call
  end

  def test_frame_replay_matches_reference
    ConformanceManifest.covers("frame_replay_matches_reference")
    refute_empty replay_fixture["cases"], "frame-replay.json must carry cases"

    # Every case runs before anything fails, so one run names each case that disagrees.
    failures = replay_fixture["cases"].filter_map do |test_case|
      observed = canonical(replay(test_case))
      "#{test_case["name"]}:\n  expected #{canonical(test_case["expect"])}\n  observed #{observed}" if observed != canonical(test_case["expect"])
    end
    assert_empty failures, failures.join("\n")
  end
end
