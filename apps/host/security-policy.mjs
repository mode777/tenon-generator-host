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
    // 'unsafe-inline' authorizes the per-session import map; https: authorizes
    // CDN modules; blob: authorizes the generator source module.
    "script-src 'self' blob: https: 'unsafe-inline'",
    'img-src blob: data:',
    "style-src 'none'",
    // CDN module loading uses script-src. connect-src https: is the deliberate
    // generator-fetch/exfiltration tradeoff documented in SPEC.md. blob: lets
    // GLTFExporter/GLTFLoader process in-memory embedded textures.
    'connect-src https: blob:',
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
