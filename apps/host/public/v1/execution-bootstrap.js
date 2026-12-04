/*
 * TENON execution-realm bootstrap.
 *
 * This is a classic script on purpose: it must install the per-session import
 * map before the document loads any module. The execution entry is imported
 * only after the import map has been appended.
 */
(() => {
  'use strict';

  const script = document.currentScript;
  const scriptUrl = script?.src ? new URL(script.src) : new URL(location.href);
  const entryUrl = new URL(
    script?.dataset.entry ?? './execution-main.js',
    scriptUrl,
  ).href;
  let started = false;

  function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function isHttpsUrl(value) {
    if (typeof value !== 'string' || value.length === 0) return false;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.username === '' && url.password === '';
    } catch {
      return false;
    }
  }

  function hasValidImports(imports) {
    if (!isRecord(imports)) return false;
    const entries = Object.entries(imports);
    if (entries.length === 0 || entries.length > 64) return false;
    if (!Object.hasOwn(imports, 'three/addons/')) return false;
    return entries.every(
      ([key, value]) => typeof key === 'string' && key.length > 0 && isHttpsUrl(value),
    );
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || window.parent === window) return;
    if (started || !event.data || event.data.type !== 'exec-init') return;
    if (!event.ports || !event.ports[0]) return;

    const init = event.data;
    if (typeof init.nonce !== 'string' || init.nonce.length === 0) return;

    const port = event.ports[0];
    port.start();
    started = true;

    if (!hasValidImports(init.imports)) {
      port.postMessage({
        type: 'exec-fatal',
        protocol: 1,
        nonce: init.nonce,
        error: { code: 'import', message: 'import failed: invalid import map' },
      });
      return;
    }

    const map = document.createElement('script');
    map.type = 'importmap';
    map.textContent = JSON.stringify({ imports: init.imports });
    document.head.append(map);

    window.__TENON_EXECUTION_BOOT__ = { port, nonce: init.nonce, imports: init.imports };

    import(entryUrl).catch((error) => {
      const detail = error instanceof Error ? error.message : String(error);
      port.postMessage({
        type: 'exec-fatal',
        protocol: 1,
        nonce: init.nonce,
        error: { code: 'import', message: `import failed: ${entryUrl} (${detail})` },
      });
    });
  });
})();
