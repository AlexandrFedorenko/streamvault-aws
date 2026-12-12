// Tiny headless-Chrome driver over the DevTools protocol (Node ≥ 22 has WebSocket built in).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

export const chromePath = () => CANDIDATES.find((p) => existsSync(p));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ width = 1440, height = 900, scale = 2, port = 9333 } = {}) {
  const bin = chromePath();
  if (!bin) throw new Error('Google Chrome not found (set CHROME_PATH)');
  const profileDir = mkdtempSync(join(tmpdir(), 'sv-chrome-'));
  const proc = spawn(bin, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`,
    '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--allow-file-access-from-files', 'about:blank',
  ], { stdio: 'ignore' });

  let ws;
  for (let i = 0; i < 50 && !ws; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      }
    } catch { ws = undefined; }
    if (!ws) await sleep(200);
  }
  if (!ws) throw new Error('Could not connect to Chrome');

  let seq = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method) listeners.forEach((l) => l(msg));
  };

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) =>
    (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  const waitFor = async (expression, timeout = 30_000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await evaluate(expression).catch(() => false)) return;
      await sleep(250);
    }
    throw new Error(`Timed out waiting for: ${expression}`);
  };
  const navigate = async (url) => {
    const loaded = new Promise((res) => listeners.push(function l(m) {
      if (m.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(l), 1); res(); }
    }));
    await send('Page.navigate', { url });
    await loaded;
  };
  const capture = async (format = 'jpeg', quality = 90) =>
    Buffer.from((await send('Page.captureScreenshot', { format, quality })).data, 'base64');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });

  const close = async () => {
    ws.close();
    proc.kill();
    await sleep(300);
    rmSync(profileDir, { recursive: true, force: true });
  };
  return { send, evaluate, waitFor, navigate, capture, close };
}
