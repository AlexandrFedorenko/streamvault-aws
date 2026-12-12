#!/usr/bin/env node
// Generates key-art covers (1280×720 JPG) for the demo films: a frame of the film as backdrop
// plus title typography, rendered as HTML in headless Chrome.
//
//   node scripts/covers.mjs <samples-dir>      → <Title>.jpg (cover) + <Title>.backdrop.jpg (clean frame)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './lib/chrome.mjs';

const dir = resolve(process.argv[2] || 'samples');
const { films } = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'demo-catalog.json'), 'utf8'));
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function coverHtml(film, backdropDataUrl) {
  const s = film.style;
  return `<!doctype html><html><head><style>
    * { margin: 0; box-sizing: border-box; }
    body { width: 1280px; height: 720px; overflow: hidden; background: #000; font-family: ${s.font}; color: #fff; }
    .bg { position: absolute; inset: 0; background: url(${backdropDataUrl}) center / cover; transform: scale(1.06); }
    .shade { position: absolute; inset: 0; background:
      radial-gradient(ellipse at 75% 40%, transparent 30%, rgba(0,0,0,.35) 75%),
      linear-gradient(0deg, rgba(0,0,0,.82) 0%, rgba(0,0,0,.25) 45%, transparent 70%); }
    .grain { position: absolute; inset: 0; opacity: .08; mix-blend-mode: overlay;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3'/%3E%3C/filter%3E%3Crect width='200' height='200' filter='url(%23n)'/%3E%3C/svg%3E"); }
    .copy { position: absolute; left: 72px; right: 72px; bottom: 64px; }
    .eyebrow { font: 600 15px/1 'Avenir Next', 'Helvetica Neue', sans-serif; letter-spacing: .38em; text-transform: uppercase; color: ${s.accent}; margin-bottom: 22px; display: flex; align-items: center; gap: 14px; }
    .eyebrow::before { content: ''; width: 34px; height: 2px; background: ${s.accent}; }
    h1 { font-size: ${film.title.length > 11 ? 112 : 132}px; line-height: .92; font-weight: ${s.weight}; font-style: ${s.italic ? 'italic' : 'normal'};
      letter-spacing: ${s.spacing}; text-transform: ${s.case}; text-shadow: 0 6px 40px rgba(0,0,0,.45); }
    p { margin-top: 22px; font: 400 24px/1.3 'Avenir Next', 'Helvetica Neue', sans-serif; color: rgba(255,255,255,.82); letter-spacing: .01em; }
  </style></head><body>
    <div class="bg"></div><div class="shade"></div><div class="grain"></div>
    <div class="copy">
      <div class="eyebrow">A StreamVault Original</div>
      <h1>${esc(film.title)}</h1>
      <p>${esc(film.tagline)}</p>
    </div>
  </body></html>`;
}

const chrome = await launch({ width: 1280, height: 720, scale: 1, port: 9334 });
try {
  for (const film of films) {
    const video = join(dir, `${film.title}.mp4`);
    if (!existsSync(video)) continue;
    const frame = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', '6', '-i', video, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '2', '-']);
    writeFileSync(join(dir, `${film.title}.backdrop.jpg`), frame);
    const html = coverHtml(film, `data:image/jpeg;base64,${frame.toString('base64')}`);
    await chrome.navigate(`data:text/html;base64,${Buffer.from(html).toString('base64')}`);
    await chrome.evaluate('document.fonts.ready.then(() => true)');
    writeFileSync(join(dir, `${film.title}.jpg`), await chrome.capture('jpeg', 90));
    console.log(`  🖼  ${film.title}.jpg`);
  }
} finally {
  await chrome.close();
}
