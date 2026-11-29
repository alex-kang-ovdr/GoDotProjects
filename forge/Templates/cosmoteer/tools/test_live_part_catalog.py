import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML_PATH = ROOT / "offline_catalog" / "index.html"
META_BIN = ROOT / "offline_catalog" / "atlases" / "meta.bin"


class LivePartCatalogTests(unittest.TestCase):
    def test_live_part_catalog_html_and_restored_cosmoteer_assets(self) -> None:
        self.assertTrue(HTML_PATH.is_file(), "offline_catalog/index.html must exist")
        html = HTML_PATH.read_text(encoding="utf-8")
        self.assertIn("const CATALOG_DATA = ", html)
        self.assertIn("godot_preview/index.html", html)

        m = re.search(r"const CATALOG_DATA = (\{.*?\});\s*const STORAGE_KEY", html, re.S)
        self.assertIsNotNone(m, "CATALOG_DATA JSON must be embedded")
        data = json.loads(m.group(1).replace("<\\/", "</"))

        parts = data["parts"]
        self.assertEqual(len(parts), 103, "Expected 96 Terran parts + 5 missile variants + door + walls = 103 items")
        terran_parts = [p for p in parts if p["item_type"] == "part"]
        self.assertEqual(len(terran_parts), 96)

        turreted = [p for p in terran_parts if p["has_turret"]]
        self.assertEqual(len(turreted), 14, "All 14 turreted Cosmoteer weapons/emitters must have 1:1 separate turrets")

        for p in terran_parts:
            self.assertTrue(p["verification"]["cutaway"], f"missing cutaway for {p['id']}")
            self.assertTrue(p["verification"]["roof"], f"missing roof for {p['id']}")
            self.assertTrue(p["verification"]["blueprint"], f"missing blueprint for {p['id']}")
            self.assertTrue(p["verification"]["normal"], f"missing normal map for {p['id']}")

        self.assertGreaterEqual(len(data["sfx_uris"]), 23)
        for sfx_k in (
            "thruster_small", "thruster_med", "thruster_large",
            "thruster_huge", "thruster_boost", "engine_room",
        ):
            self.assertIn(sfx_k, data["sfx_uris"], f"missing thruster SFX WAV: {sfx_k}")
        self.assertGreaterEqual(len(data["resource_icons"]), 18)
        self.assertIn("vfx_sprites", data)
        for vfx_k in (
            "muzzle_cannon", "muzzle_laser_large", "muzzle_railgun", "railgun_ring",
            "chaingun_casing", "resonance_beam_tex", "salvage_beam_tex", "ion_spikes",
            "shot_bullet_large", "shot_missile_nuke", "hit_cannon_large", "blob_glow",
            "thruster_plume_mask", "thruster_noise", "thruster_plume_std",
            "thruster_plume_boost", "thruster_nozzle_glow", "thruster_fire_puff", "thruster_boost_puff",
        ):
            self.assertIn(vfx_k, data["vfx_sprites"], f"missing VFX sprite rect: {vfx_k}")

        by_id = {p["id"]: p for p in parts}
        self.assertEqual(by_id["cosmoteer.cannon_deck"]["rig"]["pattern"], "alternating")
        self.assertEqual(len(by_id["cosmoteer.cannon_deck"]["rig"]["muzzles"]), 2)
        self.assertEqual(by_id["cosmoteer.mining_laser_small"]["rig"]["pattern"], "twin_beam")
        self.assertEqual(len(by_id["cosmoteer.missile_launcher"]["rig"]["muzzles"]), 3)
        self.assertEqual(by_id["cosmoteer.missile_launcher_nuke"]["rig"]["shot_sprite"], "shot_missile_nuke")

        # Verify all 8 Cosmoteer thrusters carry exact .rules thruster_rig & authentic SFX
        for tid, exp_noz, exp_sfx in (
            ("cosmoteer.thruster_small", 1, "thruster_small"),
            ("cosmoteer.thruster_small_2way", 2, "thruster_small"),
            ("cosmoteer.thruster_small_3way", 3, "thruster_small"),
            ("cosmoteer.thruster_med", 1, "thruster_med"),
            ("cosmoteer.thruster_large", 1, "thruster_large"),
            ("cosmoteer.thruster_huge", 1, "thruster_huge"),
            ("cosmoteer.thruster_boost", 1, "thruster_boost"),
            ("cosmoteer.thruster_rocket_nozzle", 1, "thruster_huge"),
        ):
            tp = by_id[tid]
            self.assertEqual(tp["sfx"], exp_sfx)
            self.assertIsNotNone(tp["thruster_rig"], f"missing thruster_rig on {tid}")
            self.assertEqual(len(tp["thruster_rig"]["nozzles"]), exp_noz, f"wrong nozzle count on {tid}")
        # Verify intact protruding nozzle bell height on thruster_huge (3x5) and thruster_rocket_nozzle (3x6)
        self.assertGreater(by_id["cosmoteer.thruster_huge"]["rects"]["roof"][3], 4 * 44)
        self.assertGreater(by_id["cosmoteer.thruster_rocket_nozzle"]["rects"]["roof"][3], 5 * 44)

        if META_BIN.is_file():
            ext_meta = json.loads(META_BIN.read_text(encoding="utf-8"))
            self.assertGreaterEqual(len(ext_meta["normals"]), 98)
            self.assertGreaterEqual(len(ext_meta["blueprints"]), 103)
            self.assertGreaterEqual(len(ext_meta["dmg66"]), 90)


if __name__ == "__main__":
    unittest.main()
