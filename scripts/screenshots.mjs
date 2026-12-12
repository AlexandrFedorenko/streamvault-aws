#!/usr/bin/env node
// Captures README screenshots of the production build with headless Chrome.
//
//   node scripts/screenshots.mjs <base-url> [profile-id]     (used by `make screenshots`)
//
// Writes docs/screenshots/{home,home-rows,upload}.jpg at 1440×900 @2x.
import { writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './lib/chrome.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.argv[2] || 'http://127.0.0.1:3002').replace(/\/$/, '');
const PROFILE = process.argv[3] || 'demo-profile-0001';
const OUT = join(HERE, '..', 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });

// Only images inside the viewport: lazy images further down never load in a static capture.
const imagesLoaded = `[...document.images].filter((i) => {
  const r = i.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
}).every((i) => i.complete && i.naturalWidth > 0)`;

const chrome = await launch({ width: 1440, height: 900, scale: 2 });
const work = mkdtempSync(join(tmpdir(), 'sv-shots-'));

async function goto(path, ready) {
  await chrome.navigate(BASE + path);
  await chrome.waitFor(ready);
  await chrome.waitFor(imagesLoaded);
  await sleep(1200); // let entrance animations settle
}

async function shot(name) {
  writeFileSync(join(OUT, `${name}.jpg`), await chrome.capture('jpeg', 88));
  console.log(`  ✓ docs/screenshots/${name}.jpg`);
}

try {
  // A viewer profile that already has "continue watching" + "my list" data (see demo_activity).
  await chrome.navigate(`${BASE}/`);
  await chrome.evaluate(`localStorage.setItem('sv-profile', '${PROFILE}')`);

  await goto('/', `document.querySelectorAll('.row').length >= 3`);
  await shot('home');

  await chrome.evaluate('window.scrollTo(0, 640)');
  await sleep(800);
  await chrome.waitFor(imagesLoaded);
  await shot('home-rows');

  // Upload flow: a real file → presigned S3 PUT → pipeline stepper until "Published".
  const clip = join(work, 'Moonrise.mp4');
  execFileSync(join(HERE, 'render-look.sh'), ['aurora', clip, '6']);
  await goto('/upload/', `!!document.querySelector('input[type=file]')`);
  const { root } = await chrome.send('DOM.getDocument');
  const { nodeId } = await chrome.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
  await chrome.send('DOM.setFileInputFiles', { nodeId, files: [clip] });
  await chrome.waitFor(`!!document.querySelector('.drop img')`);
  await chrome.evaluate(`document.querySelector('.upload__form button.btn--primary').click()`);
  await chrome.waitFor(`!!document.querySelector('.upload__done')`, 90_000);
  await sleep(800);
  await shot('upload');
} finally {
  await chrome.close();
  rmSync(work, { recursive: true, force: true });
}
