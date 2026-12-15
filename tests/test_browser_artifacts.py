"""Exercise browser cleanup independently from the existing browser suites."""
from pathlib import Path
import subprocess
import unittest


class BrowserArtifacts(unittest.TestCase):
    def test_browser_artifact_lifecycle(self):
        root = Path(__file__).resolve().parents[1]
        result = subprocess.run(
            ["node", "--test", "tests/browser-artifacts.mjs"], cwd=root,
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
