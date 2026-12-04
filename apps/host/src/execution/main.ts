import {
  sha256Hex,
  type ErrorCode,
  type ValuePair,
} from '@tenon/protocol';
import {
  EXEC_PROTOCOL_VERSION,
  validateExecRun,
  type ExecFailureMessage,
  type ExecRunMessage,
  type ExecSuccessMessage,
} from '../execution-protocol.js';

interface Object3DLike {
  isObject3D: true;
  isScene?: boolean;
  traverse(fn: (child: unknown) => void): void;
}

interface GLTFExporterLike {
  parseAsync(input: unknown, options: Record<string, unknown>): Promise<unknown>;
}

interface GLTFExporterModule {
  GLTFExporter: new () => GLTFExporterLike;
}

interface ExecutionBoot {
  port: MessagePort;
  nonce: string;
  imports: Record<string, string>;
}

const boot = (
  window as unknown as { __TENON_EXECUTION_BOOT__?: ExecutionBoot }
).__TENON_EXECUTION_BOOT__;

if (!boot) throw new Error('execution bootstrap did not initialize the realm');
const executionBoot = boot;

class ExecutionError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'ExecutionError';
    this.code = code;
  }
}

const PUBLIC_MESSAGES: Partial<Record<ErrorCode, string>> = {
  'source-hash': 'source hash mismatch',
  'source-size': 'source exceeds the size limit',
  'runtime-load': 'runtime failed to load',
  import: 'generator import failed',
  'entry-missing': 'generator entry is missing or not a function',
  generator: 'generator threw',
  'abi-output': 'generator did not return a three.js Object3D',
  'abi-scene': 'generator returned a Scene',
  material: 'generator used an unsupported shader material',
  export: 'GLB export failed',
  protocol: 'execution message was invalid',
  busy: 'execution realm is already running',
  internal: 'execution realm failed',
};

function publicMessage(code: ErrorCode): string {
  return PUBLIC_MESSAGES[code] ?? 'execution realm failed';
}

function importMessage(name: string, error: unknown): string {
  const detail = error instanceof Error ? error.message : '';
  const specifier =
    /Failed to resolve module specifier ["']([^"']+)["']/.exec(detail)?.[1] ??
    /Failed to fetch dynamically imported module:\s*(\S+)/.exec(detail)?.[1];
  return `import failed: ${specifier ?? name}`;
}

function resolveImport(
  specifier: string,
  imports: Record<string, string>,
): { mapped: boolean; url?: string } {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/|\.{1,2}\/)/i.test(specifier)) {
    return { mapped: true, url: specifier };
  }
  const mapped = imports[specifier];
  if (mapped !== undefined) return { mapped: true, url: mapped };
  const prefix = Object.keys(imports)
    .filter((key) => key.endsWith('/') && specifier.startsWith(key))
    .sort((left, right) => right.length - left.length)[0];
  const base = prefix === undefined ? undefined : imports[prefix];
  if (prefix !== undefined && base !== undefined) {
    return { mapped: true, url: `${base}${specifier.slice(prefix.length)}` };
  }
  return { mapped: false };
}

function generatorImportMessage(
  source: string,
  imports: Record<string, string>,
  fallback: string,
): string {
  const specifiers: string[] = [];
  const pattern = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(pattern)) {
    const specifier = match[1];
    if (specifier !== undefined && !specifiers.includes(specifier)) specifiers.push(specifier);
  }
  for (const specifier of specifiers) {
    const resolved = resolveImport(specifier, imports);
    if (!resolved.mapped) return `import failed: ${specifier}`;
  }
  const resolved = specifiers
    .map((specifier) => resolveImport(specifier, imports).url ?? specifier)
    .slice(0, 4);
  return `import failed: ${resolved.length > 0 ? resolved.join(', ') : fallback}`;
}

const port = executionBoot.port;
const nonce = executionBoot.nonce;
let busy = false;
let completed = false;

async function storageDenied(): Promise<boolean> {
  try {
    localStorage.setItem('tenon-probe', '1');
    localStorage.removeItem('tenon-probe');
    return false;
  } catch {
    return true;
  }
}

function assertAbi(output: unknown): asserts output is Object3DLike {
  if (output === null || typeof output !== 'object') {
    throw new ExecutionError('abi-output', publicMessage('abi-output'));
  }
  if ((output as { isObject3D?: unknown }).isObject3D !== true) {
    throw new ExecutionError('abi-output', publicMessage('abi-output'));
  }
  if ((output as { isScene?: unknown }).isScene === true) {
    throw new ExecutionError('abi-scene', publicMessage('abi-scene'));
  }

  let shaderMaterial = false;
  (output as Object3DLike).traverse((child) => {
    const material = (child as { material?: unknown }).material;
    const materials = Array.isArray(material) ? material : [material];
    for (const candidate of materials) {
      if (
        candidate !== null &&
        typeof candidate === 'object' &&
        ((candidate as { isShaderMaterial?: unknown }).isShaderMaterial === true ||
          (candidate as { isRawShaderMaterial?: unknown }).isRawShaderMaterial === true)
      ) {
        shaderMaterial = true;
      }
    }
  });
  if (shaderMaterial) {
    throw new ExecutionError('material', publicMessage('material'));
  }
}

