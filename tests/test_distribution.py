"""The publishable directory is a self-contained, static asset tree."""
from pathlib import Path
import unittest


class StaticAssets(unittest.TestCase):
    def test_font_licence_is_distributed(self):
        notice = Path("web/fonts/Geist-LICENSE.txt").read_text(encoding="utf-8")
        self.assertIn("The Geist Project Authors", notice)
        self.assertIn("SIL OPEN FONT LICENSE Version 1.1", notice)

    def test_only_public_files(self):
        root = Path("web")
        self.assertTrue(root.is_dir())
        for entry in root.rglob("*"):
            with self.subTest(path=entry):
                self.assertFalse(entry.is_symlink())
                self.assertFalse(entry.name.startswith("."))
                if entry.is_file():
                    self.assertIn(entry.suffix, {
                        ".html", ".css", ".mjs", ".svg", ".woff2", ".txt", ".webp",
                        ".xml", ".json", ".ico", ".png", ".jpg",
                    })
