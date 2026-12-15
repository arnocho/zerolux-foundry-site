import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { browser } from './browser-helper.mjs';

const spawn = childProcess.spawn;

test('browser artifacts are isolated and removed on success and failures', { timeout: 30000 }, async t => {
  const children = [], profiles = [];
  let fault = '';
  t.mock.method(childProcess, 'spawn', (file, args, options) => {
    const profile = args.find(arg => arg.startsWith('--user-data-dir=')).split('=')[1];
    profiles.push(profile);
    const child = fault === 'missing'
      ? spawn(resolve('tests/nonexistent-chromium'), [], options)
      : fault === 'startup' ? spawn(process.execPath, ['-e', 'process.exit(1)'], options)
        : spawn(file, args, options);
    children.push(child);
    return child;
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const removed = async profile => {
    await assert.rejects(stat(profile), { code: 'ENOENT' });
    await assert.rejects(stat(dirname(profile)), { code: 'ENOENT' });
  };

  await t.test('two live browsers have separate profiles; closing one preserves the other', async () => {
    let first, second;
    try {
      first = await browser();
      // Check the unchanged public behavior before testing the isolation boundary.
      await first.load();
      assert.equal(await first.evaluate('document.querySelectorAll(".hero").length'), 1);
      assert.equal(await first.evaluate('window.profileMarker = 17'), 17);
      second = await browser();
      await second.load();
      assert.equal(await second.evaluate('typeof window.profileMarker'), 'undefined');
      assert.notEqual(profiles[0], profiles[1]);
      assert.notEqual(dirname(profiles[0]), resolve('.verification'));
      await first.close();
      await removed(profiles[0]);
      assert.ok((await stat(profiles[1])).isDirectory());
      assert.equal(await second.evaluate('document.readyState'), 'complete');
    } finally {
      await Promise.all([first?.close(), second?.close()]);
    }
    await removed(profiles[1]);
  });

  await t.test('an assertion failure still cleans a rendered browser and in-memory PNG', async () => {
    await assert.rejects(async () => {
      const page = await browser();
      try {
        await page.viewport(320);
        await page.load();
        const { data } = await page.command('Page.captureScreenshot', { format: 'png' });
        assert.equal(Buffer.from(data, 'base64').readUInt32BE(16), 320);
        assert.fail('deliberate verification failure');
      } finally {
        await page.close();
      }
    }, { message: 'deliberate verification failure' });
    await removed(profiles.at(-1));
  });

  await t.test('a rejected close command still terminates the browser and removes its profile', async () => {
    const page = await browser(), child = children.at(-1);
    const write = child.stdio[3].write.bind(child.stdio[3]);
    child.stdio[3].write = data => write(data.replace('Browser.close', 'Browser.nonexistent'));
    await assert.rejects(page.close(), /wasn't found/);
    await removed(profiles.at(-1));
    await page.close(); // Cleanup is safe to repeat after failure.
  });

  await t.test('unexpected browser exit rejects commands and remains cleanable', async () => {
    const page = await browser(), child = children.at(-1);
    const closed = new Promise(resolve => child.once('close', resolve));
    child.kill('SIGKILL');
    await closed;
    try {
      await assert.rejects(page.evaluate('1'), /Browser exited/);
    } finally {
      await page.close();
    }
    await removed(profiles.at(-1));
  });

  for (const mode of ['missing', 'startup']) {
    await t.test(`${mode} launch failure removes the temporary root`, async () => {
      fault = mode;
      try {
        await assert.rejects(browser(), mode === 'missing' ? /ENOENT/ : /Browser exited|ECONNRESET|EPIPE/);
      } finally {
        fault = '';
      }
      await removed(profiles.at(-1));
    });
  }
});
