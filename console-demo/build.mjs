// Builds the console trial served at /console/ from the console sources and their made-up factory.
// Usage: node console-demo/build.mjs [path to the console folder of zerolux-foundry]
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(process.argv[2] ?? resolve(here, '../../zerolux-foundry/console'));
const out = resolve(here, '../web/console');
const { build } = await import(pathToFileURL(createRequire(resolve(source, 'package.json')).resolve('vite')));

const change = (code, from, to) => {
  if (!code.includes(from)) throw new Error(`The console no longer contains: ${from}`);
  return code.replaceAll(from, to);
};

process.chdir(source);
await build({
  root: source, configFile: resolve(source, 'vite.config.ts'), mode: 'mock', base: './', logLevel: 'warn',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{
    name: 'console-demo', enforce: 'pre',
    resolveId(id) {
      if (id === 'node:crypto') return resolve(here, 'hash.ts');
      if (id === 'console-mock') return resolve(source, 'mock/server.ts');
    },
    transform(code, id) {
      if (id === resolve(source, 'src/main.tsx')) return `import ${JSON.stringify(resolve(here, 'browser.ts'))};\n${code}`;
      // Open on the one project that moves freely, not on the two that show what a hold looks like.
      if (id === resolve(source, 'src/App.tsx')) return change(code, 'landing(window.location.pathname)', "landing('/console/p/mock-palette')");
      // The trial has no older installation to read: only the engine's own folder name is kept.
      if (id === resolve(source, 'src/model/glance.ts')) return code.replace(/\(\?:\\\.[a-z]+\|foundry\)/g, 'foundry');
    },
    transformIndexHtml: html => html.replace('<title>zerolux-foundry</title>', '<title>Console · zerolux-foundry</title>\n    <meta name="robots" content="noindex">'),
  }],
  build: {
    outDir: out, emptyOutDir: true, sourcemap: false, target: 'es2022', assetsInlineLimit: 0,
    rollupOptions: { output: { entryFileNames: 'assets/[name]-[hash].mjs', chunkFileNames: 'assets/[name]-[hash].mjs' } },
  },
});

// Pictures come from memory: the page needs no other origin.
const page = resolve(out, 'index.html');
await writeFile(page, change(await readFile(page, 'utf8'), ' https://raw.githubusercontent.com', ''));

// Nothing private or unrelated may reach the public files.
let size = 0;
for (const entry of await readdir(out, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const bytes = await readFile(resolve(entry.parentPath, entry.name));
  size += bytes.length;
  const found = /\/Users\/|CLAUDE_CODE_OAUTH/i.exec(bytes.toString('latin1'));
  if (found) throw new Error(`${entry.name} contains "${found[0]}"`);
}
console.log(`web/console: ${(size / 1024).toFixed(0)} KB`);
