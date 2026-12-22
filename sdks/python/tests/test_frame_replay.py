"""Replays ``protocol/fixtures/frame-replay.json`` through this port and compares with the reference.

Each case drives one fresh client through its steps and checks what the reference
client observably did: every callback, in order, and every subscription frame sent.
The file's ``$comment`` defines the step vocabulary.
"""

from __future__ import annotations

import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from lunora.client import LunoraClient
from lunora.wire import encode_wire
from tests._fixtures import load
from tests._manifest import covers

REPLAY = load("frame-replay.json")


def expand_generated_poke(poke: dict) -> list:
    """The three frames a ``generatedPoke`` step stands for."""

    rows_patch = []
    for ops in poke["ops"]:
        for index in range(ops["from"], ops["to"] + 1, ops.get("step", 1)):
            key = f"m{index}"
            if ops["op"] == "delete":
                rows_patch.append({"key": key, "op": "delete", "table": "messages"})
            else:
                value = {"_id": key, "n": index}
                if "text" in ops:
                    value["text"] = ops["text"]
                rows_patch.append({"key": key, "op": ops["op"], "table": "messages", "value": value})
    start = {"type": "pokeStart", "pokeId": poke["pokeId"]}
    part = {"type": "pokePart", "pokeId": poke["pokeId"], "shapeId": poke["shapeId"], "rowsPatch": rows_patch}
    end = {"type": "pokeEnd", "pokeId": poke["pokeId"]}
    if "epoch" in poke:
        start["epoch"] = end["epoch"] = poke["epoch"]
    if poke.get("reset") is True:
        part["reset"] = True
    if "checkpoint" in poke:
        end["checkpoint"] = poke["checkpoint"]
    return [start, part, end]


def replay(case: dict) -> dict:
    """Drive ``case`` through one client and return what it observably did."""

    sent: list = []
    events: list = []
    handles: dict = {}
    client = LunoraClient("https://app.example", client_id="client-test")
    client.attach_socket(sent.append)

    def subscription_frames() -> list:
        return [frame for frame in sent if frame.get("type") in REPLAY["subscriptionFrameTypes"]]

    def last_sent_id(kind: str) -> str:
        return [frame for frame in subscription_frames() if frame["type"] == kind][-1]["id"]

    def rows_of(rows: list):
        return [row["_id"] for row in rows] if case.get("compareRowsBy") == "_id" else encode_wire(rows)

    for step in case["steps"]:
        if "subscribe" in step:
            holder = {}
            spec = step["subscribe"]
            handle = client.subscribe(
                spec["functionPath"],
                spec["args"],
                lambda value, h=holder: events.append({"id": h["id"], "value": encode_wire(value)}),
                lambda error, h=holder: events.append({"error": error.code, "id": h["id"]}),
            )
            holder["id"] = last_sent_id("subscribe")
            handles[holder["id"]] = handle
        elif "subscribeShape" in step:
            holder = {}
            spec = step["subscribeShape"]
            handle = client.subscribe_shape(
                spec["name"],
                spec["args"],
                lambda rows, h=holder: events.append({"id": h["id"], "rows": rows_of(rows)}),
                lambda error, h=holder: events.append({"error": error.code, "id": h["id"]}),
            )
            holder["id"] = last_sent_id("shape_subscribe")
            handles[holder["id"]] = handle
        elif "unsubscribe" in step:
            handles[step["unsubscribe"]]()
        elif "unsubscribeShape" in step:
            handles[step["unsubscribeShape"]]()
        elif "frame" in step:
            client.handle_frame(step["frame"])
        elif "generatedPoke" in step:
            for frame in expand_generated_poke(step["generatedPoke"]):
                client.handle_frame(frame)
        elif "elapse" in step:
            client.retry_due_subscriptions(time.monotonic() + step["elapse"] / 1000)
        elif step.get("reconnect") is True:
            client.detach_socket()
            client.attach_socket(sent.append)
            client.resend_subscriptions()
        else:
            raise AssertionError(f"unknown step {step!r}")

    client.close()
    return {"events": events, "sent": subscription_frames()}


class TestFrameReplay(unittest.TestCase):
    def test_frame_replay_matches_reference(self):
        covers("frame_replay_matches_reference")
        self.assertTrue(REPLAY["cases"], "frame-replay.json must carry cases")

        for case in REPLAY["cases"]:
            with self.subTest(case=case["name"]):
                self.assertEqual(replay(case), case["expect"])


if __name__ == "__main__":
    unittest.main()
