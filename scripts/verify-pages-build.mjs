import assert from 'node:assert/strict';
import console from 'node:console';
import { readFile, readdir, stat } from 'node:fs/promises';
import { URL } from 'node:url';

const dist = new URL('../dist/', import.meta.url);
const base = '/RehabAI/';
const html = await readFile(new URL('index.html', dist), 'utf8');

for (const name of ['manifest.webmanifest', 'icon-180.png']) {
  assert.ok(html.includes(`${base}${name}`), `Missing Pages URL for ${name}`);
}

const references = [...html.matchAll(/(?:src|href)="(\/RehabAI\/[^"]+)"/g)]
  .map(match => match[1]);
assert.ok(references.some(path => path.startsWith(`${base}assets/`) && path.endsWith('.js')));
assert.ok(references.some(path => path.startsWith(`${base}assets/`) && path.endsWith('.css')));

for (const reference of references) {
  const relativePath = reference.slice(base.length);
  assert.ok((await stat(new URL(relativePath, dist))).size > 0, `Missing ${reference}`);
}

const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', dist), 'utf8'));
assert.equal(manifest.start_url, './');
assert.equal(manifest.scope, './');
for (const icon of manifest.icons) {
  assert.ok((await stat(new URL(icon.src, dist))).size > 0, `Missing icon ${icon.src}`);
}

const assets = await readdir(new URL('assets/', dist));
const videos = assets.filter(file => file.endsWith('.mp4'));
assert.equal(videos.length, 2, 'Expected the exercise demonstration and setup videos');
for (const video of videos) {
  assert.ok((await stat(new URL(`assets/${video}`, dist))).size > 0);
}

const modelFiles = [
  'vision_bundle.mjs',
  'pose_landmarker_full.task',
  'pose_landmarker_lite.task',
  'wasm/vision_wasm_internal.js',
  'wasm/vision_wasm_internal.wasm',
  'wasm/vision_wasm_nosimd_internal.js',
  'wasm/vision_wasm_nosimd_internal.wasm',
];
for (const file of modelFiles) {
  assert.ok((await stat(new URL(`pose-assets/${file}`, dist))).size > 0, `Missing ${file}`);
}

const publishedPaths = await readdir(dist);
assert.ok(!publishedPaths.some(name => name.startsWith('.env')), 'Environment file in Pages output');
console.log(`Verified ${references.length} Pages references, ${videos.length} videos and ${modelFiles.length} MediaPipe resources.`);
