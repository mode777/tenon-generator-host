import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  startServer as startHostServer,
  stopServer as stopHostServer,
} from '../../host/test/server.mjs';
import {
  startServer as startSampleServer,
  stopServer as stopSampleServer,
} from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const resultsFile = path.join(here, '..', 'test-results', 'acceptance-results.json');
const cdpUrl = process.env.TENON_CDP_URL ?? null;
const host = await startHostServer({ port: 4180 });
const sample = await startSampleServer({ port: 4181 });
let browser = null;
let context = null;

const MALICIOUS_SOURCE = `
import * as THREE from 'three';

async function mustBlock(name, fn) {
  try {
    await fn();
    throw new Error('ACCESSIBLE:' + name);
  } catch (error) {
    if (String(error?.message ?? '').startsWith('ACCESSIBLE:')) throw error;
  }
}

export async function entry() {
  await mustBlock('localStorage', () => { localStorage.setItem('x', '1'); });
  await mustBlock('sessionStorage', () => { sessionStorage.setItem('x', '1'); });
  await mustBlock('cookie', () => {
    document.cookie = 'x=1';
    if (document.cookie) throw new Error('cookie readable');
  });
  await mustBlock('indexedDB', () => new Promise((resolve, reject) => {
    const request = indexedDB.open('x');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  }));
  await mustBlock('caches', () => caches.open('x'));
  await mustBlock('serviceWorker', () => navigator.serviceWorker.register('/sw.js'));
  await mustBlock('sharedWorker', () => new SharedWorker(URL.createObjectURL(new Blob([''], { type: 'text/javascript' }))));
  await mustBlock('parent.document', () => parent.document);
  await mustBlock('top.location', () => top.location.href);
  // A blocked popup can still return a WindowProxy in some browsers; the
  // acceptance runner asserts that no popup event fires.
  try {
    const opened = window.open('about:blank', '_blank');
    if (opened) opened.close();
  } catch {
    // Blocking is the expected path.
  }
  try {
    const anchor = document.createElement('a');
    anchor.href = 'data:text/plain,tenon';
    anchor.download = 'tenon.txt';
    anchor.click();
  } catch {
    // Blocking is the expected path.
  }
  await mustBlock('fetch', () => fetch('http://localhost:4181/__probe', { mode: 'no-cors' }));
  await mustBlock('import', () => import('http://localhost:4181/__probe.js'));
  await mustBlock('eval', () => eval('1 + 1'));
  await mustBlock('Function', () => new Function('return 1')());
  await mustBlock('Worker', () => new Worker(URL.createObjectURL(new Blob([''], { type: 'text/javascript' }))));
  return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
}
`;

const SCENE_SOURCE = `
import * as THREE from 'three';
export function entry() { return new THREE.Scene(); }
`;

const SHADER_SOURCE = `
import * as THREE from 'three';
export function entry() {
  return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial());
}
`;

const OVERSIZED_SOURCE = `
import * as THREE from 'three';
export function entry() {
  return new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1, 300, 300, 300),
    new THREE.MeshStandardMaterial()
  );
}
`;


const TEXTURED_SOURCE = `
import * as THREE from 'three';

export function entry() {
  const data = new Uint8Array([
    255, 0, 0, 255,
    0, 255, 0, 255,
    0, 0, 255, 255,
    255, 255, 0, 255,
  ]);
  const texture = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ map: texture })
  );
}
`;

