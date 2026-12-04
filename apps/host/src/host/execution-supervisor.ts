import {
  isErrorCode,
  type ErrorCode,
  type ValuePair,
} from '@tenon/protocol';

export interface ExecutionSource {
  text: string;
  sha256: string;
}

export interface ExecutionOptions {
  source: ExecutionSource;
  entry: string;
  imports: Record<string, string>;
  values: ValuePair[];
  timeoutMs: number;
}

export interface ExecutionSuccess {
  ok: true;
  glb: ArrayBuffer;
  glbBytes: number;
  timings: Record<string, number>;
}

export interface ExecutionFailure {
  ok: false;
  error: { code: ErrorCode; message: string };
}

export type ExecutionResult = ExecutionSuccess | ExecutionFailure;

export interface RunningExecution {
  promise: Promise<ExecutionResult>;
  cancel(): void;
}

const LOAD_TIMEOUT_MS = 5_000;

function failure(code: ErrorCode, message: string): ExecutionFailure {
  return { ok: false, error: { code, message } };
}

export function startExecution(options: ExecutionOptions): RunningExecution {
  const channel = new MessageChannel();
  channel.port1.start();
  const nonce = crypto.randomUUID();
  const runId = crypto.randomUUID();
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.hidden = true;
  iframe.width = '0';
  iframe.height = '0';
  iframe.frameBorder = '0';
  iframe.src = `${import.meta.env.BASE_URL}v1/execution.html`;

  let settled = false;
  let runTimer: ReturnType<typeof setTimeout> | null = null;
  let loadTimer: ReturnType<typeof setTimeout> | null = null;
  let resolvePromise: (result: ExecutionResult) => void = () => {};
  const promise = new Promise<ExecutionResult>((resolve) => {
    resolvePromise = resolve;
  });

  const cleanup = () => {
    if (runTimer) clearTimeout(runTimer);
    if (loadTimer) clearTimeout(loadTimer);
    channel.port1.close();
    iframe.remove();
  };

  const finish = (result: ExecutionResult) => {
    if (settled) return;
    settled = true;
    cleanup();
    resolvePromise(result);
  };

  const cancel = () => finish(failure('cancelled', 'run cancelled'));

  const onPortMessage = (event: MessageEvent) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    const message = data as Record<string, unknown>;
    if (message.nonce !== nonce) return;
    if (message.type === 'exec-fatal') {
      const error = message.error;
      const record =
        error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
      const code = isErrorCode(record.code) ? record.code : 'import';
      const text =
        typeof record.message === 'string' ? record.message : 'execution realm failed to load';
      finish(failure(code, text));
      return;
    }
    if (message.runId !== runId) return;
    if (message.type === 'exec-result') {
      if (!(message.glb instanceof ArrayBuffer) || message.glb.byteLength === 0) {
        finish(failure('export', 'execution returned no GLB bytes'));
        return;
      }
      finish({
        ok: true,
        glb: message.glb,
        glbBytes: message.glb.byteLength,
        timings:
          message.timings && typeof message.timings === 'object'
            ? (message.timings as Record<string, number>)
            : {},
      });
      return;
    }
    if (message.type === 'exec-error') {
      const error = message.error;
      if (!error || typeof error !== 'object') {
        finish(failure('internal', 'execution realm failed'));
        return;
      }
      const record = error as Record<string, unknown>;
      const code = isErrorCode(record.code) ? record.code : 'internal';
      const text = typeof record.message === 'string' ? record.message : 'execution realm failed';
      finish(failure(code, text));
    }
  };

  channel.port1.addEventListener('message', onPortMessage);

  const onLoad = () => {
    if (settled) return;
    if (loadTimer) clearTimeout(loadTimer);
    const readyTimer = setTimeout(() => {
      finish(failure('runtime-load', 'execution realm did not become ready'));
    }, LOAD_TIMEOUT_MS);
    const onReady = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if ((data as Record<string, unknown>).type !== 'exec-ready') return;
      if ((data as Record<string, unknown>).nonce !== nonce) return;
      clearTimeout(readyTimer);
      channel.port1.removeEventListener('message', onReady);
      if (settled) return;

      runTimer = setTimeout(() => {
        finish(failure('timeout', 'run exceeded its time limit'));
      }, options.timeoutMs);

      channel.port1.postMessage({
        type: 'exec-run',
        protocol: 1,
        nonce,
        runId,
        source: options.source,
        entry: options.entry,
        values: options.values,
      });
    };
    channel.port1.addEventListener('message', onReady);
    iframe.contentWindow?.postMessage(
      { type: 'exec-init', protocol: 1, nonce, imports: options.imports },
      '*',
      [channel.port2],
    );
  };

  loadTimer = setTimeout(() => {
    finish(failure('runtime-load', 'execution realm failed to load'));
  }, LOAD_TIMEOUT_MS);
  iframe.addEventListener('load', onLoad, { once: true });
  document.body.append(iframe);

  return { promise, cancel };
}
