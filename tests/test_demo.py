"""Run the offline demo browser suite separately from the home browser profile."""
from pathlib import Path
import subprocess
import unittest


class DemoBrowser(unittest.TestCase):
    def test_demo_regressions(self):
        result = subprocess.run(
            ["node", "--test", "--test-concurrency=1",
             "tests/demo-browser.mjs", "tests/demo-first-frame.mjs",
             "tests/demo-flow.mjs"],
            cwd=Path(__file__).resolve().parents[1],
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
