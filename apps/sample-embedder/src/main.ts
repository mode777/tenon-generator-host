import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sha256Hex, type Scalar } from '@tenon/protocol';
import { TenonHostClient, importOrigins, isTenonError } from '@tenon/sdk';

const DEFAULT_HOST = 'http://127.0.0.1:4180/v1/embed.html';
const hostUrl =
  new URLSearchParams(location.search).get('host') ??
  import.meta.env.VITE_TENON_HOST_URL ??
  DEFAULT_HOST;

const DEFAULT_GLB = 'generators/box.glb';

type ParameterType = 'number' | 'integer' | 'boolean' | 'string';

interface ParameterDescriptor {
  key: string;
  type: ParameterType;
  default?: Scalar;
  title?: string;
  description?: string;
  enum?: Scalar[];
  minimum?: number;
  maximum?: number;
  multipleOf?: number;
  format?: string;
  control?: string;
  unit?: string;
}

interface TenonGeneratorPayload {
  version: number;
  generator: {
    format: string;
    formatVersion: number;
    entry: string;
    runtime: { name: 'three'; version: string };
    source?: string;
    url?: string;
    sha256: string;
    imports: Record<string, string>;
    license?: { name: string; url?: string; notice?: string; spdx?: string };
  };
  parameters?: {
    schema?: ParameterDescriptor[];
    values?: Record<string, Scalar>;
    presets?: Record<string, Record<string, Scalar>>;
  };
  provenance?: {
    assetId?: string;
    title?: string;
    url?: string;
    metadata?: Record<string, unknown>;
  };
}

interface LoadedGlb {
  url: URL;
  payload: TenonGeneratorPayload;
  gltf: Awaited<ReturnType<GLTFLoader['parseAsync']>>;
}

const status = document.getElementById('status');
const meta = document.getElementById('meta');
const preview = document.getElementById('preview');
const form = document.getElementById('params') as HTMLFormElement;
const glbForm = document.getElementById('glb-form') as HTMLFormElement;
const glbInput = document.getElementById('glb-url') as HTMLInputElement;
const glbStatus = document.getElementById('glb-status');

let renderer: THREE.WebGLRenderer | null = null;
let rendererAvailable = false;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0f12);
const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
camera.position.set(4, 4, 5);
camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x30343c, 2.2));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
keyLight.position.set(3, 6, 4);
scene.add(keyLight);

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
let session: Awaited<ReturnType<TenonHostClient['createSession']>> | null = null;
let payload: TenonGeneratorPayload | null = null;
let parameterSchema: ParameterDescriptor[] = [];
let parameterPresets: Record<string, Record<string, Scalar>> = {};
let initialParameterValues = new Map<string, Scalar>();
let glbUrl: URL | null = null;
let runButton: HTMLButtonElement | null = null;
let glbLoadCount = 0;

function setStatus(text: string): void {
  if (status) status.textContent = text;
}

function setGlbStatus(text: string): void {
  if (glbStatus) glbStatus.textContent = text;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isScalar(value: unknown): value is Scalar {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${label} must be an object`);
  return value;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${label} must be a non-empty string`);
  }
  return value;
}

function resolveGlbUrl(input: string): URL {
  const url = new URL(input, location.href);
  if (url.protocol !== 'https:' && url.origin !== location.origin) {
    throw new Error('GLB URL must be same-origin or an absolute https URL');
  }
  return url;
}

