"""An identity switch drops the previous identity's pending optimistic layers with its rows."""

from __future__ import annotations

import asyncio
import unittest

from lunora.client import LunoraClient
from lunora.offline import OfflineQueue
from lunora.submit import SubmitOptions


class TestIdentitySwitchDropsLayers(unittest.TestCase):
    def test_a_constant_layer_built_from_the_old_rows_is_not_displayed_after_a_switch(self):
        client = LunoraClient("https://app.example")
        client.offline_queue = OfflineQueue(queue_before_first_connect=True)
        seen: list = []

        client.identity = "u1"
        client.attach_socket(lambda _frame: None)
        client.subscribe("f:q", {}, seen.append)
        client.handle_frame({"cursor": 3, "data": [{"_id": "x"}], "epoch": "e", "id": "sub_1", "type": "data"})
        client.detach_socket()

        # A transform that ignores the current value and carries rows read under the first identity.
        outcome = asyncio.run(client.submit(SubmitOptions(function_path="f:q", args={}, optimistic=lambda _current: [{"_id": "x"}, {"_id": "opt"}])))

        self.assertEqual(outcome.status, "queued")
        self.assertEqual(seen[-1], [{"_id": "x"}, {"_id": "opt"}])

        client.identity = "u2"

        self.assertIsNone(seen[-1])


if __name__ == "__main__":
    unittest.main()
