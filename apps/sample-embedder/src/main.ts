import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sha256Hex } from '@tenon/protocol';
import { TenonHostClient, importOrigins, isTenonError } from '@tenon/sdk';

const DEFAULT_HOST = 'http://127.0.0.1:4180/v1/embed.html';
const hostUrl =
  new URLSearchParams(location.search).get('host') ??
  import.meta.env.VITE_TENON_HOST_URL ??
  DEFAULT_HOST;

const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.180.0';
const GENERATOR_IMPORTS: Record<string, string> = {
  three: `${THREE_CDN}/build/three.module.js`,
  'three/addons/': `${THREE_CDN}/examples/jsm/`,
};
const CDN_ORIGINS = importOrigins(GENERATOR_IMPORTS);

const status = document.getElementById('status');
const meta = document.getElementById('meta');
const preview = document.getElementById('preview');
const form = document.getElementById('params') as HTMLFormElement;
const runButton = document.getElementById('run') as HTMLButtonElement;
const widthInput = document.getElementById('width') as HTMLInputElement;
const heightInput = document.getElementById('height') as HTMLInputElement;
const depthInput = document.getElementById('depth') as HTMLInputElement;
const colorInput = document.getElementById('color') as HTMLInputElement;

let renderer: THREE.WebGLRenderer | null = null;
let rendererAvailable = false;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0f12);
const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
camera.position.set(4, 4, 5);
camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x30343c, 2.2));
const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(3, 6, 4);
scene.add(key);

try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(640, 360, false);
  preview?.append(renderer.domElement);
  rendererAvailable = true;
} catch {
  renderer = null;
  rendererAvailable = false;
}

const loader = new GLTFLoader();
let currentRoot: THREE.Object3D | null = null;
let lastResult: Record<string, unknown> | null = null;
let lastTriangles = 0;

function setStatus(text: string): void {
  if (status) status.textContent = text;
}

function valuesFromForm(): [string, string | number | boolean][] {
  return [
    ['width', Number(widthInput.value)],
    ['height', Number(heightInput.value)],
    ['depth', Number(depthInput.value)],
    ['color', colorInput.value],
  ];
}

function countTriangles(root: THREE.Object3D): number {
  let triangles = 0;
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const index = mesh.geometry.index;
    const position = mesh.geometry.attributes.position;
    if (index) triangles += index.count / 3;
    else if (position) triangles += position.count / 3;
  });
  return Math.round(triangles);
}

async function showResult(glb: ArrayBuffer): Promise<void> {
  const gltf = await loader.parseAsync(glb, '');
  if (currentRoot) scene.remove(currentRoot);
  currentRoot = gltf.scene;
  scene.add(currentRoot);
  lastTriangles = countTriangles(currentRoot);
  if (renderer) {
    try {
      renderer.render(scene, camera);
    } catch {
      rendererAvailable = false;
    }
  }
}

const client = new TenonHostClient({ src: hostUrl });
let session: Awaited<ReturnType<typeof client.createSession>> | null = null;

async function boot(): Promise<void> {
  setStatus('loading generator source…');
  const response = await fetch(new URL('generators/box.js', location.href));
  if (!response.ok) throw new Error(`source fetch failed: ${response.status}`);
  const sourceText = await response.text();
  const sourceSha256 = await sha256Hex(sourceText);

  session = await client.createSession({
    format: 'javascript-esm',
    formatVersion: 1,
    entry: 'entry',
    source: { text: sourceText, sha256: sourceSha256, kind: 'inline' },
    runtime: { name: 'three', version: '0.180.0' },
    imports: GENERATOR_IMPORTS,
    license: { name: 'Sample embedder' },
    provenance: { title: 'Sample box' },
  });

  if (meta) {
    meta.textContent = JSON.stringify(
      {
        source: 'generators/box.js (fetched and hashed here)',
        sourceSha256,
        runtime: session.runtime,
        imports: GENERATOR_IMPORTS,
        cdnOrigins: CDN_ORIGINS,
        license: session.license,
        provenance: session.provenance,
        warnings: session.warnings,
      },
      null,
      2,
    );
  }
  setStatus(`ready — modules from ${CDN_ORIGINS.join(', ')}`);
  (window as unknown as { __SAMPLE_READY__: boolean }).__SAMPLE_READY__ = true;
}

async function acceptanceRun(
  source: string,
  values: [string, string | number | boolean][],
): Promise<Record<string, unknown>> {
  let acceptanceSession: Awaited<ReturnType<typeof client.createSession>> | null = null;
  try {
    acceptanceSession = await client.createSession({
      format: 'javascript-esm',
      formatVersion: 1,
      entry: 'entry',
      source: { text: source, sha256: await sha256Hex(source), kind: 'inline' },
      runtime: { name: 'three', version: '0.180.0' },
      imports: GENERATOR_IMPORTS,
    });
    const result = await acceptanceSession.run(values);
    return {
      ok: true,
      glbBytes: result.glb.byteLength,
      stats: result.stats,
      warnings: result.warnings,
    };
  } catch (error) {
    return {
      ok: false,
      code: isTenonError(error) ? error.code : 'acceptance',
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    await acceptanceSession?.dispose();
  }
}

async function runValues(
  values: [string, string | number | boolean][],
): Promise<Record<string, unknown>> {
  if (!session) throw new Error('session is not ready');
  runButton.disabled = true;
  setStatus('running…');
  try {
    const result = await session.run(values);
    await showResult(result.glb);
    lastResult = {
      glbBytes: result.glb.byteLength,
      stats: result.stats,
      extensionsUsed: result.extensionsUsed,
      warnings: result.warnings,
      runtimeRevision: result.runtimeRevision,
      sourceSha256: result.sourceSha256,
      outputSha256: result.outputSha256,
      previewTriangles: lastTriangles,
      rendererAvailable,
    };
    (window as unknown as { __SAMPLE_LAST_RESULT__: unknown }).__SAMPLE_LAST_RESULT__ =
      lastResult;
    setStatus(`ok — ${lastTriangles} triangles`);
    return lastResult;
  } catch (error) {
    const normalized = isTenonError(error)
      ? { code: error.code, message: error.message, retryable: error.retryable }
      : { code: 'sample', message: error instanceof Error ? error.message : String(error) };
    setStatus(`error — ${normalized.code}`);
    (window as unknown as { __SAMPLE_ERROR__: unknown }).__SAMPLE_ERROR__ = normalized;
    throw error;
  } finally {
    runButton.disabled = false;
  }
}

form?.addEventListener('submit', (event) => {
  event.preventDefault();
  void runValues(valuesFromForm());
});

(window as unknown as { __SAMPLE__: unknown }).__SAMPLE__ = {
  client,
  get session() {
    return session;
  },
  runValues,
  acceptanceRun,
  get lastResult() {
    return lastResult;
  },
  get previewTriangles() {
    return lastTriangles;
  },
  get rendererAvailable() {
    return rendererAvailable;
  },
};

boot().catch((error: unknown) => {
  const normalized = {
    code: isTenonError(error) ? error.code : 'sample',
    message: error instanceof Error ? error.message : String(error),
  };
  setStatus(`fatal — ${normalized.code}`);
  (window as unknown as { __SAMPLE_ERROR__: unknown }).__SAMPLE_ERROR__ = normalized;
});