async function run(message: ExecRunMessage): Promise<ExecSuccessMessage | ExecFailureMessage> {
  const started = performance.now();
  const timings: Record<string, number> = {};
  let moduleUrl: string | null = null;

  try {
    const actualHash = await sha256Hex(message.source.text);
    if (actualHash !== message.source.sha256) {
      throw new ExecutionError('source-hash', publicMessage('source-hash'));
    }

    const runtimeStarted = performance.now();
    let GLTFExporter: GLTFExporterModule['GLTFExporter'];
    try {
      const runtime = (await import(
        'three/addons/exporters/GLTFExporter.js'
      )) as GLTFExporterModule;
      GLTFExporter = runtime.GLTFExporter;
    } catch (error) {
      throw new ExecutionError(
        'import',
        importMessage('three/addons/exporters/GLTFExporter.js', error),
      );
    }
    timings.runtimeImportMs = performance.now() - runtimeStarted;

    const importStarted = performance.now();
    let module: Record<string, unknown>;
    try {
      moduleUrl = URL.createObjectURL(
        new Blob([message.source.text], { type: 'text/javascript' }),
      );
      module = (await import(moduleUrl)) as Record<string, unknown>;
    } catch (error) {
      throw new ExecutionError(
        'import',
        generatorImportMessage(
          message.source.text,
          executionBoot.imports,
          moduleUrl ?? 'generator source',
        ),
      );
    }
    timings.generatorImportMs = performance.now() - importStarted;

    const entry = message.entry === 'default' ? module.default : module[message.entry];
    if (typeof entry !== 'function') {
      throw new ExecutionError('entry-missing', publicMessage('entry-missing'));
    }

    const values = Object.create(null) as Record<string, unknown>;
    for (const [key, value] of message.values as ValuePair[]) values[key] = value;

    const entryStarted = performance.now();
    let output: unknown;
    try {
      output = await entry(values);
    } catch {
      throw new ExecutionError('generator', publicMessage('generator'));
    }
    timings.entryMs = performance.now() - entryStarted;

    assertAbi(output);
    output.traverse((child) => {
      (child as { userData?: Record<string, unknown> }).userData = {};
    });

    const exportStarted = performance.now();
    let glb: unknown;
    try {
      const exporter = new GLTFExporter();
      glb = await exporter.parseAsync(output, {
        binary: true,
        trs: true,
        onlyVisible: false,
        includeCustomExtensions: false,
        maxTextureSize: 2048,
      });
    } catch {
      throw new ExecutionError('export', publicMessage('export'));
    }
    timings.exportMs = performance.now() - exportStarted;

    if (!(glb instanceof ArrayBuffer) || glb.byteLength === 0) {
      throw new ExecutionError('export', publicMessage('export'));
    }

    const denied = await storageDenied();
    timings.totalMs = performance.now() - started;
    return {
      type: 'exec-result',
      protocol: EXEC_PROTOCOL_VERSION,
      nonce: message.nonce,
      runId: message.runId,
      ok: true,
      glb,
      glbBytes: glb.byteLength,
      moduleUrlRevoked: moduleUrl !== null,
      storageDenied: denied,
      timings,
    };
  } catch (error) {
    const code = error instanceof ExecutionError ? error.code : 'internal';
    timings.totalMs = performance.now() - started;
    return {
      type: 'exec-error',
      protocol: EXEC_PROTOCOL_VERSION,
      nonce: message.nonce,
      runId: message.runId,
      ok: false,
      error: { code, message: code === 'import' && error instanceof Error ? error.message : publicMessage(code) },
      moduleUrlRevoked: moduleUrl !== null,
      storageDenied: await storageDenied(),
      timings,
    };
  } finally {
    if (moduleUrl) URL.revokeObjectURL(moduleUrl);
  }
}

port.addEventListener('message', async (messageEvent) => {
  const input = messageEvent.data;
  if (!input || typeof input !== 'object' || input.nonce !== nonce) return;
  if (input.type !== 'exec-run' || busy || completed) return;

  const runMessage = validateExecRun(input);
  if (!runMessage.ok) {
    port.postMessage({
      type: 'exec-error',
      protocol: EXEC_PROTOCOL_VERSION,
      nonce,
      runId: typeof input.runId === 'string' ? input.runId : '',
      ok: false,
      error: { code: runMessage.error.code, message: publicMessage(runMessage.error.code) },
      moduleUrlRevoked: false,
      storageDenied: await storageDenied(),
      timings: {},
    });
    return;
  }

  busy = true;
  try {
    const result = await run(runMessage.value);
    completed = true;
    if (result.ok) {
      port.postMessage(result, [result.glb]);
    } else {
      port.postMessage(result);
    }
  } finally {
    busy = false;
  }
});

port.postMessage({
  type: 'exec-ready',
  protocol: EXEC_PROTOCOL_VERSION,
  nonce,
});
