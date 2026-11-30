import type { Object3D } from 'three';
import {
  sha256Hex,
  type ErrorCode,
  type ValuePair,
} from '@tenon/protocol';
import {
  EXEC_PROTOCOL_VERSION,
  validateExecInit,
  validateExecRun,
  type ExecFailureMessage,
  type ExecRunMessage,
  type ExecSuccessMessage,
} from '../execution-protocol.js';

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

let port: MessagePort | null = null;
let nonce: string | null = null;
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

function assertAbi(output: unknown): asserts output is { traverse: (fn: (child: unknown) => void) => void } {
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
  (output as { traverse: (fn: (child: unknown) => void) => void }).traverse((child) => {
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
    let GLTFExporter: typeof import('three/addons/exporters/GLTFExporter.js').GLTFExporter;
    try {
      ({ GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js'));
    } catch {
      throw new ExecutionError('runtime-load', publicMessage('runtime-load'));
    }
    timings.runtimeImportMs = performance.now() - runtimeStarted;

    const importStarted = performance.now();
    let module: Record<string, unknown>;
    try {
      moduleUrl = URL.createObjectURL(
        new Blob([message.source.text], { type: 'text/javascript' }),
      );
      module = (await import(moduleUrl)) as Record<string, unknown>;
    } catch {
      throw new ExecutionError('import', publicMessage('import'));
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
    (output as { traverse: (fn: (child: unknown) => void) => void }).traverse((child) => {
      (child as { userData?: Record<string, unknown> }).userData = {};
    });

    const exportStarted = performance.now();
    let glb: unknown;
    try {
      const exporter = new GLTFExporter();
      glb = await exporter.parseAsync(output as Object3D, {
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
      error: { code, message: publicMessage(code) },
      moduleUrlRevoked: moduleUrl !== null,
      storageDenied: await storageDenied(),
      timings,
    };
  } finally {
    if (moduleUrl) URL.revokeObjectURL(moduleUrl);
  }
}

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || window.parent === window) return;
  if (event.data?.type !== 'exec-init' || !event.ports?.[0] || port) return;

  const init = validateExecInit(event.data);
  if (!init.ok) return;

  port = event.ports[0];
  port.start();
  nonce = init.value.nonce;
  port.postMessage({
    type: 'exec-ready',
    protocol: EXEC_PROTOCOL_VERSION,
    nonce,
  });

  port.addEventListener('message', async (messageEvent) => {
    const input = messageEvent.data;
    if (!input || typeof input !== 'object' || input.nonce !== nonce) return;
    if (input.type !== 'exec-run' || busy || completed) return;

    const runMessage = validateExecRun(input);
    if (!runMessage.ok) {
      port?.postMessage({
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
        port?.postMessage(result, [result.glb]);
      } else {
        port?.postMessage(result);
      }
    } finally {
      busy = false;
    }
  });
});