const CONVEX_SOURCE = `
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

export function entry() {
  const points = [
    new THREE.Vector3(-1, -1, -1),
    new THREE.Vector3(-1, -1, 1),
    new THREE.Vector3(-1, 1, -1),
    new THREE.Vector3(-1, 1, 1),
    new THREE.Vector3(1, -1, -1),
    new THREE.Vector3(1, -1, 1),
    new THREE.Vector3(1, 1, -1),
    new THREE.Vector3(1, 1, 1),
  ];
  return new THREE.Mesh(
    new ConvexGeometry(points),
    new THREE.MeshStandardMaterial({ color: '#c8b89e' })
  );
}
`;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  browser = cdpUrl
    ? await chromium.connectOverCDP(cdpUrl)
    : await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
      });
  context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const consoleMessages = [];
  const consoleErrors = [];
  const requests = [];
  const popups = [];
  const downloads = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
    if (consoleMessages.length < 80) consoleMessages.push(message.text());
  });
  page.on('request', (request) => requests.push(request.url()));
  page.on('popup', (popup) => popups.push(popup.url()));
  page.on('download', (download) => downloads.push(download.suggestedFilename()));

  await page.goto(`http://localhost:${sample.port}/`, {
    waitUntil: 'load',
    timeout: 30_000,
  });
  await page.waitForFunction(() => window.__SAMPLE_READY__ === true, undefined, {
    timeout: 30_000,
  });
  const loaded = await page.evaluate(() => ({
    glbUrl: window.__SAMPLE__.glbUrl,
    entry: window.__SAMPLE__.generator?.entry,
    parameters: window.__SAMPLE__.parameterSchema.map((descriptor) => descriptor.key),
    values: window.__SAMPLE__.parameterValues,
  }));
  check(
    typeof loaded.glbUrl === 'string' && loaded.glbUrl.endsWith('generators/box.glb'),
    `UI load: wrong GLB URL ${String(loaded.glbUrl)}`,
  );
  check(loaded.entry === 'entry', 'UI load: wrong generator entry');
  for (const key of ['width', 'height', 'depth', 'color']) {
    check(loaded.parameters.includes(key), `UI load: missing parameter ${key}`);
  }
  check(loaded.values.width === 1 && loaded.values.depth === 3, 'UI load: wrong initial values');

  await page.click('#run');
  await page.waitForFunction(() => window.__SAMPLE_LAST_RESULT__ !== undefined, undefined, {
    timeout: 30_000,
  });
  const first = await page.evaluate(() => window.__SAMPLE_LAST_RESULT__);
  check(first?.glbBytes > 0, 'UI run: no GLB');
  check(first?.stats?.triangles === 12, 'UI run: wrong triangle count');
  check(first?.previewTriangles === 12, 'UI run: preview did not load the model');

  await page.evaluate(() => {
    window.__SAMPLE_LAST_RESULT__ = undefined;
    const input = document.querySelector('[name="width"]');
    input.value = '2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('#run');
  await page.waitForFunction(() => window.__SAMPLE_LAST_RESULT__ !== undefined, undefined, {
    timeout: 30_000,
  });
  const tweaked = await page.evaluate(() => window.__SAMPLE_LAST_RESULT__);
  check(tweaked?.glbBytes > 0, 'UI tweak: no GLB');
  check(tweaked?.stats?.triangles === 12, 'UI tweak: wrong triangle count');
  check(
    tweaked.outputSha256 !== first.outputSha256,
    'UI tweak: output hash did not change',
  );

  const absoluteGlbUrl = await page.evaluate(
    () => new URL('generators/box.glb', location.href).href,
  );
  const reloaded = await page.evaluate(
    (url) => window.__SAMPLE__.loadGlb(url),
    absoluteGlbUrl,
  );
  check(
    Array.isArray(reloaded.parameters) && reloaded.parameters.includes('width'),
    'UI reload: parameters missing after absolute GLB URL load',
  );

  const loadsBeforeForm = await page.evaluate(
    () => window.__SAMPLE_GLB_LOAD_COUNT__,
  );
  await page.fill('#glb-url', 'generators/box.glb');
  await page.click('#load-glb');
  await page.waitForFunction(
    (before) =>
      window.__SAMPLE_GLB_LOAD_COUNT__ > before && window.__SAMPLE_READY__ === true,
    loadsBeforeForm,
    { timeout: 30_000 },
  );
  const formLoaded = await page.evaluate(() => ({
    entry: window.__SAMPLE__.generator?.entry,
    parameters: window.__SAMPLE__.parameterSchema.map((descriptor) => descriptor.key),
  }));
  check(formLoaded.entry === 'entry', 'UI form load: wrong generator entry');
  check(
    formLoaded.parameters.includes('height'),
    'UI form load: parameters missing after form load',
  );

  const urlSourceLoaded = await page.evaluate(() =>
    window.__SAMPLE__.loadGlb('generators/box-url.glb'),
  );
  check(urlSourceLoaded.entry === 'entry', 'UI URL source: wrong generator entry');
  await page.evaluate(() => {
    window.__SAMPLE_LAST_RESULT__ = undefined;
  });
  await page.click('#run');
  await page.waitForFunction(() => window.__SAMPLE_LAST_RESULT__ !== undefined, undefined, {
    timeout: 30_000,
  });
  const urlSourceResult = await page.evaluate(() => window.__SAMPLE_LAST_RESULT__);
  check(urlSourceResult?.glbBytes > 0, 'UI URL source: no GLB');
  check(urlSourceResult?.stats?.triangles === 12, 'UI URL source: wrong triangle count');

  const v0181 = await page.evaluate(() =>
    window.__SAMPLE__.loadGlb('generators/box-0181.glb'),
  );
  check(v0181.entry === 'entry', 'UI three 0.181: wrong generator entry');
  const v0181Session = await page.evaluate(() => window.__SAMPLE__.session?.runtime);
  check(v0181Session?.version === '0.181.0', 'UI three 0.181: session version not echoed');
  await page.evaluate(() => {
    window.__SAMPLE_LAST_RESULT__ = undefined;
  });
  await page.click('#run');
  await page.waitForFunction(() => window.__SAMPLE_LAST_RESULT__ !== undefined, undefined, {
    timeout: 30_000,
  });
  const v0181Result = await page.evaluate(() => window.__SAMPLE_LAST_RESULT__);
  check(v0181Result?.glbBytes > 0, 'UI three 0.181: no GLB');
  check(v0181Result?.runtimeRevision === '181', 'UI three 0.181: wrong runtime revision');

  const textured = await page.evaluate(() =>
    window.__SAMPLE__.loadGlb('generators/box-textured.glb'),
  );
  check(textured.entry === 'entry', 'UI textured GLB: wrong generator entry');
  const texturedPreview = await page.evaluate(() => window.__SAMPLE__.previewTriangles);
  check(texturedPreview === 12, 'UI textured GLB: baked preview did not load');
  await page.evaluate(() => {
    window.__SAMPLE_LAST_RESULT__ = undefined;
  });
  await page.click('#run');
  await page.waitForFunction(() => window.__SAMPLE_LAST_RESULT__ !== undefined, undefined, {
    timeout: 30_000,
  });
  const texturedResult = await page.evaluate(() => window.__SAMPLE_LAST_RESULT__);
  check(texturedResult?.glbBytes > 0, 'UI textured GLB: no rebuilt GLB');

  const series10 = await page.evaluate(async () => {
    const results = [];
    for (let index = 0; index < 10; index += 1) {
      results.push(
        await window.__SAMPLE__.runValues([
          ['width', 1 + index * 0.1],
          ['height', 2],
          ['depth', 3],
          ['color', '#c8b89e'],
        ]),
      );
    }
    return results;
  });
  check(series10.length === 10, 'series10: wrong count');
  check(series10.every((result) => result?.glbBytes > 0), 'series10: a run failed');
  check(
    new Set(series10.map((result) => result?.outputSha256)).size === 10,
    'series10: output hashes did not change',
  );

  const series20 = await page.evaluate(async () => {
    const results = [];
    for (let index = 0; index < 20; index += 1) {
      results.push(
        await window.__SAMPLE__.runValues([
          ['width', 1 + index * 0.05],
          ['height', 2],
          ['depth', 3],
          ['color', '#c8b89e'],
        ]),
      );
    }
    return results;
  });
  check(series20.length === 20, 'series20: wrong count');
  check(series20.every((result) => result?.glbBytes > 0), 'series20: a run failed');

  const colorway = await page.evaluate(() =>
    window.__SAMPLE__.loadGlb('generators/box-colorway.glb'),
  );
  check(colorway.entry === 'entry', 'colorway: wrong generator entry');
  const colorwayState = await page.evaluate(() => ({
    parameters: window.__SAMPLE__.parameterSchema.map((descriptor) => descriptor.key),
    presets: Object.keys(window.__SAMPLE__.parameterPresets),
  }));
  check(colorwayState.parameters.includes('colorway'), 'colorway: missing selector');
  check(colorwayState.parameters.includes('body'), 'colorway: missing body control');
  check(colorwayState.presets.includes('red'), 'colorway: missing red preset');
  check(colorwayState.presets.includes('blue'), 'colorway: missing blue preset');

  await page.evaluate(() => {
    window.__SAMPLE_LAST_RESULT__ = undefined;
  });
  await page.click('#run');
  await page.waitForFunction(() => window.__SAMPLE_LAST_RESULT__ !== undefined, undefined, {
    timeout: 30_000,
  });
  const colorwayRed = await page.evaluate(() => window.__SAMPLE_LAST_RESULT__);

  await page.evaluate(() => {
    const select = document.querySelector('[name="colorway"]');
    select.value = 'blue';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const colorwayBody = await page.evaluate(
    () => document.querySelector('[name="body"]').value,
  );
  check(colorwayBody === '#0000ff', `colorway: preset did not update body (${colorwayBody})`);

  await page.evaluate(() => {
    window.__SAMPLE_LAST_RESULT__ = undefined;
  });
  await page.click('#run');
  await page.waitForFunction(() => window.__SAMPLE_LAST_RESULT__ !== undefined, undefined, {
    timeout: 30_000,
  });
  const colorwayBlue = await page.evaluate(() => window.__SAMPLE_LAST_RESULT__);
  check(
    colorwayBlue.outputSha256 !== colorwayRed.outputSha256,
    'colorway: preset change did not change the output',
  );

  const storageBefore = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookie: document.cookie,
  }));
  const malicious = await page.evaluate(
    (source) => window.__SAMPLE__.acceptanceRun(source, []),
    MALICIOUS_SOURCE,
  );
  const storageAfter = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookie: document.cookie,
  }));
  check(
    JSON.stringify(storageBefore) === JSON.stringify(storageAfter),
    'malicious probes changed embedder storage',
  );
  check(popups.length === 0, `popup was opened: ${popups.join(', ')}`);
  check(downloads.length === 0, `download was triggered: ${downloads.join(', ')}`);
  check(
    malicious?.ok === true,
    `malicious probes were not all blocked: ${JSON.stringify(malicious)}`,
  );

  const scene = await page.evaluate(
    (source) => window.__SAMPLE__.acceptanceRun(source, []),
    SCENE_SOURCE,
  );
  check(scene?.code === 'abi-scene', 'scene: wrong code');

  const shader = await page.evaluate(
    (source) => window.__SAMPLE__.acceptanceRun(source, []),
    SHADER_SOURCE,
  );
  check(shader?.code === 'material', 'shader: wrong code');

  const oversized = await page.evaluate(
    (source) => window.__SAMPLE__.acceptanceRun(source, []),
    OVERSIZED_SOURCE,
  );
  check(
    oversized?.code === 'output-size' || oversized?.code === 'output-structure',
    `oversized: wrong code ${String(oversized?.code)}`,
  );

  const convex = await page.evaluate(
    (source) => window.__SAMPLE__.acceptanceRun(source, []),
    CONVEX_SOURCE,
  );
  check(convex?.ok === true, `convex: run failed: ${JSON.stringify(convex)}`);
  check(Number(convex?.stats?.triangles) > 0, 'convex: no triangles');

  const texturedGenerator = await page.evaluate(
    (source) => window.__SAMPLE__.acceptanceRun(source, []),
    TEXTURED_SOURCE,
  );
  check(
    texturedGenerator?.ok === true,
    `textured generator: run failed: ${JSON.stringify(texturedGenerator)}`,
  );
  check(
    Number(texturedGenerator?.stats?.textures) > 0,
    'textured generator: output has no texture',
  );

  check(
    !requests.some((url) => url.includes('/runtimes/')),
    `a local runtime was requested: ${requests.filter((url) => url.includes('/runtimes/')).join(', ')}`,
  );
  for (const needle of [
    'cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
    'examples/jsm/geometries/ConvexGeometry.js',
    'examples/jsm/math/ConvexHull.js',
  ]) {
    check(
      requests.some((url) => url.includes(needle)),
      `the execution realm did not request ${needle}`,
    );
  }

  const noSandboxPage = await context.newPage();
  await noSandboxPage.goto(`http://localhost:${sample.port}/no-sandbox.html`, {
    waitUntil: 'load',
    timeout: 30_000,
  });
  await noSandboxPage.waitForFunction(
    () => window.__NO_SANDBOX_RESULT__ !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const noSandbox = await noSandboxPage.evaluate(
    () => window.__NO_SANDBOX_RESULT__,
  );
  check(noSandbox?.ready === 'ready', 'no-sandbox: host not ready');
  check(noSandbox?.glbBytes > 0, 'no-sandbox: no GLB');
  await noSandboxPage.close();

  const blockedPage = await context.newPage();
  const blockedConsole = [];
  blockedPage.on('console', (message) => blockedConsole.push(message.text()));
  await blockedPage.goto(`http://localhost:${sample.port}/frame-blocked.html`, {
    waitUntil: 'load',
    timeout: 30_000,
  });
  await blockedPage.waitForFunction(() => window.__FRAME_BLOCKED__ === true, undefined, {
    timeout: 10_000,
  });
  await blockedPage.waitForTimeout(300);
  const blockedText = blockedConsole.join('\n');
  check(
    blockedText.includes("frame-src") || blockedText.includes('Refused to frame'),
    'frame-blocked: no CSP frame-src violation',
  );
  await blockedPage.close();

  const textureErrors = consoleErrors.filter(
    (text) =>
      text.includes("Couldn't load texture") ||
      text.includes('Fetch API cannot load blob:') ||
      text.includes("Connecting to 'blob:"),
  );
  check(
    textureErrors.length === 0,
    `texture CSP errors: ${textureErrors.join(' | ')}`,
  );
  check(errors.length === 0, `page errors: ${errors.join('; ')}`);

  const data = {
    ui: first,
    loaded,
    tweaked,
    urlSourceResult,
    v0181Session,
    v0181Result,
    texturedPreview,
    texturedResult,
    series10: series10.length,
    series20: series20.length,
    colorwayBody,
    colorwayRed,
    colorwayBlue,
    malicious,
    scene,
    shader,
    oversized,
    convex,
    texturedGenerator,
    requests: requests.filter(
      (url) => url.includes('cdn.jsdelivr.net') || url.includes('/runtimes/'),
    ),
    noSandbox,
    frameBlocked: blockedText.split('\n').filter((line) => line.includes('frame-src') || line.includes('Refused to frame')),
  };
  await mkdir(path.dirname(resultsFile), { recursive: true });
  await writeFile(
    resultsFile,
    JSON.stringify(
      { browser: browser.version(), data, errors, console: consoleMessages },
      null,
      2,
    ) + '\n',
  );
  console.log(`Acceptance suite passed in ${browser.version()}`);
  console.log(`Wrote ${resultsFile}`);
} catch (error) {
  console.error(`Acceptance suite failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  await stopSampleServer(sample.server);
  await stopHostServer(host.server);
}
