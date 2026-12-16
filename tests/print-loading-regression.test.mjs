import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execute = promisify(execFile);

// Exercise the real print checks with both immediate and delayed offline CSS
// responses. Disabling a link can discard its sheet; re-enabling is asynchronous.
test('print controls wait for stylesheet reloads before judging layout or privacy', { timeout: 30000 }, async t => {
  const temporary = await mkdtemp(join(tmpdir(), 'foundry-print-loading-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  await cp(new URL('../web/', import.meta.url), join(temporary, 'web'), { recursive: true });
  await mkdir(join(temporary, 'tests'));
  for (const name of ['browser-helper.mjs', 'print-regression.test.mjs']) {
    await cp(new URL(name, import.meta.url), join(temporary, 'tests', name));
  }
  for (const delay of [0, 80]) {
    const preload = join(temporary, 'delay-css.mjs');
    await writeFile(preload, `
      import fs from 'node:fs/promises';
      import { syncBuiltinESMExports } from 'node:module';
      const readFile = fs.readFile;
      fs.readFile = async function(path, ...args) {
        if (String(path).endsWith('/print.css')) {
          await new Promise(resolve => setTimeout(resolve, ${delay}));
        }
        return readFile.call(this, path, ...args);
      };
      syncBuiltinESMExports();
    `);
    await t.test(`${delay}ms offline stylesheet response`, async () => {
      const { stdout, stderr } = await execute(process.execPath, [
        '--import', preload, '--test', '--test-reporter=tap',
        '--test-skip-pattern=PDF text verification|every feature|first print|longer content|single oversized|printed engine|native printing|native PDF',
        'tests/print-regression.test.mjs',
      ], { cwd: temporary, timeout: 12000,
        env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
      assert.equal(stderr, '');
      for (const title of ['first frame', 'independent criteria', 'only the three']) {
        assert.match(stdout, new RegExp(`ok \\d+ - ${title}`));
      }
      assert.match(stdout, /# fail 0\b/);
    });
  }
});
