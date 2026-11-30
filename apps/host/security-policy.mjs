export const IMPORT_MAP_HASH = '5680tsUJeAN6copbNM40/OHyhv4Y8Huhhg+c6AdDQ84=';
export const IMPORT_MAP_CSP_HASH = `'sha256-${IMPORT_MAP_HASH}'`;

export function hostCsp(frameAncestors = '*') {
  return [
    'sandbox allow-scripts',
    "default-src 'none'",
    "script-src 'self' blob:",
    "img-src 'none'",
    "style-src 'none'",
    "connect-src 'none'",
    "frame-src 'self' blob:",
    "worker-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "media-src 'none'",
    "font-src 'none'",
    `frame-ancestors ${frameAncestors}`,
  ].join('; ');
}

export function executionCsp() {
  return [
    'sandbox allow-scripts',
    "default-src 'none'",
    `script-src 'self' blob: ${IMPORT_MAP_CSP_HASH}`,
    'img-src blob: data:',
    "style-src 'none'",
    "connect-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "media-src 'none'",
    "font-src 'none'",
  ].join('; ');
}

export function securityHeaders(csp, cacheControl = 'no-store') {
  return {
    'Content-Security-Policy': csp,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cache-Control': cacheControl,
  };
}