function parseParameterSchema(value: unknown): ParameterDescriptor[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('parameters.schema must be an array');
  const seen = new Set<string>();
  return value.map((entry, index) => {
    const record = requireRecord(entry, `parameters.schema[${index}]`);
    const key = requireString(record.key, `parameters.schema[${index}].key`);
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) {
      throw new Error(`parameters.schema[${index}].key is invalid`);
    }
    if (seen.has(key)) throw new Error(`parameters.schema has duplicate key "${key}"`);
    seen.add(key);
    const type = record.type;
    if (type !== 'number' && type !== 'integer' && type !== 'boolean' && type !== 'string') {
      throw new Error(`parameters.schema[${index}].type is unsupported`);
    }
    const descriptor: ParameterDescriptor = { key, type };
    if (record.default !== undefined) {
      if (!isScalar(record.default)) throw new Error(`parameters.schema[${index}].default is invalid`);
      descriptor.default = record.default;
    }
    if (record.title !== undefined) descriptor.title = String(record.title);
    if (record.description !== undefined) descriptor.description = String(record.description);
    if (record.enum !== undefined) {
      if (!Array.isArray(record.enum) || record.enum.length === 0) {
        throw new Error(`parameters.schema[${index}].enum must be a non-empty array`);
      }
      descriptor.enum = record.enum.map((item) => {
        if (!isScalar(item)) throw new Error(`parameters.schema[${index}].enum contains a non-scalar`);
        return item;
      });
    }
    for (const numeric of ['minimum', 'maximum', 'multipleOf'] as const) {
      if (record[numeric] !== undefined) {
        if (typeof record[numeric] !== 'number' || !Number.isFinite(record[numeric])) {
          throw new Error(`parameters.schema[${index}].${numeric} must be a finite number`);
        }
        descriptor[numeric] = record[numeric];
      }
    }
    if (record.format !== undefined) descriptor.format = String(record.format);
    if (record.control !== undefined) descriptor.control = String(record.control);
    if (record.unit !== undefined) descriptor.unit = String(record.unit);
    return descriptor;
  });
}

function parsePayload(input: unknown): TenonGeneratorPayload {
  const record = requireRecord(input, 'TENON_generator');
  if (record.version !== 1) throw new Error('TENON_generator.version must be 1');
  const generator = requireRecord(record.generator, 'TENON_generator.generator');
  if (generator.format !== 'javascript-esm' || generator.formatVersion !== 1) {
    throw new Error('TENON_generator.generator must be javascript-esm version 1');
  }
  const entry = requireString(generator.entry, 'TENON_generator.generator.entry');
  const runtime = requireRecord(generator.runtime, 'TENON_generator.generator.runtime');
  const runtimeName = requireString(runtime.name, 'TENON_generator.generator.runtime.name');
  if (runtimeName !== 'three') {
    throw new Error('TENON_generator.generator.runtime.name must be "three"');
  }
  const runtimeVersion = requireString(
    runtime.version,
    'TENON_generator.generator.runtime.version',
  );
  const sha256 = requireString(generator.sha256, 'TENON_generator.generator.sha256');
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error('TENON_generator.generator.sha256 must be lowercase hex SHA-256');
  }
  const recordImports = requireRecord(
    generator.imports,
    'TENON_generator.generator.imports',
  );
  const imports = Object.create(null) as Record<string, string>;
  for (const [key, value] of Object.entries(recordImports)) {
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error(`TENON_generator.generator.imports["${key}"] must be a string`);
    }
    imports[key] = value;
  }
  if (Object.keys(imports).length === 0) {
    throw new Error('TENON_generator.generator.imports must not be empty');
  }
  if (generator.source === undefined && generator.url === undefined) {
    throw new Error('TENON_generator.generator needs source or url');
  }
  if (generator.source !== undefined && typeof generator.source !== 'string') {
    throw new Error('TENON_generator.generator.source must be a string');
  }
  if (generator.url !== undefined && typeof generator.url !== 'string') {
    throw new Error('TENON_generator.generator.url must be a string');
  }
  const parameters = requireRecord(record.parameters, 'TENON_generator.parameters');
  const schema = parseParameterSchema(parameters.schema);
  const values = requireRecord(parameters.values, 'TENON_generator.parameters.values');
  const normalizedValues: Record<string, Scalar> = {};
  for (const [key, value] of Object.entries(values)) {
    if (!isScalar(value)) throw new Error(`parameters.values["${key}"] is not a scalar`);
    normalizedValues[key] = value;
  }

  let presets: Record<string, Record<string, Scalar>> | undefined;
  if (parameters.presets !== undefined) {
    const presetRecord = requireRecord(parameters.presets, 'TENON_generator.parameters.presets');
    presets = {};
    for (const [name, preset] of Object.entries(presetRecord)) {
      const presetValues = requireRecord(
        preset,
        `TENON_generator.parameters.presets["${name}"]`,
      );
      const normalized: Record<string, Scalar> = {};
      for (const [key, value] of Object.entries(presetValues)) {
        if (!isScalar(value)) {
          throw new Error(`parameters.presets["${name}"]["${key}"] is not a scalar`);
        }
        normalized[key] = value;
      }
      presets[name] = normalized;
    }
  }

  let license: TenonGeneratorPayload['generator']['license'];
  if (isRecord(generator.license)) {
    license = { name: requireString(generator.license.name, 'generator.license.name') };
    for (const field of ['url', 'notice', 'spdx'] as const) {
      if (typeof generator.license[field] === 'string') license[field] = generator.license[field];
    }
  }

  let provenance: TenonGeneratorPayload['provenance'];
  if (isRecord(record.provenance)) {
    provenance = {};
    for (const field of ['assetId', 'title', 'url'] as const) {
      if (typeof record.provenance[field] === 'string') {
        provenance[field] = record.provenance[field];
      }
    }
    if (isRecord(record.provenance.metadata)) {
      provenance.metadata = record.provenance.metadata;
    }
  }

  const parsed: TenonGeneratorPayload = {
    version: 1,
    generator: {
      format: 'javascript-esm',
      formatVersion: 1,
      entry,
      runtime: { name: runtimeName, version: runtimeVersion },
      sha256,
      ...(typeof generator.source === 'string' ? { source: generator.source } : {}),
      ...(typeof generator.url === 'string' ? { url: generator.url } : {}),
      imports,
      ...(license === undefined ? {} : { license }),
    },
    parameters: {
      schema,
      values: normalizedValues,
      ...(presets === undefined ? {} : { presets }),
    },
    ...(provenance === undefined ? {} : { provenance }),
  };
  return parsed;
}

