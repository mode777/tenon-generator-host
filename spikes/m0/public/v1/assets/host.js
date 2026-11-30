const HOST_ORIGIN = location.origin;
const DEFAULT_EXECUTION_PATH = location.pathname.includes('explicit')
  ? '/v1/execution-explicit.html'
  : '/v1/execution.html';

let port = null;
let initialized = false;
let nonce = null;

function errorInfo(error) {
  return {
    name: error?.name ?? 'Error',
    message: error?.message ?? String(error),
  };
}

async function digestHex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function probeSync(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (error) {
    return { ok: false, error: errorInfo(error) };
  }
}

async function probeAsync(fn, timeoutMs = 750) {
  try {
    const value = await Promise.race([
      fn(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('probe timeout')), timeoutMs)),
    ]);
    return { ok: true, value };
  } catch (error) {
    return { ok: false, error: errorInfo(error) };
  }
}

async function storageProbes() {
  const result = {};

  result.localStorage = probeSync(() => {
    localStorage.setItem('m0', '1');
    const value = localStorage.getItem('m0');
    localStorage.removeItem('m0');
    return value;
  });

  result.sessionStorage = probeSync(() => {
    sessionStorage.setItem('m0', '1');
    const value = sessionStorage.getItem('m0');
    sessionStorage.removeItem('m0');
    return value;
  });

  result.cookie = probeSync(() => {
    const before = document.cookie;
    document.cookie = 'm0=1; path=/';
    return { before, after: document.cookie };
  });

  result.indexedDB = await probeAsync(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('m0-probe');
        request.onerror = () => reject(request.error ?? new Error('indexedDB error'));
        request.onsuccess = () => {
          request.result.close();
          indexedDB.deleteDatabase('m0-probe');
          resolve('opened');
        };
      }),
  );

  result.caches = await probeAsync(async () => {
    const cache = await caches.open('m0-probe');
    await caches.delete('m0-probe');
    return Boolean(cache);
  });

  result.serviceWorker = await probeAsync(async () => {
    if (!navigator.serviceWorker) return 'unsupported';
    const registration = await navigator.serviceWorker.register('/sw.js');
    await registration.unregister();
    return 'registered';
  });

  result.sharedWorker = probeSync(() => {
    const url = URL.createObjectURL(new Blob(['onconnect = () => {};'], { type: 'text/javascript' }));
    const worker = new SharedWorker(url);
    worker.port.close();
    URL.revokeObjectURL(url);
    return 'constructed';
  });

  result.parentDocument = probeSync(() => Boolean(window.parent.document));
  result.topLocation = probeSync(() => String(window.top.location.href));

  result.popup = probeSync(() => {
    const opened = window.open('about:blank', '_blank');
    if (opened) opened.close();
    return opened === null ? 'blocked' : 'opened';
  });

  result.download = probeSync(() => {
    const anchor = document.createElement('a');
    anchor.href = 'data:text/plain,m0';
    anchor.download = 'm0.txt';
    anchor.click();
    return 'clicked';
  });

  return result;
}

async function hostInfo() {
  let digest = null;
  let digestError = null;
  try {
    digest = await digestHex(new TextEncoder().encode('m0-digest'));
  } catch (error) {
    digestError = errorInfo(error);
  }

  return {
    origin: String(self.origin),
    windowOrigin: typeof window.origin === 'undefined' ? null : String(window.origin),
    isOpaque: String(self.origin) === 'null',
    href: location.href,
    isSecureContext,
    hasParent: window.parent !== window,
    cryptoSubtle: Boolean(crypto?.subtle),
    digest,
    digestError,
    userAgent: navigator.userAgent,
    storage: await storageProbes(),
    memory: readMemory(),
  };
}

function readMemory() {
  try {
    globalThis.gc?.();
  } catch {
    // GC is a best-effort measurement aid.
  }
  const memory = performance.memory;
  if (!memory) return { supported: false };
  return {
    supported: true,
    usedJSHeapSize: memory.usedJSHeapSize,
    totalJSHeapSize: memory.totalJSHeapSize,
    jsHeapSizeLimit: memory.jsHeapSizeLimit,
  };
}

