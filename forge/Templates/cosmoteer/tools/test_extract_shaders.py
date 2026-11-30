import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG_PATH = ROOT / "data" / "shader_catalog.json"


class ShaderExtractionTests(unittest.TestCase):
    def test_shader_catalog_and_restored_gdshaders_exist(self) -> None:
        self.assertTrue(CATALOG_PATH.is_file(), "data/shader_catalog.json must exist")
        cat = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        summary = cat["summary"]
        self.assertGreaterEqual(summary["total_original_shaders"], 149)
        self.assertEqual(summary["restored_gdshaders"], 15)
        self.assertGreaterEqual(summary["covered_original_sources"], 44)
        self.assertEqual(len(cat["shaders"]), summary["total_original_shaders"])
        for port in cat["restored_ports"]:
            self.assertTrue(port["exists"], f"missing restored gdshader: {port['gdshader']}")
            p = ROOT / port["gdshader"]
            self.assertTrue(p.is_file(), f"file not on disk: {port['gdshader']}")
            txt = p.read_text(encoding="utf-8")
            self.assertIn("shader_type canvas_item;", txt)
            self.assertGreater(len(txt), 200)


if __name__ == "__main__":
    unittest.main()