function validateParameter(descriptor: ParameterDescriptor, value: Scalar): void {
  if (descriptor.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error(`"${descriptor.key}" must be a finite number`);
  }
  if (descriptor.type === 'integer' && (typeof value !== 'number' || !Number.isInteger(value))) {
    throw new Error(`"${descriptor.key}" must be an integer`);
  }
  if (descriptor.type === 'boolean' && typeof value !== 'boolean') {
    throw new Error(`"${descriptor.key}" must be a boolean`);
  }
  if (descriptor.type === 'string' && typeof value !== 'string') {
    throw new Error(`"${descriptor.key}" must be a string`);
  }
  if (descriptor.enum !== undefined && !descriptor.enum.includes(value)) {
    throw new Error(`"${descriptor.key}" is not one of its enum values`);
  }
  if (typeof value === 'number') {
    if (descriptor.minimum !== undefined && value < descriptor.minimum) {
      throw new Error(`"${descriptor.key}" is below its minimum`);
    }
    if (descriptor.maximum !== undefined && value > descriptor.maximum) {
      throw new Error(`"${descriptor.key}" is above its maximum`);
    }
    if (descriptor.multipleOf !== undefined) {
      const steps = value / descriptor.multipleOf;
      if (Math.abs(steps - Math.round(steps)) > 1e-9) {
        throw new Error(`"${descriptor.key}" is not a multiple of ${descriptor.multipleOf}`);
      }
    }
  }
  if (
    descriptor.format === 'color' &&
    (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
  ) {
    throw new Error(`"${descriptor.key}" must be a #rrggbb colour`);
  }
}

function initialValues(
  schema: ParameterDescriptor[],
  values: Record<string, Scalar>,
): Map<string, Scalar> {
  const known = new Set(schema.map((descriptor) => descriptor.key));
  for (const key of Object.keys(values)) {
    if (!known.has(key)) throw new Error(`parameters.values contains unknown key "${key}"`);
  }
  const result = new Map<string, Scalar>();
  for (const descriptor of schema) {
    const value = Object.hasOwn(values, descriptor.key)
      ? values[descriptor.key]
      : descriptor.default;
    if (value === undefined) continue;
    validateParameter(descriptor, value);
    result.set(descriptor.key, value);
  }
  return result;
}

async function resolveSource(
  loaded: LoadedGlb,
): Promise<{ text: string; sha256: string; kind: 'inline' | 'url'; url?: string }> {
  const generator = loaded.payload.generator;
  let text: string;
  let kind: 'inline' | 'url';
  let sourceUrl: string | undefined;
  if (typeof generator.source === 'string') {
    text = generator.source;
    kind = 'inline';
  } else {
    const url = new URL(requireString(generator.url, 'generator.url'), loaded.url);
    if (url.protocol !== 'https:' && url.origin !== location.origin) {
      throw new Error('generator.url must be same-origin or an absolute https URL');
    }
    const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!response.ok) throw new Error(`generator source fetch failed: ${response.status}`);
    text = await response.text();
    // The host only accepts an https URL for kind: "url". For a same-origin
    // http fetch, send the text as inline and leave the URL as display metadata.
    kind = url.protocol === 'https:' ? 'url' : 'inline';
    if (url.protocol === 'https:') sourceUrl = url.href;
  }
  const actual = await sha256Hex(text);
  if (actual !== generator.sha256) {
    throw new Error('generator source SHA-256 does not match the GLB payload');
  }
  return {
    text,
    sha256: actual,
    kind,
    ...(sourceUrl === undefined ? {} : { url: sourceUrl }),
  };
}