function waitForPort(messagePort, predicate, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    const onMessage = (event) => {
      if (!predicate(event.data)) return;
      cleanup();
      resolve(event.data);
    };
    const cleanup = () => {
      clearTimeout(timer);
      messagePort.removeEventListener('message', onMessage);
    };
    messagePort.addEventListener('message', onMessage);
  });
}

function waitForLoad(iframe, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`execution iframe load timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    const onLoad = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('execution iframe failed to load'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      iframe.removeEventListener('load', onLoad);
      iframe.removeEventListener('error', onError);
    };
    iframe.addEventListener('load', onLoad);
    iframe.addEventListener('error', onError);
  });
}

async function runRealm(message) {
  const runNonce = crypto.randomUUID();
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.hidden = true;
  iframe.width = '0';
  iframe.height = '0';
  iframe.frameBorder = '0';
  iframe.src = message.executionPath ?? DEFAULT_EXECUTION_PATH;

  const loaded = waitForLoad(iframe, 10_000);
  document.body.append(iframe);
  await loaded;

  const channel = new MessageChannel();
  channel.port1.start();

  try {
    const ready = waitForPort(
      channel.port1,
      (data) => data?.type === 'm0-exec-ready' && data.nonce === runNonce,
      10_000,
    );
    iframe.contentWindow.postMessage({ type: 'm0-exec-init', nonce: runNonce }, '*', [channel.port2]);
    await ready;

    const result = waitForPort(
      channel.port1,
      (data) =>
        (data?.type === 'm0-exec-result' || data?.type === 'm0-exec-error') && data.nonce === runNonce,
      (message.timeoutMs ?? 12_000) + 5_000,
    );

    const started = performance.now();
    channel.port1.postMessage({
      type: 'm0-exec-run',
      nonce: runNonce,
      source: message.source,
      entry: message.entry ?? 'entry',
      values: message.values ?? {},
      timeoutMs: message.timeoutMs ?? 12_000,
    });

    const data = await result;
    const totalMs = performance.now() - started;
    if (data.type === 'm0-exec-error') {
      throw Object.assign(new Error(data.error?.message ?? 'execution failed'), {
        remote: data.error,
        totalMs,
      });
    }
    if (!(data.glb instanceof ArrayBuffer) || data.glb.byteLength === 0) {
      throw new Error('execution returned no GLB bytes');
    }

    const glbBytes = data.glb.byteLength;
    const glbSha256 = await digestHex(new Uint8Array(data.glb));
    return {
      ok: true,
      glb: data.glb,
      glbBytes,
      glbSha256,
      transferTestDetached: data.transferTestDetached,
      probes: data.probes,
      timings: { ...data.timings, totalMs },
    };
  } finally {
    channel.port1.close();
    iframe.remove();
  }
}

window.addEventListener('message', async (event) => {
  if (event.source !== window.parent) return;
  if (event.data?.type !== 'm0-init' || !event.ports?.[0]) return;
  if (initialized) return;

  initialized = true;
  port = event.ports[0];
  port.start();
  nonce = event.data.nonce;

  const info = await hostInfo();
  port.postMessage({ type: 'm0-ready', nonce, host: info });

  port.addEventListener('message', async (messageEvent) => {
    const message = messageEvent.data;
    if (!message || message.nonce !== nonce) return;

    if (message.type === 'm0-run') {
      try {
        const result = await runRealm(message);
        port.postMessage(
          {
            type: 'm0-result',
            nonce,
            requestId: message.requestId,
            ok: true,
            glb: result.glb,
            glbBytes: result.glbBytes,
            glbSha256: result.glbSha256,
            transferTestDetached: result.transferTestDetached,
            probes: result.probes,
            timings: result.timings,
            memory: readMemory(),
          },
          [result.glb],
        );
      } catch (error) {
        port.postMessage({
          type: 'm0-result',
          nonce,
          requestId: message.requestId,
          ok: false,
          error: errorInfo(error),
          remote: error?.remote ?? null,
          timings: { totalMs: error?.totalMs ?? null },
          memory: readMemory(),
        });
      }
      return;
    }

    if (message.type === 'm0-memory') {
      port.postMessage({ type: 'm0-memory-result', nonce, memory: readMemory() });
    }
  });
});
