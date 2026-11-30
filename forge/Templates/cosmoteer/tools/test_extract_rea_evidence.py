import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REA_MANIFEST = ROOT / "data" / "rea_reconstruction.json"


class ReaReconstructionTests(unittest.TestCase):
    def test_checked_in_rea_reconstruction_covers_assemblies_shaders_and_formulas(self) -> None:
        self.assertTrue(REA_MANIFEST.is_file(), "data/rea_reconstruction.json must exist")
        doc = json.loads(REA_MANIFEST.read_text(encoding="utf-8"))
        self.assertEqual(doc["tool"]["name"], "morluto/rea")
        self.assertEqual(doc["tool"]["repository"], "https://github.com/morluto/rea")

        cosmo = doc["assemblies"]["cosmoteer"]
        half = doc["assemblies"]["halfling_core"]
        self.assertEqual(cosmo["assembly_name"], "Cosmoteer")
        self.assertGreaterEqual(cosmo["type_defs"], 4700)
        self.assertGreaterEqual(cosmo["method_defs"], 33000)
        self.assertEqual(half["assembly_name"], "HalflingCore")
        self.assertGreaterEqual(half["type_defs"], 2400)

        uniforms = doc["shader_uniform_contract"]["builtin_uniforms"]
        for u in ("_texture", "_color", "_transform", "_screenSize", "_gameTime"):
            self.assertIn(u, uniforms, f"missing REA HalflingCore shader uniform: {u}")

        cm = doc["managed_members"]["cosmoteer"]
        self.assertGreaterEqual(cm["types_inspected"], 20)
        self.assertGreaterEqual(cm["total_methods"], 500)
        self.assertGreaterEqual(cm["total_call_edges"], 6000)

        formulas = doc["restored_formulas"]
        self.assertAlmostEqual(formulas["chaingun_ramp"]["base_fire_interval"], 0.35, places=3)
        self.assertAlmostEqual(formulas["chaingun_ramp"]["max_rate_multiplier"], 10.5, places=2)
        self.assertAlmostEqual(formulas["railgun_stacking"]["normal_exponent"], 0.8, places=3)
        self.assertAlmostEqual(formulas["railgun_stacking"]["overclock_exponent"], 0.9, places=3)
        self.assertEqual(formulas["mine_deployment"]["shrapnel_count"], 16)

        self.assertEqual(len(doc["restored_shaders"]), 6)
        for sh in doc["restored_shaders"]:
            p = ROOT / sh["gdshader"]
            self.assertTrue(p.is_file(), f"REA-restored gdshader missing on disk: {sh['gdshader']}")
            self.assertIn("shader_type canvas_item;", p.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
