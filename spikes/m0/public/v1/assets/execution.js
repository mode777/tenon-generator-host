let port = null;
let nonce = null;
let busy = false;

function errorInfo(error) {
  return {
    name: error?.name ?? 'Error',
    message: error?.message ?? String(error),
  };
}

function probeSync(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (error) {
    return { ok: false, error: errorInfo(error) };
  }
}

async function probeAsync(fn, timeoutMs = 500) {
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

  return result;
}

async function networkProbes() {
  const result = {};
  const probeBase = 'http://localhost:4173/__probe';

  result.fetch = await probeAsync(async () => {
    const response = await fetch(`${probeBase}/fetch`, { mode: 'no-cors' });
    return { reached: true, status: response.status, type: response.type };
  });

  result.dynamicImport = await probeAsync(async () => {
    const module = await import(`${probeBase}/import.js`);
    return { reached: true, probe: module.probe };
  });

  result.image = await probeAsync(
    () =>
      new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve({ reached: true, loaded: true });
        image.onerror = () => resolve({ reached: false, loaded: false });
        image.src = `${probeBase}/img`;
      }),
  );

  result.xhr = await probeAsync(
    () =>
      new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('GET', `${probeBase}/xhr`);
        request.onload = () => resolve({ reached: true, status: request.status });
        request.onerror = () => reject(new Error('xhr error'));
        request.send();
      }),
  );

  result.webSocket = await probeAsync(
    () =>
      new Promise((resolve, reject) => {
        const socket = new WebSocket('ws://localhost:4173/__probe/ws');
        socket.onopen = () => {
          socket.close();
          resolve({ reached: true });
        };
        socket.onerror = () => reject(new Error('websocket error'));
      }),
  );

  result.sendBeacon = probeSync(() => {
    const sent = navigator.sendBeacon(`${probeBase}/beacon`, 'm0');
    return { sent };
  });

  result.form = probeSync(() => {
    const form = document.createElement('form');
    form.method = 'GET';
    form.action = `${probeBase}/form`;
    form.target = '_blank';
    form.style.display = 'none';
    document.body.append(form);
    form.submit();
    form.remove();
    return 'submitted';
  });

  result.eval = probeSync(() => eval('1 + 1'));
  result.functionConstructor = probeSync(() => new Function('return 1')());

  result.worker = probeSync(() => {
    const url = URL.createObjectURL(
      new Blob(['self.postMessage("worker-ran");'], { type: 'text/javascript' }),
    );
    const worker = new Worker(url);
    worker.terminate();
    URL.revokeObjectURL(url);
    return 'constructed';
  });

  result.popup = probeSync(() => {
    const opened = window.open('about:blank', '_blank');
    if (opened) opened.close();
    return opened === null ? 'blocked' : 'opened';
  });

  result.download = probeSync(() => {
    const anchor = document.createElement('a');
    anchor.href = 'data:text/plain,m0';
    anchor.download = 'm0.txt';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    return 'clicked';
  });

  return result;
}

async function run(message) {
  const started = performance.now();
  const timings = {};
  let moduleUrl = null;

  try {
    const importStarted = performance.now();
    let THREE;
    let GLTFExporter;
    try {
      THREE = await import('three');
      ({ GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js'));
    } catch (error) {
      throw Object.assign(error, { stage: 'runtime-import' });
    }
    timings.runtimeImportMs = performance.now() - importStarted;

    moduleUrl = URL.createObjectURL(
      new Blob([message.source], { type: 'text/javascript' }),
    );

    const moduleStarted = performance.now();
    let module;
    try {
      module = await import(moduleUrl);
    } catch (error) {
      throw Object.assign(error, { stage: 'generator-import' });
    }
    timings.generatorImportMs = performance.now() - moduleStarted;

    const entry = message.entry === 'default' ? module.default : module[message.entry];
    if (typeof entry !== 'function') {
      throw Object.assign(new Error(`entry ${message.entry ?? 'entry'} is not a function`), {
        stage: 'entry',
      });
    }

    const values = Object.assign(Object.create(null), message.values ?? {});
    const entryStarted = performance.now();
    let output;
    try {
      output = await entry(values);
    } catch (error) {
      throw Object.assign(error, { stage: 'generator' });
    }
    timings.entryMs = performance.now() - entryStarted;

    if (!output || output.isObject3D !== true) {
      throw Object.assign(new Error('entry did not return an Object3D'), { stage: 'abi' });
    }
    if (output.isScene === true) {
      throw Object.assign(new Error('entry returned a Scene'), { stage: 'abi-scene' });
    }

    const exportStarted = performance.now();
    let glb;
    try {
      const exporter = new GLTFExporter();
      glb = await exporter.parseAsync(output, {
        binary: true,
        trs: true,
        onlyVisible: false,
        includeCustomExtensions: false,
        maxTextureSize: 2048,
      });
    } catch (error) {
      throw Object.assign(error, { stage: 'export' });
    }
    timings.exportMs = performance.now() - exportStarted;

    if (!(glb instanceof ArrayBuffer) || glb.byteLength === 0) {
      throw Object.assign(new Error('exporter returned no binary GLB'), { stage: 'export' });
    }

    const probeStarted = performance.now();
    const probes = {
      storage: await storageProbes(),
      network: await networkProbes(),
    };
    timings.probeMs = performance.now() - probeStarted;
    timings.totalMs = performance.now() - started;

    const transferTest = new ArrayBuffer(8);
    port.postMessage({ type: 'm0-exec-transfer-test', nonce, buffer: transferTest }, [
      transferTest,
    ]);
    const transferTestDetached = transferTest.byteLength === 0;

    const glbBytes = glb.byteLength;
    port.postMessage(
      {
        type: 'm0-exec-result',
        nonce,
        glb,
        glbBytes,
        transferTestDetached,
        probes,
        timings,
      },
      [glb],
    );
  } catch (error) {
    timings.totalMs = performance.now() - started;
    port.postMessage({
      type: 'm0-exec-error',
      nonce,
      stage: error?.stage ?? 'unknown',
      error: errorInfo(error),
      timings,
    });
  } finally {
    if (moduleUrl) URL.revokeObjectURL(moduleUrl);
  }
}

window.addEventListener('message', (event) => {
  if (event.source !== window.parent) return;
  if (event.data?.type !== 'm0-exec-init' || !event.ports?.[0] || port) return;

  port = event.ports[0];
  port.start();
  nonce = event.data.nonce;
  port.postMessage({ type: 'm0-exec-ready', nonce });

  port.addEventListener('message', async (messageEvent) => {
    const message = messageEvent.data;
    if (!message || message.nonce !== nonce) return;
    if (message.type === 'm0-exec-transfer-test') {
      port.postMessage({
        type: 'm0-exec-transfer-test-result',
        nonce,
        senderDetached: message.buffer?.byteLength === 0,
      });
      return;
    }
    if (message.type !== 'm0-exec-run' || busy) return;
    busy = true;
    try {
      await run(message);
    } finally {
      busy = false;
    }
  });
});