function renderRoot(root: THREE.Object3D): void {
  if (currentRoot) scene.remove(currentRoot);
  currentRoot = root;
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
  renderRoot(gltf.scene);
}

function formatValue(value: Scalar): string {
  return typeof value === 'boolean' ? String(value) : String(value);
}

function addControl(container: HTMLElement, descriptor: ParameterDescriptor, value: Scalar | undefined): void {
  const label = document.createElement('label');
  const title = descriptor.title ?? descriptor.key;
  label.textContent = title;
  label.title = descriptor.description ?? '';

  let input: HTMLInputElement | HTMLSelectElement;
  if (descriptor.type === 'boolean') {
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = value === true;
    input = checkbox;
  } else if (descriptor.type === 'string' && descriptor.format === 'color') {
    const color = document.createElement('input');
    color.type = 'color';
    color.value = typeof value === 'string' ? value : '#000000';
    input = color;
  } else if (descriptor.enum !== undefined) {
    const select = document.createElement('select');
    for (const optionValue of descriptor.enum) {
      const option = document.createElement('option');
      option.value = formatValue(optionValue);
      option.textContent = formatValue(optionValue);
      option.selected = value !== undefined && formatValue(value) === option.value;
      select.append(option);
    }
    select.addEventListener('change', () => {
      const preset = parameterPresets[select.value];
      if (preset) applyPreset(preset);
    });
    input = select;
  } else if (
    (descriptor.type === 'number' || descriptor.type === 'integer') &&
    (descriptor.control === 'range' ||
      (descriptor.minimum !== undefined && descriptor.maximum !== undefined))
  ) {
    const range = document.createElement('input');
    range.type = 'range';
    if (descriptor.minimum !== undefined) range.min = String(descriptor.minimum);
    if (descriptor.maximum !== undefined) range.max = String(descriptor.maximum);
    range.step =
      descriptor.multipleOf !== undefined
        ? String(descriptor.multipleOf)
        : descriptor.type === 'integer'
          ? '1'
          : 'any';
    range.value = String(typeof value === 'number' ? value : descriptor.minimum ?? 0);
    const output = document.createElement('output');
    output.textContent = `${range.value}${descriptor.unit ?? ''}`;
    range.addEventListener('input', () => {
      output.textContent = `${range.value}${descriptor.unit ?? ''}`;
    });
    label.append(range, output);
    input = range;
  } else {
    const simple = document.createElement('input');
    simple.type = descriptor.type === 'number' || descriptor.type === 'integer' ? 'number' : 'text';
    if (descriptor.type === 'number' || descriptor.type === 'integer') {
      if (descriptor.minimum !== undefined) simple.min = String(descriptor.minimum);
      if (descriptor.maximum !== undefined) simple.max = String(descriptor.maximum);
      simple.step =
        descriptor.multipleOf !== undefined
          ? String(descriptor.multipleOf)
          : descriptor.type === 'integer'
            ? '1'
            : 'any';
    }
    simple.value = value === undefined ? '' : formatValue(value);
    input = simple;
  }

  input.name = descriptor.key;
  input.dataset.type = descriptor.type;
  if (descriptor.description !== undefined) input.title = descriptor.description;
  if (!label.contains(input)) label.append(input);
  container.append(label);
}

