import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MOTIONS_PATH = ROOT / "data" / "weapon_motions.json"
ATLAS_META_PATH = ROOT / "assets" / "bundled" / "weapon_motions.json"


class WeaponMotionExtractionTests(unittest.TestCase):
    def test_weapon_motions_manifest_and_atlas_integrity(self) -> None:
        self.assertTrue(MOTIONS_PATH.is_file(), "data/weapon_motions.json must exist")
        self.assertTrue(ATLAS_META_PATH.is_file(), "assets/bundled/weapon_motions.json must exist")

        doc = json.loads(MOTIONS_PATH.read_text(encoding="utf-8"))
        atlas = json.loads(ATLAS_META_PATH.read_text(encoding="utf-8"))

        rea = doc["rea_motion_evidence"]
        self.assertEqual(rea["tool"], "morluto/rea")
        self.assertGreaterEqual(rea["types_inspected"], 15)
        self.assertGreaterEqual(rea["methods_inspected"], 250)
        self.assertGreaterEqual(rea["call_edges"], 1800)

        self.assertEqual(atlas["frame_count"], 107)
        self.assertEqual(len(atlas["frames"]), 107)
        for chunk in atlas["chunks"]:
            chunk_path = ROOT / "assets" / "bundled" / chunk
            self.assertTrue(chunk_path.is_file(), f"missing motion atlas chunk: {chunk}")
            self.assertGreater(chunk_path.stat().st_size, 10000)

        weapons = doc["weapons"]
        self.assertGreaterEqual(len(weapons), 22)

        # Verify twin-alternating barrels & exact .rules rotate speeds
        deck = weapons["cosmoteer.cannon_deck"]
        self.assertEqual(deck["motion_mode"], "twin_alternating_recoil")
        self.assertEqual(deck["rotate_speed_deg"], 20.0)
        self.assertEqual(deck["firing_arc_deg"], 270.0)
        self.assertIn(deck["housing_key"], atlas["frames"])
        self.assertTrue(all(fk in atlas["frames"] for fk in deck["fire_sequence"]))

        flak = weapons["cosmoteer.flak_cannon_large"]
        self.assertEqual(flak["motion_mode"], "twin_alternating_recoil")
        self.assertEqual(flak["rotate_speed_deg"], 120.0)

        hlaser = weapons["cosmoteer.laser_blaster_large"]
        self.assertEqual(hlaser["motion_mode"], "twin_alternating_recoil")
        self.assertEqual(hlaser["rotate_speed_deg"], 45.0)

        # Verify Chaingun clamshell + rotary blur frames
        cg = weapons["cosmoteer.chaingun"]
        self.assertEqual(cg["motion_mode"], "rotary_shell_spin")
        self.assertEqual(len(cg["shell_frames"]), 6)
        self.assertTrue(all(sk in atlas["frames"] for sk in cg["shell_frames"]))
        self.assertTrue(all(rk in atlas["frames"] for rk in cg["fire_sequence"]))

        # Verify Railgun charge lights + sliding projectile_glow
        rg = weapons["cosmoteer.railgun_launcher"]
        self.assertEqual(rg["motion_mode"], "railgun_charge_slide")
        self.assertIn(rg["glow_key"], atlas["frames"])
        self.assertEqual(len(rg["fire_sequence"]), 6)


if __name__ == "__main__":
    unittest.main()
