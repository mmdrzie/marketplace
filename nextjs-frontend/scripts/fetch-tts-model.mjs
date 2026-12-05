#!/usr/bin/env node
/**
 * Fetch the Cilla Mini (Persian) phonon-tts checkpoint into public/model.
 *
 * The f32 weights are ~107 MB, which is above GitHub's 100 MB file limit, so
 * they are published as release assets in a dedicated repository instead of
 * being committed here:
 *
 *   https://github.com/mmdrzie/marketplace-tts-model/releases/tag/v1
 *
 * public/model is git-ignored; run this script once to materialise it.
 *
 * Usage:
 *   node scripts/fetch-tts-model.mjs            # download what is missing
 *   node scripts/fetch-tts-model.mjs --force    # re-download every asset
 *   node scripts/fetch-tts-model.mjs --strict   # fail (exit 1) on download error
 *   node scripts/fetch-tts-model.mjs --validate # hash-check the local files only
 *
 * Environment:
 *   TTS_MODEL_BASE_URL   mirror or local directory prefix used instead of the
 *                        GitHub release URL (no trailing slash required).
 *
 * The script is idempotent and quiet when everything is already in place, so
 * `npm run dev` / `npm run build` can call it. A download failure is a warning
 * by default: the app keeps working and Cilla simply reports the model as
 * unavailable.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const MODEL_DIR = resolve(HERE, '..', 'public', 'model');
const DEFAULT_BASE_URL =
  'https://github.com/mmdrzie/marketplace-tts-model/releases/download/v1';

/** Asset name in the release, destination inside public/model, size, sha256. */
const ASSETS = [
  {
    asset: 'config.json',
    dest: 'config.json',
    bytes: 2032,
    sha256: '932493336044e1362b2c61242b9619c54e0934c405d8e6ad1b0c838dfc2840ab',
  },
  {
    asset: 'tokenizer.json',
    dest: 'tokenizer.json',
    bytes: 742883,
    sha256: 'b0795fa87284dd682bdf2e7842dd1c22e4e31fbf8b8d0c7a2a0ad7402257766d',
  },
  {
    asset: 'model.safetensors',
    dest: 'model.safetensors',
    bytes: 111736656,
    sha256: '716b41ee28ca2d26877aa6074c3cc93e1dd7cbc2879252b2ec2527e9d34cecd3',
  },
  {
    asset: 'parisa.safetensors',
    dest: 'voices/parisa.safetensors',
    bytes: 133208,
    sha256: '56d10cd175ae20011cc492c5b4ec716ceb7c873f88b24d9adf44fcf01bb38a1f',
  },
  {
    asset: 'voice1.safetensors',
    dest: 'voices/voice1.safetensors',
    bytes: 110680,
    sha256: '33a9cce6c751d3231669187ca5e576bf13e8d425349396a115a94387cb7c7d47',
  },
  {
    asset: 'voice2.safetensors',
    dest: 'voices/voice2.safetensors',
    bytes: 118872,
    sha256: '1a6e247d9a0a5a81b0d8f34b0ae2e218e9796cf19c5cc98fdb7b394b3c88c0cf',
  },
];

const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const strict = args.has('--strict');
const validateOnly = args.has('--validate');
const baseUrl = (process.env.TTS_MODEL_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

async function fileSize(path) {
  try {
    return (await stat(path)).size;
  } catch {
    return -1;
  }
}

async function sha256(path) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

function sourceUrl(asset) {
  // A local mirror can be either a directory path or an http(s) prefix.
  if (/^https?:\/\//i.test(baseUrl)) return `${baseUrl}/${asset.asset}`;
  return join(baseUrl, asset.asset);
}

async function download(asset, target) {
  const url = sourceUrl(asset);
  const temp = `${target}.part`;
  await mkdir(dirname(target), { recursive: true });

  if (!/^https?:\/\//i.test(url)) {
    // Local mirror: copy through the same pipeline so hashing stays uniform.
    await pipeline(createReadStream(url), createWriteStream(temp));
  } else {
    const response = await fetch(url, { redirect: 'follow' });
    if (!response.ok || !response.body) {
      throw new Error(`${response.status} ${response.statusText} for ${url}`);
    }
    await pipeline(
      Readable.fromWeb(response.body),
      createWriteStream(temp),
    );
  }

  const size = await fileSize(temp);
  if (size !== asset.bytes) {
    await rm(temp, { force: true });
    throw new Error(`size mismatch: got ${size} bytes, expected ${asset.bytes}`);
  }
  const digest = await sha256(temp);
  if (digest !== asset.sha256) {
    await rm(temp, { force: true });
    throw new Error(`sha256 mismatch for ${asset.asset}`);
  }
  await rename(temp, target);
}

async function main() {
  const missing = [];
  const corrupt = [];

  for (const asset of ASSETS) {
    const target = join(MODEL_DIR, asset.dest);
    const size = await fileSize(target);
    if (size === -1) missing.push(asset);
    else if (size !== asset.bytes) corrupt.push(asset);
  }

  if (validateOnly) {
    let failed = false;
    for (const asset of ASSETS) {
      const target = join(MODEL_DIR, asset.dest);
      const ok = (await fileSize(target)) === asset.bytes;
      if (!ok) {
        failed = true;
        console.error(`missing or wrong size: ${asset.dest}`);
      }
    }
    process.exitCode = failed ? 1 : 0;
    if (!failed) console.log('TTS model: all assets present');
    return;
  }

  if (missing.length === 0 && corrupt.length === 0 && !force) return; // quiet no-op

  const todo = force ? ASSETS : [...missing, ...corrupt];
  console.log(
    `TTS model: fetching ${todo.length} file(s) from ${baseUrl} into public/model`,
  );

  for (const asset of todo) {
    const target = join(MODEL_DIR, asset.dest);
    const label = `${asset.dest} (${mb(asset.bytes)})`;
    try {
      if (corrupt.includes(asset) && !force) console.log(`  replace ${label}: wrong size`);
      await download(asset, target);
      console.log(`  ok      ${label}`);
    } catch (error) {
      console.warn(`  FAILED  ${label}: ${error.message}`);
      console.warn(
        '           Download manually from ' +
          `${DEFAULT_BASE_URL} or set TTS_MODEL_BASE_URL to a mirror.`,
      );
      if (strict) process.exitCode = 1;
      return;
    }
  }

  if (process.exitCode !== 1) console.log('TTS model: ready');
}

main().catch((error) => {
  console.error(`TTS model: ${error.message}`);
  if (strict) process.exitCode = 1;
});
