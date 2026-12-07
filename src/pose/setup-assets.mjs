import console from 'node:console';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import config from './asset-config.json' with { type: 'json' };

const { models, modelVersion, visionVersion } = config;
const modelFile = (model) => `pose_landmarker_${model}.task`;

const destination = fileURLToPath(new URL('../../public/pose-assets/', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'rehabai-pose-'));

async function download(url, target) {
  const response = await globalThis.fetch(url, { signal: globalThis.AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`${response.status} downloading ${url}`);
  await writeFile(target, new Uint8Array(await response.arrayBuffer()));
}

try {
  const archive = join(temporary, 'vision.tgz');
  await Promise.all([
    download(`https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-${visionVersion}.tgz`, archive),
    ...models.map((model) => download(
      `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${model}/${modelVersion}/${modelFile(model)}`,
      join(temporary, modelFile(model)),
    )),
  ]);
  execFileSync('tar', ['-xzf', archive, '-C', temporary, 'package/vision_bundle.mjs', 'package/wasm']);
  const wasmFiles = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm',
    'vision_wasm_nosimd_internal.js', 'vision_wasm_nosimd_internal.wasm'];
  await mkdir(join(destination, 'wasm'), { recursive: true });
  const files = [['package/vision_bundle.mjs', 'vision_bundle.mjs'],
    ...wasmFiles.map((file) => [`package/wasm/${file}`, `wasm/${file}`]),
    ...models.map((model) => [modelFile(model), modelFile(model)])];
  // Stage each file beside its destination so interrupted writes cannot leave partial model files.
  for (const [source, target] of files) {
    const path = join(destination, target);
    const staged = `${path}.${process.pid}.tmp`;
    try {
      await writeFile(staged, await readFile(join(temporary, source)));
      await rename(staged, path);
    } finally {
      await rm(staged, { force: true });
    }
  }
  console.log(`MediaPipe ${visionVersion} / Full + Lite ${modelVersion} 已就绪。`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
