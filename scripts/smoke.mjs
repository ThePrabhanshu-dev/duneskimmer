// Headless Chrome smoke test via the DevTools protocol (dev server must be running).
// Usage: node scripts/smoke.mjs <outDir> <width> <height> <prefix> [touch]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [outDir = '.', width = '1440', height = '900', prefix = 'desk', touchFlag = ''] = process.argv.slice(2);
const touch = touchFlag === 'touch';
const URL = process.env.DS_URL || 'http://127.0.0.1:5180/';
const PORT = 9300 + Math.floor(Math.random() * 400);
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
mkdirSync(outDir, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'ds-chrome-'));

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--hide-scrollbars',
    '--autoplay-policy=no-user-gesture-required',
    `--window-size=${width},${height}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // not up yet
    }
    await sleep(250);
  }
  throw new Error('Chrome DevTools endpoint did not start');
}

const ws = new WebSocket(await getWsUrl());
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

let seq = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    errors.push(`EXCEPTION: ${d.exception?.description || d.text}`);
  } else if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    errors.push(`CONSOLE.${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    errors.push(`LOG: ${msg.params.entry.text} ${msg.params.entry.url || ''}`);
  }
};
function send(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
  return res.result.value;
}
async function shot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(outDir, `${prefix}-${name}.png`), Buffer.from(res.data, 'base64'));
  console.log(`shot ${prefix}-${name}.png`);
}
async function click(selector) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) console.log(`MISSING selector ${selector}`);
  return ok;
}

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: Number(width),
    height: Number(height),
    deviceScaleFactor: touch ? 2 : 1,
    mobile: touch,
  });
  if (touch) {
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
  }

  await send('Page.navigate', { url: URL });
  await sleep(3200);
  console.log('screen1', await evaluate(`window.__duneskimmer ? window.__duneskimmer.getScreen() : 'NO_HOOK'`));
  await shot('01-menu');

  await click('.menu-cta .btn-primary');
  await sleep(1200);
  await shot('02-trails');

  await click('[data-action="launch"]');
  await sleep(1600);
  await shot('03-briefing');

  await click('.briefing-actions .btn-primary');
  await sleep(900);
  await shot('04-countdown');
  await sleep(2400);
  await shot('05-run-start');

  // Start a trail from the map with the autopilot? Just capture live run after 3s.
  await sleep(2500);
  await evaluate(`window.__duneskimmer && window.__duneskimmer.setAuto && window.__duneskimmer.setAuto(false)`).catch(() => {});
  await shot('06-run-mid');
  console.log('run', JSON.stringify(await evaluate(`window.__duneskimmer ? window.__duneskimmer.getRun() : null`)));

  // Pause
  await click('.hud-pause');
  await sleep(700);
  await shot('07-pause');
  await click('.pause-actions .btn-primary');
  await sleep(500);

  // Mobile touch controls need the run in racing state; also check how-to modal from pause.
  await click('.hud-pause');
  await sleep(500);
  await evaluate(`document.querySelector('.overlay')?.scrollTo(0, 0)`).catch(() => {});
  await click('.pause-actions-row .btn-ghost:nth-child(2)');
  await sleep(900);
  console.log('screen2', await evaluate(`window.__duneskimmer ? window.__duneskimmer.getScreen() : 'NO_HOOK'`));
  await shot('08-trails-return');

  await evaluate(`window.scrollTo(0, 0)`);
  // How-to from the trail map (only when a "How to play" link exists there? it does in the header).
  const gotHowto = await click('.trails-head-side .text-link');
  await sleep(800);
  await shot('09-howto');

  console.log('ERRORS', errors.length);
  for (const e of errors.slice(0, 30)) console.log(e);
} catch (err) {
  console.log('SMOKE_FAILED', err.message);
  console.log('COLLECTED_ERRORS', errors.length);
  for (const e of errors.slice(0, 30)) console.log(e);
  process.exitCode = 1;
} finally {
  ws.close();
  chrome.kill();
  await sleep(300);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // ignore
  }
}
