"""Run feature interactions offline without sharing the home browser profile."""
from pathlib import Path
import subprocess
import unittest


class FeatureBrowser(unittest.TestCase):
    def test_feature_regressions(self):
        result = subprocess.run(
            ["node", "--test", "tests/features-browser.mjs"],
            cwd=Path(__file__).resolve().parents[1],
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
