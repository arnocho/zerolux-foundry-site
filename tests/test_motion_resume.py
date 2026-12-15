"""Run preference-change regressions without sharing a live browser profile."""
from pathlib import Path
import subprocess
import unittest


class MotionResumeBrowser(unittest.TestCase):
    def test_motion_resume_first_frame(self):
        result = subprocess.run(
            ["node", "--test", "tests/demo-motion-resume.mjs"],
            cwd=Path(__file__).resolve().parents[1],
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