function applyPreset(preset: Record<string, Scalar>): void {
  for (const [key, value] of Object.entries(preset)) {
    const descriptor = parameterSchema.find((candidate) => candidate.key === key);
    if (!descriptor) continue;
    validateParameter(descriptor, value);
    const input = form.elements.namedItem(key) as
      | HTMLInputElement
      | HTMLSelectElement
      | null;
    if (!input) continue;
    if (
      descriptor.type === 'boolean' &&
      input instanceof HTMLInputElement &&
      input.type === 'checkbox'
    ) {
      input.checked = value === true;
    } else {
      input.value = formatValue(value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
}

function renderParameters(
  schema: ParameterDescriptor[],
  values: Map<string, Scalar>,
): void {
  form.replaceChildren();
  for (const descriptor of schema) {
    addControl(form, descriptor, values.get(descriptor.key));
  }
  const run = document.createElement('button');
  run.id = 'run';
  run.type = 'submit';
  run.textContent = 'Run generator';
  form.append(run);
  runButton = run;

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Reset';
  reset.addEventListener('click', () => {
    for (const [key, value] of initialParameterValues) {
      const input = form.elements.namedItem(key) as HTMLInputElement | HTMLSelectElement | null;
      if (!input) continue;
      if (input instanceof HTMLInputElement && input.type === 'checkbox') {
        input.checked = value === true;
      } else {
        input.value = formatValue(value);
      }
    }
  });
  form.append(reset);
}

function valuesFromForm(): [string, Scalar][] {
  const pairs: [string, Scalar][] = [];
  for (const descriptor of parameterSchema) {
    const input = form.elements.namedItem(descriptor.key) as
      | HTMLInputElement
      | HTMLSelectElement
      | null;
    if (!input) continue;
    let value: Scalar;
    if (descriptor.type === 'boolean' && input instanceof HTMLInputElement && input.type === 'checkbox') {
      value = input.checked;
    } else if (descriptor.type === 'number' || descriptor.type === 'integer') {
      value = Number(input.value);
    } else if (descriptor.type === 'boolean') {
      value = input.value === 'true';
    } else {
      value = input.value;
    }
    validateParameter(descriptor, value);
    pairs.push([descriptor.key, value]);
  }
  return pairs;
}

function updateMeta(
  loaded: LoadedGlb,
  sourceSha256: string,
  sessionRuntime: unknown,
  warnings: string[],
): void {
  if (!meta) return;
  const imports = loaded.payload.generator.imports;
  meta.textContent = JSON.stringify(
    {
      glb: loaded.url.href,
      source: loaded.payload.generator.source ? 'inline in GLB' : loaded.payload.generator.url,
      sourceSha256,
      runtime: sessionRuntime,
      imports,
      cdnOrigins: importOrigins(imports),
      license: loaded.payload.generator.license,
      provenance: loaded.payload.provenance,
      parameters: {
        schema: parameterSchema.map((descriptor) => descriptor.key),
        values: Object.fromEntries(initialParameterValues),
      },
      warnings,
    },
    null,
    2,
  );
}

async function loadGlb(input: string): Promise<Record<string, unknown>> {
  (window as unknown as { __SAMPLE_READY__: boolean }).__SAMPLE_READY__ = false;
  setStatus('loading GLB…');
  setGlbStatus(input);
  const url = resolveGlbUrl(input);
  const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!response.ok) throw new Error(`GLB fetch failed: ${response.status}`);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength === 0) throw new Error('GLB is empty');

  const gltf = await loader.parseAsync(bytes, '');
  const parser = gltf.parser as unknown as {
    json?: { nodes?: Array<{ extensions?: Record<string, unknown> }> };
  };
  const node = parser.json?.nodes?.find(
    (candidate) => candidate.extensions?.TENON_generator !== undefined,
  );
  if (!node?.extensions?.TENON_generator) {
    throw new Error('GLB has no TENON_generator extension on a node');
  }
  const parsed = parsePayload(node.extensions.TENON_generator);
  const loaded: LoadedGlb = { url, payload: parsed, gltf };
  const source = await resolveSource(loaded);

  await session?.dispose();
  session = await client.createSession({
    format: 'javascript-esm',
    formatVersion: 1,
    entry: parsed.generator.entry,
    source,
    runtime: parsed.generator.runtime,
    imports: parsed.generator.imports,
    ...(parsed.generator.license === undefined ? {} : { license: parsed.generator.license }),
    ...(parsed.provenance === undefined ? {} : { provenance: parsed.provenance }),
  });

  payload = parsed;
  glbUrl = url;
  parameterSchema = parsed.parameters?.schema ?? [];
  parameterPresets = parsed.parameters?.presets ?? {};
  initialParameterValues = initialValues(
    parameterSchema,
    parsed.parameters?.values ?? {},
  );
  renderParameters(parameterSchema, initialParameterValues);
  renderRoot(gltf.scene);
  lastResult = null;
  (window as unknown as { __SAMPLE_LAST_RESULT__: unknown }).__SAMPLE_LAST_RESULT__ =
    undefined;
  updateMeta(loaded, source.sha256, session.runtime, session.warnings);
  setStatus(`ready — ${parameterSchema.length} parameters — ${glbUrl.pathname}`);
  (window as unknown as { __SAMPLE_READY__: boolean }).__SAMPLE_READY__ = true;
  glbLoadCount += 1;
  (window as unknown as { __SAMPLE_GLB_LOAD_COUNT__: number }).__SAMPLE_GLB_LOAD_COUNT__ =
    glbLoadCount;
  return {
    glb: url.href,
    entry: parsed.generator.entry,
    parameters: parameterSchema.map((descriptor) => descriptor.key),
    values: Object.fromEntries(initialParameterValues),
    triangles: lastTriangles,
  };
}

async function acceptanceRun(
  source: string,
  values: [string, Scalar][],
): Promise<Record<string, unknown>> {
  if (!payload) throw new Error('load a GLB before running acceptance probes');
  let acceptanceSession: Awaited<ReturnType<TenonHostClient['createSession']>> | null = null;
  try {
    acceptanceSession = await client.createSession({
      format: 'javascript-esm',
      formatVersion: 1,
      entry: 'entry',
      source: { text: source, sha256: await sha256Hex(source), kind: 'inline' },
      runtime: payload.generator.runtime,
      imports: payload.generator.imports,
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
  values: [string, Scalar][],
): Promise<Record<string, unknown>> {
  if (!session) throw new Error('session is not ready');
  if (runButton) runButton.disabled = true;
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
    if (runButton) runButton.disabled = false;
  }
}

const client = new TenonHostClient({ src: hostUrl });

form?.addEventListener('submit', (event) => {
  event.preventDefault();
  void runValues(valuesFromForm()).catch((error: unknown) => {
    const normalized = {
      code: isTenonError(error) ? error.code : 'sample',
      message: error instanceof Error ? error.message : String(error),
    };
    (window as unknown as { __SAMPLE_ERROR__: unknown }).__SAMPLE_ERROR__ = normalized;
  });
});

glbForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  void loadGlb(glbInput.value).catch((error: unknown) => {
    const normalized = {
      code: isTenonError(error) ? error.code : 'sample',
      message: error instanceof Error ? error.message : String(error),
    };
    setStatus(`error — ${normalized.code}`);
    setGlbStatus(normalized.message);
    (window as unknown as { __SAMPLE_ERROR__: unknown }).__SAMPLE_ERROR__ = normalized;
  });
});

(window as unknown as { __SAMPLE__: unknown }).__SAMPLE__ = {
  client,
  get session() {
    return session;
  },
  get generator() {
    return payload?.generator ?? null;
  },
  get parameterSchema() {
    return parameterSchema;
  },
  get parameterValues() {
    return Object.fromEntries(initialParameterValues);
  },
  get parameterPresets() {
    return parameterPresets;
  },
  get glbUrl() {
    return glbUrl?.href ?? null;
  },
  loadGlb,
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

const initialGlb = new URLSearchParams(location.search).get('glb') ?? DEFAULT_GLB;
glbInput.value = initialGlb;
loadGlb(initialGlb).catch((error: unknown) => {
  const normalized = {
    code: isTenonError(error) ? error.code : 'sample',
    message: error instanceof Error ? error.message : String(error),
  };
  setStatus(`fatal — ${normalized.code}`);
  setGlbStatus(normalized.message);
  (window as unknown as { __SAMPLE_ERROR__: unknown }).__SAMPLE_ERROR__ = normalized;
});
