"""Run console interactions offline, separately from the other browser profiles."""
from pathlib import Path
import hashlib
import shutil
import subprocess
import tempfile
import unittest


class ConsoleBrowser(unittest.TestCase):
    def test_console_regressions(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory(prefix=".verification-console-", dir=root) as directory:
            sandbox = Path(directory)
            shutil.copytree(root / "web", sandbox / "web")
            (sandbox / "tests").mkdir()
            for name in ("browser-helper.mjs", "console-browser.mjs"):
                shutil.copyfile(root / "tests" / name, sandbox / "tests" / name)

            def tree():
                return {
                    str(path.relative_to(sandbox)): (
                        hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None
                    ) for path in sandbox.rglob("*")
                }

            before = tree()
            result = subprocess.run(
                ["node", "--test", "tests/console-browser.mjs"],
                cwd=sandbox, capture_output=True, text=True, timeout=120,
            )
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(tree(), before, "Console verification changed files or left artifacts")
